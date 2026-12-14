import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");
const useHttps = process.env.RUYAH_HTTPS === "1";

function loadRootEnvLocal(): void {
  const envPath = path.join(REPO_ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

/**
 * Local dev middleware mirroring Vercel's `/api/quran/*` server-side functions so
 * `pnpm dev` can query Quran Foundation APIs while keeping secrets strictly server-side.
 */
function quranFoundationDevApi(): Plugin {
  return {
    name: "ruyah-quran-foundation-dev-api",
    configureServer(server) {
      loadRootEnvLocal();
      server.middlewares.use(async (req, res, next) => {
        const reqUrl = req.url ?? "";
        if (!reqUrl.startsWith("/api/quran/")) {
          next();
          return;
        }
        try {
          const fullUrl = new URL(reqUrl, `http://${req.headers.host ?? "localhost"}`);
          let handlerFile: string | null = null;
          if (fullUrl.pathname === "/api/quran/status") {
            handlerFile = path.join(REPO_ROOT, "api/quran/status.ts");
          } else if (fullUrl.pathname === "/api/quran/ayah") {
            handlerFile = path.join(REPO_ROOT, "api/quran/ayah.ts");
          }
          if (!handlerFile) {
            next();
            return;
          }
          const mod = (await import(pathToFileURL(handlerFile).href)) as {
            GET: (request: Request) => Promise<Response>;
          };
          const webRes = await mod.GET(new Request(fullUrl.href, { method: req.method ?? "GET" }));
          res.statusCode = webRes.status;
          webRes.headers.forEach((v, k) => res.setHeader(k, v));
          const body = await webRes.text();
          res.end(body);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
      });
    },
  };
}

// COOP/COEP headers enable WebXR, AudioWorklet, and multi-threaded ONNX WASM / SharedArrayBuffer.
// localhost is already a Secure Context over HTTP; set RUYAH_HTTPS=1 (pnpm dev:https) for LAN IP Quest access.
export default defineConfig({
  plugins: useHttps
    ? [react(), quranFoundationDevApi(), basicSsl()]
    : [react(), quranFoundationDevApi()],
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
