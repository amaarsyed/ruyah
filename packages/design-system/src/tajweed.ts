export type TajweedRule = "madd" | "ghunnah" | "qalqalah" | "iqlab_idgham";

export interface TajweedMatch {
  readonly rule: TajweedRule;
  readonly label: string;
  readonly shortHint: string;
  readonly color: string;
}

export const TAJWEED_RULES: Readonly<Record<TajweedRule, TajweedMatch>> = {
  madd: {
    rule: "madd",
    label: "Madd",
    shortHint: "prolongation",
    color: "#E88282",
  },
  ghunnah: {
    rule: "ghunnah",
    label: "Ghunnah",
    shortHint: "nasalization",
    color: "#E8BC68",
  },
  qalqalah: {
    rule: "qalqalah",
    label: "Qalqalah",
    shortHint: "echo",
    color: "#6EC9EE",
  },
  iqlab_idgham: {
    rule: "iqlab_idgham",
    label: "Idghām / Iqlāb",
    shortHint: "assimilation",
    color: "#73D6AA",
  },
};

export const TAJWEED_LEGEND: readonly TajweedMatch[] = [
  TAJWEED_RULES.madd,
  TAJWEED_RULES.ghunnah,
  TAJWEED_RULES.qalqalah,
  TAJWEED_RULES.iqlab_idgham,
];

// Canonical Uthmani Hafs orthographic markers (QUL / Tanzil Unicode codepoints)
const MADD_RE = /(?:\u0622|\u0653|\u0670)/u; // Alef with Madda (آ), combining Maddah (ٓ), or dagger alif (ٰ)
const GHUNNAH_RE = /[نم][\u064E-\u0650]?\u0651/u; // Noon or Meem Mushaddadah (نّ / مّ)
const QALQALAH_RE = /[قطبجد][\u0652\u06E1]/u; // Qalqalah letters with Sukun (ْ / ۡ)
const IQLAB_IDGHAM_RE = /[\u06E2\u06ED]|[\u064B\u064C\u064D]|ن[\u0652\u06E1]/u; // High Meem, Tanwin, or Noon Sakinah

/**
 * Deterministically identifies the primary canonical Tajweed rule present in an
 * Uthmani Hafs word without altering or splitting connected Arabic glyphs.
 */
export function analyzeWordTajweed(uthmaniWord: string): TajweedMatch | null {
  if (!uthmaniWord) return null;
  if (MADD_RE.test(uthmaniWord)) return TAJWEED_RULES.madd;
  if (GHUNNAH_RE.test(uthmaniWord)) return TAJWEED_RULES.ghunnah;
  if (QALQALAH_RE.test(uthmaniWord)) return TAJWEED_RULES.qalqalah;
  if (IQLAB_IDGHAM_RE.test(uthmaniWord)) return TAJWEED_RULES.iqlab_idgham;
  return null;
}
