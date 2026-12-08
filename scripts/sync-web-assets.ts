#!/usr/bin/env node
import fs from "node:fs";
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
