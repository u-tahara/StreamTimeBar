import path from "path";
import fs from "fs";
import http from "http";
import express from "express";
import cors from "cors";
import multer from "multer";
import { Server as SocketIOServer } from "socket.io";
import Store from "electron-store";
import {
  StreamState,
  createDefaultState,
  normalizePersistedState,
  normalizeState,
} from "./state";

const DEFAULT_PORT = 3210;

export type StartServerOptions = {
  userDataPath: string;
  port?: number;
  webRoot?: string;
};

export type StartedServer = {
  port: number;
  close: () => Promise<void>;
  getState: () => StreamState;
};

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export async function startServer(options: StartServerOptions): Promise<StartedServer> {
  const port = options.port ?? DEFAULT_PORT;
  const app = express();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  const uploadsDir = path.join(options.userDataPath, "uploads");
  ensureDir(uploadsDir);

  const store = new Store<{ state: StreamState }>({ name: "config" });
  const persisted = store.get("state");
  let state: StreamState = persisted
    ? normalizePersistedState(persisted)
    : createDefaultState();
  store.set("state", state);

  const webRoot = options.webRoot ?? path.join(__dirname, "..", "web");

  app.use(cors());
  app.use(express.json());

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const timestamp = Date.now();
      const ext = path.extname(file.originalname) || ".png";
      const base = path.basename(file.originalname, path.extname(file.originalname)) || "marker";
      const safeBase = base.replace(/[^a-zA-Z0-9-_]/g, "_");
      cb(null, `${safeBase}-${timestamp}${ext}`);
    },
  });

  const upload = multer({ storage });

  app.post("/api/upload", upload.single("file"), (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "ファイルがありません" });
      return;
    }
    const url = `/uploads/${req.file.filename}`;
    res.json({ url });
  });

  app.get("/api/state", (_req, res) => {
    res.json(state);
  });

  app.post("/api/state", (req, res) => {
    const next = normalizeState(req.body ?? {}, state);
    state = next;
    store.set("state", state);
    io.emit("state", state);
    res.json(state);
  });

  app.use("/uploads", express.static(uploadsDir, { fallthrough: false }));

  if (fs.existsSync(webRoot)) {
    app.use(express.static(webRoot, { index: false }));

    app.get("/overlay", (_req, res) => {
      res.sendFile(path.join(webRoot, "overlay.html"));
    });

    app.get(["/panel", "/"], (_req, res) => {
      res.sendFile(path.join(webRoot, "index.html"));
    });
  } else {
    app.get(["/overlay", "/panel", "/"], (_req, res) => {
      res.status(503).send("アセットがまだビルドされていません");
    });
  }

  io.on("connection", (socket) => {
    socket.emit("state", state);
  });

  await new Promise<void>((resolve) => {
    server.listen(port, () => resolve());
  });

  return {
    port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        io.removeAllListeners();
        server.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      }),
    getState: () => state,
  };
}
