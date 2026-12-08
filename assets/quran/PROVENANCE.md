# Canonical Qur'an Dataset Provenance & Licensing

Ruyah **never** renders raw ASR or LLM-generated text as Qur'an text or translation.
All text is loaded from immutable, SHA-256 verified files listed in `dataset-manifest.json`.

## 1. Uthmani Arabic Text (`uthmani-hafs.json`)
- **Source**: Tanzil Uthmani via quran-transcript 0.6.4 (MIT) (extracted verbatim from `@tilawa/core@2.1.0/assets/ref-v3.json`)
- **Rewaya**: Hafs 'an 'Asim
- **Coverage**: 114 surahs, 6,236 ayahs, 1-based word segmentation aligned 1-to-1 with Tilawa v2
- **License**: MIT (upstream Tanzil Uthmani text: CC BY 3.0 verbatim non-modification with attribution to https://tanzil.net)

## 2. Surah Metadata (`surahs.json`)
- **Source**: Quran Foundation / Quran.com API v4 (`https://api.quran.com/api/v4/chapters`)
- **Coverage**: 114 surahs with Arabic names, transliteration, English meanings, revelation place, ayah counts, and Bismillah header flags.

## 3. English Translations
### Primary Default: Saheeh International (`translations/en-saheeh.json`)
- **Translator**: Saheeh International (Saheeh International, Quran.com resource ID 20)
- **License / Terms**: Non-commercial / personal attribution via Quran.com & Tanzil; commercial redistribution requires permission from Saheeh International

### Built-in Public Domain Alternative: Pickthall (`translations/en-pickthall.json`)
- **Translator**: Mohammed Marmaduke William Pickthall (M. Pickthall, Quran.com resource ID 19)
- **License / Terms**: Public Domain (Mohammed Marmaduke William Pickthall, 1930)

## 4. Typography
- **Arabic**: Amiri Quran — SIL Open Font License (OFL) 1.1 (Khaled Hosny)
- **Latin**: Inter — SIL Open Font License (OFL) 1.1 (Rasmus Andersson)

## 5. Acoustic Recognition Models
- **Tilawa v2** (`@tilawa/core@2.1.0`) — Code: MIT License; Pre-trained ONNX model weights: Creative Commons Attribution 4.0 (CC BY 4.0) — Attribution: *"Tilawa (tilawa.dev)"*.
