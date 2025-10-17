import { defineConfig } from "vite";
import path from "path";

export default defineConfig({
  root: path.resolve(__dirname),
  build: {
    outDir: "dist/web",
    emptyOutDir: false,
    rollupOptions: {
      input: {
        panel: path.resolve(__dirname, "renderer/index.html"),
        overlay: path.resolve(__dirname, "overlay/overlay.html"),
      },
    },
  },
  server: {
    host: "localhost",
    port: 5173,
  },
});
