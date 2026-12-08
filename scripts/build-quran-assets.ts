#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface RefV3Entry {
  s: number;
  a: number;
  w: string[];
}

interface RefV3File {
  source: string;
  license: string;
  ayahs: RefV3Entry[];
}

interface QuranChapterApi {
  id: number;
  name_arabic: string;
  name_simple: string;
  translated_name?: { name?: string };
  revelation_place: string;
  verses_count: number;
  bismillah_pre: boolean;
}

interface QuranTranslationMetaApi {
  id: number;
  name: string;
  author_name: string;
  language_name?: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "assets/quran");
const TRANS_DIR = path.join(OUT_DIR, "translations");
const PUBLIC_QURAN_DIR = path.join(ROOT, "apps/web/public/quran");
const PUBLIC_TRANS_DIR = path.join(PUBLIC_QURAN_DIR, "translations");
const REF_V3_PATH = path.join(
  ROOT,
  "packages/recognition/node_modules/@tilawa/core/assets/ref-v3.json",
);

fs.mkdirSync(TRANS_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_TRANS_DIR, { recursive: true });

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function cleanTranslationText(raw: string): string {
  return raw
    .replace(/<sup[^>]*>.*?<\/sup>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`);
  return (await res.json()) as T;
}

const refV3 = JSON.parse(fs.readFileSync(REF_V3_PATH, "utf8")) as RefV3File;
if (!Array.isArray(refV3.ayahs) || refV3.ayahs.length !== 6236) {
  throw new Error(`Expected 6236 ayahs in ref-v3.json, found ${refV3.ayahs?.length}`);
}

const uthmaniAyahs = refV3.ayahs.map((entry) => ({
  s: entry.s,
  a: entry.a,
  w: entry.w,
  t: entry.w.join(" "),
}));

console.log("Fetching surah metadata...");
const chaptersRes = await fetchJson<{ chapters: QuranChapterApi[] }>(
  "https://api.quran.com/api/v4/chapters?language=en",
);
if (!Array.isArray(chaptersRes.chapters) || chaptersRes.chapters.length !== 114) {
  throw new Error(`Expected 114 chapters, got ${chaptersRes.chapters?.length}`);
}
const surahs = chaptersRes.chapters.map((c) => ({
  id: c.id,
  nameArabic: c.name_arabic,
  nameTransliteration: c.name_simple,
  nameEnglish: c.translated_name?.name ?? c.name_simple,
  revelationPlace: c.revelation_place,
  ayahCount: c.verses_count,
  bismillahPre: Boolean(c.bismillah_pre),
}));

console.log("Verifying English translation resource IDs...");
const transList = await fetchJson<{ translations: QuranTranslationMetaApi[] }>(
  "https://api.quran.com/api/v4/resources/translations?language=en",
);
const saheehMeta = transList.translations.find(
  (t) =>
    t.language_name?.toLowerCase() === "english" &&
    /saheeh international/i.test(`${t.name} ${t.author_name}`),
);
const pickthallMeta = transList.translations.find(
  (t) =>
    t.language_name?.toLowerCase() === "english" &&
    /pickthall/i.test(`${t.name} ${t.author_name}`),
);
if (!saheehMeta || !pickthallMeta) {
  throw new Error("Could not resolve Saheeh International or Pickthall translation IDs");
}

async function fetchTranslation(
  id: number,
  meta: QuranTranslationMetaApi,
  slug: string,
  license: string,
) {
  console.log(`Fetching translation ${slug} (id=${id})...`);
  const data = await fetchJson<{ translations: Array<{ text: string }> }>(
    `https://api.quran.com/api/v4/quran/translations/${id}`,
  );
  if (!Array.isArray(data.translations) || data.translations.length !== 6236) {
    throw new Error(`Expected 6236 translated ayahs for ${slug}, got ${data.translations?.length}`);
  }
  const verses: Record<string, string> = {};
  for (let i = 0; i < uthmaniAyahs.length; i++) {
    const ayah = uthmaniAyahs[i]!;
    const tr = data.translations[i]!;
    verses[`${ayah.s}:${ayah.a}`] = cleanTranslationText(tr.text);
  }
  return {
    id: slug,
    resourceId: id,
    name: meta.name,
    author: meta.author_name,
    language: "en",
    license,
    source: `https://api.quran.com/api/v4/quran/translations/${id}`,
    verses,
  };
}

