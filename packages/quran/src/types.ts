import type { TranslationId } from "@ruyah/protocol";

export interface SurahMetadata {
  readonly id: number;
  readonly nameArabic: string;
  readonly nameTransliteration: string;
  readonly nameEnglish: string;
  readonly revelationPlace: string;
  readonly ayahCount: number;
  readonly bismillahPre: boolean;
}

export interface UthmaniAyahEntry {
  readonly s: number;
  readonly a: number;
  readonly w: readonly string[];
  readonly t: string;
}

export interface UthmaniDatasetFile {
  readonly version: string;
  readonly source: string;
  readonly license: string;
  readonly ayahs: readonly UthmaniAyahEntry[];
}

export interface SurahsDatasetFile {
  readonly version: string;
  readonly source: string;
  readonly surahs: readonly SurahMetadata[];
}

export interface TranslationDatasetFile {
  readonly id: TranslationId;
  readonly resourceId: number;
  readonly name: string;
  readonly author: string;
  readonly language: string;
  readonly license: string;
  readonly source: string;
  readonly verses: Readonly<Record<string, string>>;
}

export interface DatasetManifestFile {
  readonly version: string;
  readonly generatedAt: string;
  readonly surahCount: number;
  readonly ayahCount: number;
  readonly referenceAlignment: {
    readonly tilawaCoreVersion: string;
    readonly referenceAsset: string;
  };
  readonly files: Readonly<Record<string, { readonly sha256: string; readonly bytes: number }>>;
}

export interface QuranDatasetBundle {
  readonly uthmani: UthmaniDatasetFile;
  readonly surahs: SurahsDatasetFile;
  readonly translations: Readonly<Record<TranslationId, TranslationDatasetFile>>;
}
