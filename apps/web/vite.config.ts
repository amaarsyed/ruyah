import path from "node:path";
import { fileURLToPath } from "node:url";
import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const useHttps = process.env.RUYAH_HTTPS === "1";

// COOP/COEP headers enable WebXR, AudioWorklet, and multi-threaded ONNX WASM / SharedArrayBuffer.
// localhost is already a Secure Context over HTTP; set RUYAH_HTTPS=1 (pnpm dev:https) for LAN IP Quest access.
export default defineConfig({
  plugins: useHttps ? [react(), basicSsl()] : [react()],
  server: {
    host: true,
    port: 8081,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  preview: {
    host: true,
    port: 8081,
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        sw: path.resolve(__dirname, "src/sw.ts"),
      },
      output: {
        entryFileNames: (chunkInfo) =>
          chunkInfo.name === "sw" ? "sw.js" : "assets/[name]-[hash].js",
      },
    },
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    exclude: ["onnxruntime-web", "onnxruntime-web/all", "@tilawa/core", "@tilawa/core/web"],
  },
});
