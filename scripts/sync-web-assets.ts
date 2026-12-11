#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "assets/quran");
const DST = path.join(ROOT, "apps/web/public/quran");

if (!fs.existsSync(SRC)) {
  console.error("Missing assets/quran. Run `node scripts/build-quran-assets.ts` first.");
  process.exit(1);
}

fs.mkdirSync(path.join(DST, "translations"), { recursive: true });
for (const rel of [
  "uthmani-hafs.json",
  "surahs.json",
  "dataset-manifest.json",
  "translations/en-saheeh.json",
  "translations/en-pickthall.json",
]) {
  fs.copyFileSync(path.join(SRC, rel), path.join(DST, rel));
}

// Sync onnxruntime-web's WASM binary to public/ort/ so both Vite dev, production builds,
// Web Workers, and offline Service Worker caching resolve it deterministically at /ort/.
const recReq = createRequire(path.join(ROOT, "packages/recognition/package.json"));
const ortDistDir = path.dirname(recReq.resolve("onnxruntime-web"));
const ortWasmName = "ort-wasm-simd-threaded.jsep.wasm";
const ortWasmSrc = path.join(ortDistDir, ortWasmName);
const ortDstDir = path.join(ROOT, "apps/web/public/ort");
const ortWasmDst = path.join(ortDstDir, ortWasmName);

if (!fs.existsSync(ortWasmSrc)) {
  console.error(`Missing ONNX Runtime Web WASM binary at ${ortWasmSrc}`);
  process.exit(1);
}

fs.mkdirSync(ortDstDir, { recursive: true });
const srcStat = fs.statSync(ortWasmSrc);
const needsCopy =
  !fs.existsSync(ortWasmDst) || fs.statSync(ortWasmDst).size !== srcStat.size;
if (needsCopy) {
  fs.copyFileSync(ortWasmSrc, ortWasmDst);
}