const enSaheeh = await fetchTranslation(
  saheehMeta.id,
  saheehMeta,
  "en-saheeh",
  "Non-commercial / personal attribution via Quran.com & Tanzil; commercial redistribution requires permission from Saheeh International",
);
const enPickthall = await fetchTranslation(
  pickthallMeta.id,
  pickthallMeta,
  "en-pickthall",
  "Public Domain (Mohammed Marmaduke William Pickthall, 1930)",
);

const files: Array<[string, string]> = [
  [
    "uthmani-hafs.json",
    JSON.stringify({
      version: "1.0.0",
      source: refV3.source,
      license: refV3.license,
      ayahs: uthmaniAyahs,
    }),
  ],
  [
    "surahs.json",
    JSON.stringify(
      { version: "1.0.0", source: "https://api.quran.com/api/v4/chapters", surahs },
      null,
      2,
    ),
  ],
  ["translations/en-saheeh.json", JSON.stringify(enSaheeh)],
  ["translations/en-pickthall.json", JSON.stringify(enPickthall)],
];

const manifestFiles: Record<string, { sha256: string; bytes: number }> = {};
for (const [relPath, content] of files) {
  const fullPath = path.join(OUT_DIR, relPath);
  const publicPath = path.join(PUBLIC_QURAN_DIR, relPath);
  fs.writeFileSync(fullPath, content, "utf8");
  fs.writeFileSync(publicPath, content, "utf8");
  manifestFiles[relPath] = {
    sha256: sha256(Buffer.from(content, "utf8")),
    bytes: Buffer.byteLength(content, "utf8"),
  };
}

const manifest = {
  version: "1.0.0",
  generatedAt: new Date().toISOString(),
  surahCount: 114,
  ayahCount: 6236,
  referenceAlignment: {
    tilawaCoreVersion: "2.1.0",
    referenceAsset: "ref-v3.json",
  },
  files: manifestFiles,
};

const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
fs.writeFileSync(path.join(OUT_DIR, "dataset-manifest.json"), manifestJson, "utf8");
fs.writeFileSync(path.join(PUBLIC_QURAN_DIR, "dataset-manifest.json"), manifestJson, "utf8");

const provenance = `# Canonical Qur'an Dataset Provenance & Licensing

Ruyah **never** renders raw ASR or LLM-generated text as Qur'an text or translation.
All text is loaded from immutable, SHA-256 verified files listed in \`dataset-manifest.json\`.

## 1. Uthmani Arabic Text (\`uthmani-hafs.json\`)
- **Source**: ${refV3.source} (extracted verbatim from \`@tilawa/core@2.1.0/assets/ref-v3.json\`)
- **Rewaya**: Hafs 'an 'Asim
- **Coverage**: 114 surahs, 6,236 ayahs, 1-based word segmentation aligned 1-to-1 with Tilawa v2
- **License**: ${refV3.license} (upstream Tanzil Uthmani text: CC BY 3.0 verbatim non-modification with attribution to https://tanzil.net)

## 2. Surah Metadata (\`surahs.json\`)
- **Source**: Quran Foundation / Quran.com API v4 (\`https://api.quran.com/api/v4/chapters\`)
- **Coverage**: 114 surahs with Arabic names, transliteration, English meanings, revelation place, ayah counts, and Bismillah header flags.

## 3. English Translations
### Primary Default: Saheeh International (\`translations/en-saheeh.json\`)
- **Translator**: ${enSaheeh.author} (${enSaheeh.name}, Quran.com resource ID ${enSaheeh.resourceId})
- **License / Terms**: ${enSaheeh.license}

### Built-in Public Domain Alternative: Pickthall (\`translations/en-pickthall.json\`)
- **Translator**: ${enPickthall.author} (${enPickthall.name}, Quran.com resource ID ${enPickthall.resourceId})
- **License / Terms**: ${enPickthall.license}

## 4. Typography
- **Arabic**: Amiri Quran — SIL Open Font License (OFL) 1.1 (Khaled Hosny)
- **Latin**: Inter — SIL Open Font License (OFL) 1.1 (Rasmus Andersson)

## 5. Acoustic Recognition Models
- **Tilawa v2** (\`@tilawa/core@2.1.0\`) — Code: MIT License; Pre-trained ONNX model weights: Creative Commons Attribution 4.0 (CC BY 4.0) — Attribution: *"Tilawa (tilawa.dev)"*.
`;

fs.writeFileSync(path.join(OUT_DIR, "PROVENANCE.md"), provenance, "utf8");
console.log("Canonical Qur'an assets generated in assets/quran and apps/web/public/quran.");
