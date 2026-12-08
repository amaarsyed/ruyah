import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { CanonicalQuranResolver } from "./resolver.js";
import type {
  DatasetManifestFile,
  QuranDatasetBundle,
  SurahsDatasetFile,
  TranslationDatasetFile,
  UthmaniDatasetFile,
} from "./types.js";

export interface IntegrityCheckResult {
  readonly valid: boolean;
  readonly checkedFiles: number;
  readonly errors: readonly string[];
}

export function verifyDatasetIntegrity(assetsQuranDir: string): IntegrityCheckResult {
  const errors: string[] = [];
  const manifestPath = path.join(assetsQuranDir, "dataset-manifest.json");
  if (!fs.existsSync(manifestPath)) {
    return { valid: false, checkedFiles: 0, errors: ["Missing dataset-manifest.json"] };
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as DatasetManifestFile;
  let checkedFiles = 0;
  for (const [relPath, expected] of Object.entries(manifest.files)) {
    const filePath = path.join(assetsQuranDir, relPath);
    if (!fs.existsSync(filePath)) {
      errors.push(`Missing file: ${relPath}`);
      continue;
    }
    const buf = fs.readFileSync(filePath);
    const actualSha = crypto.createHash("sha256").update(buf).digest("hex");
    if (actualSha !== expected.sha256) {
      errors.push(`SHA-256 mismatch for ${relPath}: expected=${expected.sha256} actual=${actualSha}`);
    }
    if (buf.byteLength !== expected.bytes) {
      errors.push(`Byte size mismatch for ${relPath}: expected=${expected.bytes} actual=${buf.byteLength}`);
    }
    checkedFiles++;
  }
  return { valid: errors.length === 0, checkedFiles, errors };
}

export function loadQuranBundleFromDisk(assetsQuranDir: string): QuranDatasetBundle {
  const integrity = verifyDatasetIntegrity(assetsQuranDir);
  if (!integrity.valid) {
    throw new Error(`Canonical Qur'an dataset integrity check failed:\n${integrity.errors.join("\n")}`);
  }
  const uthmani = JSON.parse(
    fs.readFileSync(path.join(assetsQuranDir, "uthmani-hafs.json"), "utf8"),
  ) as UthmaniDatasetFile;
  const surahs = JSON.parse(
    fs.readFileSync(path.join(assetsQuranDir, "surahs.json"), "utf8"),
  ) as SurahsDatasetFile;
  const saheeh = JSON.parse(
    fs.readFileSync(path.join(assetsQuranDir, "translations/en-saheeh.json"), "utf8"),
  ) as TranslationDatasetFile;
  const pickthall = JSON.parse(
    fs.readFileSync(path.join(assetsQuranDir, "translations/en-pickthall.json"), "utf8"),
  ) as TranslationDatasetFile;

  return {
    uthmani,
    surahs,
    translations: {
      "en-saheeh": saheeh,
      "en-pickthall": pickthall,
    },
  };
}

export function createNodeQuranResolver(assetsQuranDir: string): CanonicalQuranResolver {
  return new CanonicalQuranResolver(loadQuranBundleFromDisk(assetsQuranDir));
}
