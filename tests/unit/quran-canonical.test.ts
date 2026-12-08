import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { validateTilawaAlignment, type ReferenceAyahLike } from "../../packages/quran/src/index.js";
import {
  createNodeQuranResolver,
  verifyDatasetIntegrity,
} from "../../packages/quran/src/node-loader.js";

const require = createRequire(import.meta.url);
const ASSETS_QURAN_DIR = path.resolve(process.cwd(), "assets/quran");

describe("Canonical Qur'an Data Layer & 6,236-Ayah Tilawa Alignment", () => {
  it("passes SHA-256 and byte-size integrity verification against dataset-manifest.json", () => {
    const result = verifyDatasetIntegrity(ASSETS_QURAN_DIR);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.checkedFiles).toBe(4);
  });

  it("matches @tilawa/core ref-v3.json 1-to-1 across all 114 surahs and 6,236 ayahs", () => {
    const resolver = createNodeQuranResolver(ASSETS_QURAN_DIR);
    const refPath = path.resolve(
      path.dirname(require.resolve("@tilawa/core/package.json")),
      "assets/ref-v3.json",
    );
    const refV3 = JSON.parse(fs.readFileSync(refPath, "utf8")) as {
      ayahs: ReferenceAyahLike[];
    };

    const report = validateTilawaAlignment(resolver, refV3.ayahs);
    expect(report.mismatches).toEqual([]);
    expect(report.passed).toBe(true);
    expect(report.totalChecked).toBe(6236);
    expect(report.exactWordCountMatches).toBe(6236);
    expect(report.normalizedTokenMatches).toBe(6236);
  });

  it("handles Bismillah rules, surah boundaries, and both English translations accurately", () => {
    const resolver = createNodeQuranResolver(ASSETS_QURAN_DIR);

    // 1:1 IS Bismillah — must not duplicate header
    const fatiha1 = resolver.getAyahView(1, 1, "en-saheeh");
    expect(fatiha1?.showBismillahHeader).toBe(false);
    expect(fatiha1?.words).toHaveLength(4);
    expect(fatiha1?.translationText.toLowerCase()).toContain("merciful");

    // 2:1 shows Bismillah header without shifting word index 1 ("الٓمٓ")
    const baqarah1 = resolver.getAyahView(2, 1, "en-saheeh");
    expect(baqarah1?.showBismillahHeader).toBe(true);
    expect(baqarah1?.words).toHaveLength(1);
    expect(resolver.getWord(2, 1, 1)).toBe("الٓمٓ");

    // 9:1 At-Tawbah has NO Bismillah header
    const tawbah1 = resolver.getAyahView(9, 1, "en-pickthall");
    expect(tawbah1?.showBismillahHeader).toBe(false);
    expect(tawbah1?.translationId).toBe("en-pickthall");
    expect(tawbah1?.translationText.length).toBeGreaterThan(10);

    // Surah boundary context window: 112:4 -> next is 113:1
    const ikhlasEnd = resolver.getContextWindow(112, 4, "en-saheeh");
    expect(ikhlasEnd?.previous?.surahId).toBe(112);
    expect(ikhlasEnd?.previous?.ayahId).toBe(3);
    expect(ikhlasEnd?.next?.surahId).toBe(113);
    expect(ikhlasEnd?.next?.ayahId).toBe(1);

    // Long ayah sanity check: Ayat al-Kursi (2:255) and Ayat al-Dayn (2:282)
    expect(resolver.getWordCount(2, 255)).toBeGreaterThan(40);
    expect(resolver.getWordCount(2, 282)).toBeGreaterThan(120);
  });
});
