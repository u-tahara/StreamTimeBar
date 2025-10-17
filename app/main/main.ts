import { app, BrowserWindow, nativeTheme } from "electron";
import path from "path";
import { startServer, StartedServer } from "../server/server";

let mainWindow: BrowserWindow | null = null;
let serverHandle: StartedServer | null = null;

async function createWindow(): Promise<void> {
  if (!serverHandle) {
    const userDataPath = app.getPath("userData");
    const webRoot = path.join(__dirname, "..", "web");
    serverHandle = await startServer({ userDataPath, webRoot });
  }

  nativeTheme.themeSource = "dark";

  mainWindow = new BrowserWindow({
    width: 960,
    height: 720,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: "#111111",
    title: "StreamTimeBar",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  await mainWindow.loadURL("http://localhost:3210/");

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createWindow();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (serverHandle) {
    void serverHandle.close();
    serverHandle = null;
  }
});
