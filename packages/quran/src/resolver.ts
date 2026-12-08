import type {
  CanonicalAyahRef,
  CanonicalAyahView,
  RecitationPosition,
  TranslationId,
} from "@ruyah/protocol";
import type { QuranDatasetBundle, SurahMetadata, UthmaniAyahEntry } from "./types.js";

export const BISMILLAH_UTHMANI = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ";

export interface AyahContextWindow {
  readonly previous: CanonicalAyahView | null;
  readonly current: CanonicalAyahView;
  readonly next: CanonicalAyahView | null;
}

export class CanonicalQuranResolver {
  private readonly surahsById = new Map<number, SurahMetadata>();
  private readonly ayahsByKey = new Map<string, UthmaniAyahEntry>();
  private readonly orderedAyahs: readonly UthmaniAyahEntry[];
  private readonly indexByKey = new Map<string, number>();
  private readonly bundle: QuranDatasetBundle;

  constructor(bundle: QuranDatasetBundle) {
    this.bundle = bundle;
    for (const s of bundle.surahs.surahs) {
      this.surahsById.set(s.id, Object.freeze({ ...s }));
    }
    this.orderedAyahs = Object.freeze(
      bundle.uthmani.ayahs.map((entry, idx) => {
        const frozen: UthmaniAyahEntry = Object.freeze({
          s: entry.s,
          a: entry.a,
          w: Object.freeze([...entry.w]),
          t: entry.t,
        });
        const key = `${entry.s}:${entry.a}`;
        this.ayahsByKey.set(key, frozen);
        this.indexByKey.set(key, idx);
        return frozen;
      }),
    );
  }

  get totalAyahs(): number {
    return this.orderedAyahs.length;
  }

  get totalSurahs(): number {
    return this.surahsById.size;
  }

  getSurah(surahId: number): SurahMetadata | null {
    return this.surahsById.get(surahId) ?? null;
  }

  getAllSurahs(): readonly SurahMetadata[] {
    return this.bundle.surahs.surahs;
  }

  getAyahEntry(surahId: number, ayahId: number): UthmaniAyahEntry | null {
    return this.ayahsByKey.get(`${surahId}:${ayahId}`) ?? null;
  }

  getWord(surahId: number, ayahId: number, wordIndex: number): string | null {
    if (!Number.isInteger(wordIndex) || wordIndex < 1) return null;
    const entry = this.getAyahEntry(surahId, ayahId);
    if (!entry) return null;
    return entry.w[wordIndex - 1] ?? null;
  }

  getWordCount(surahId: number, ayahId: number): number {
    return this.getAyahEntry(surahId, ayahId)?.w.length ?? 0;
  }

  getGlobalAyahIndex(ref: CanonicalAyahRef): number | null {
    const idx = this.indexByKey.get(`${ref.surahId}:${ref.ayahId}`);
    return idx === undefined ? null : idx;
  }

  isValidPosition(pos: RecitationPosition): boolean {
    const entry = this.getAyahEntry(pos.surahId, pos.ayahId);
    if (!entry) return false;
    if (pos.wordIndex === null) return true;
    return (
      Number.isInteger(pos.wordIndex) && pos.wordIndex >= 1 && pos.wordIndex <= entry.w.length
    );
  }

  clampWordIndex(surahId: number, ayahId: number, wordIndex: number | null): number | null {
    if (wordIndex === null) return null;
    const count = this.getWordCount(surahId, ayahId);
    if (count === 0) return null;
    return Math.min(Math.max(1, Math.trunc(wordIndex)), count);
  }

  getAyahView(
    surahId: number,
    ayahId: number,
    translationId: TranslationId = "en-saheeh",
  ): CanonicalAyahView | null {
    const entry = this.getAyahEntry(surahId, ayahId);
    const surah = this.surahsById.get(surahId);
    if (!entry || !surah) return null;

    const translationDataset =
      this.bundle.translations[translationId] ?? this.bundle.translations["en-saheeh"];
    const key = `${surahId}:${ayahId}`;
    const translationText = translationDataset.verses[key] ?? "";

    // Surah 1:1 IS Bismillah (do not duplicate header); Surah 9 has none;
    // Surahs 2..8 & 10..114 show Bismillah header on Ayah 1 without shifting word indices.
    const showBismillahHeader = ayahId === 1 && surah.bismillahPre && surahId !== 1 && surahId !== 9;

    return Object.freeze({
      surahId,
      ayahId,
      surahNameArabic: surah.nameArabic,
      surahNameTransliteration: surah.nameTransliteration,
      surahNameEnglish: surah.nameEnglish,
      showBismillahHeader,
      uthmaniText: entry.t,
      words: entry.w,
      translationText,
      translationId: translationDataset.id,
      translatorAttribution: `${translationDataset.name} (${translationDataset.author})`,
    });
  }

  getContextWindow(
    surahId: number,
    ayahId: number,
    translationId: TranslationId = "en-saheeh",
  ): AyahContextWindow | null {
    const idx = this.indexByKey.get(`${surahId}:${ayahId}`);
    if (idx === undefined) return null;
    const current = this.getAyahView(surahId, ayahId, translationId);
    if (!current) return null;

    const prevEntry = idx > 0 ? this.orderedAyahs[idx - 1] : undefined;
    const nextEntry = idx + 1 < this.orderedAyahs.length ? this.orderedAyahs[idx + 1] : undefined;

    return Object.freeze({
      previous: prevEntry ? this.getAyahView(prevEntry.s, prevEntry.a, translationId) : null,
      current,
      next: nextEntry ? this.getAyahView(nextEntry.s, nextEntry.a, translationId) : null,
    });
  }

  /** Computes signed ayah distance (b - a) along the canonical 6,236-ayah sequence. */
  getAyahDistance(from: CanonicalAyahRef, to: CanonicalAyahRef): number | null {
    const a = this.getGlobalAyahIndex(from);
    const b = this.getGlobalAyahIndex(to);
    if (a === null || b === null) return null;
    return b - a;
  }
}

export async function loadQuranBundleFromUrls(baseUrl = "/quran"): Promise<QuranDatasetBundle> {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const [uthmani, surahs, saheeh, pickthall] = await Promise.all([
    fetch(`${cleanBase}/uthmani-hafs.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load uthmani-hafs.json (${r.status})`);
      return r.json();
    }),
    fetch(`${cleanBase}/surahs.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load surahs.json (${r.status})`);
      return r.json();
    }),
    fetch(`${cleanBase}/translations/en-saheeh.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load en-saheeh.json (${r.status})`);
      return r.json();
    }),
    fetch(`${cleanBase}/translations/en-pickthall.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load en-pickthall.json (${r.status})`);
      return r.json();
    }),
  ]);
  return {
    uthmani,
    surahs,
    translations: {
      "en-saheeh": saheeh,
      "en-pickthall": pickthall,
    },
  };
}
