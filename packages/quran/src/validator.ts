import { normalizeArabicForAlignment } from "./normalization.js";
import type { CanonicalQuranResolver } from "./resolver.js";

export interface ReferenceAyahLike {
  readonly s: number;
  readonly a: number;
  readonly w: readonly string[];
}

export interface AlignmentValidationReport {
  readonly totalChecked: number;
  readonly exactWordCountMatches: number;
  readonly normalizedTokenMatches: number;
  readonly mismatches: ReadonlyArray<{
    readonly key: string;
    readonly reason: string;
  }>;
  readonly passed: boolean;
}

/**
 * Verifies 1-to-1 word count and normalized token correspondence between
 * Ruyah's canonical dataset and Tilawa's reference index across all 6,236 ayahs.
 */
export function validateTilawaAlignment(
  resolver: CanonicalQuranResolver,
  referenceAyahs: readonly ReferenceAyahLike[],
): AlignmentValidationReport {
  const mismatches: Array<{ key: string; reason: string }> = [];
  let exactWordCountMatches = 0;
  let normalizedTokenMatches = 0;

  if (resolver.totalSurahs !== 114) {
    mismatches.push({ key: "global", reason: `Expected 114 surahs, got ${resolver.totalSurahs}` });
  }
  if (resolver.totalAyahs !== 6236) {
    mismatches.push({ key: "global", reason: `Expected 6236 ayahs, got ${resolver.totalAyahs}` });
  }

  for (const ref of referenceAyahs) {
    const key = `${ref.s}:${ref.a}`;
    const canonical = resolver.getAyahEntry(ref.s, ref.a);
    if (!canonical) {
      mismatches.push({ key, reason: "Missing in canonical dataset" });
      continue;
    }
    if (canonical.w.length !== ref.w.length) {
      mismatches.push({
        key,
        reason: `Word count mismatch: canonical=${canonical.w.length} vs tilawa=${ref.w.length}`,
      });
      continue;
    }
    exactWordCountMatches++;

    let allWordsMatch = true;
    for (let i = 0; i < ref.w.length; i++) {
      const cNorm = normalizeArabicForAlignment(canonical.w[i] ?? "");
      const rNorm = normalizeArabicForAlignment(ref.w[i] ?? "");
      if (cNorm !== rNorm) {
        allWordsMatch = false;
        mismatches.push({
          key: `${key}:${i + 1}`,
          reason: `Token mismatch: canonical="${cNorm}" vs tilawa="${rNorm}"`,
        });
        break;
      }
    }
    if (allWordsMatch) {
      normalizedTokenMatches++;
    }
  }

  return {
    totalChecked: referenceAyahs.length,
    exactWordCountMatches,
    normalizedTokenMatches,
    mismatches,
    passed: mismatches.length === 0 && referenceAyahs.length === 6236,
  };
}
