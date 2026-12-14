#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// 1. Sync self-hosted SIL OFL Amiri Quran font for 100% offline & WebKit COEP-safe rendering
const fontSrc = path.join(ROOT, "assets/fonts/AmiriQuran-Regular.woff2");
const fontDstDir = path.join(ROOT, "apps/web/public/fonts");
if (fs.existsSync(fontSrc)) {
  fs.mkdirSync(fontDstDir, { recursive: true });
  fs.copyFileSync(fontSrc, path.join(fontDstDir, "AmiriQuran-Regular.woff2"));
}

// 2. Emit same-origin static AudioWorklet script so Safari / visionOS under COEP: require-corp
// never rejects a dynamic `blob:` worklet URL (generated at build time; zero JS tracked in Git).
const workletModDist = path.join(ROOT, "packages/audio/dist/capture-worklet.js");
const workletModSrc = path.join(ROOT, "packages/audio/src/capture-worklet.ts");
const workletModPath = fs.existsSync(workletModDist) ? workletModDist : workletModSrc;
const workletMod = (await import(pathToFileURL(workletModPath).href)) as {
  buildAudioWorkletProcessorSource: () => string;
};
const audioDstDir = path.join(ROOT, "apps/web/public/audio");
fs.mkdirSync(audioDstDir, { recursive: true });
fs.writeFileSync(
  path.join(audioDstDir, "ruyah-capture-worklet.js"),
  workletMod.buildAudioWorkletProcessorSource().trimStart(),
  "utf8",
);

// Sync QUL / QuranicAudio Al-Fatihah demo recitation MP3 for offline-safe audible TRY DEMO
const demoAudioSrc = path.join(ROOT, "assets/audio/al-fatihah-alafasy.mp3");
const demoAudioDst = path.join(audioDstDir, "al-fatihah-alafasy.mp3");
if (fs.existsSync(demoAudioSrc)) {
  const audioStat = fs.statSync(demoAudioSrc);
  const needsAudioCopy =
    !fs.existsSync(demoAudioDst) || fs.statSync(demoAudioDst).size !== audioStat.size;
  if (needsAudioCopy) {
    fs.copyFileSync(demoAudioSrc, demoAudioDst);
  }
}

// 3. Sync onnxruntime-web's WASM binary to public/ort/ so both Vite dev, production builds,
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
