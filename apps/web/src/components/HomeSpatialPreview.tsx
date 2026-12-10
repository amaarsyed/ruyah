import type {
  CanonicalAyahView,
  DisplayPreference,
  PresentationMode,
} from "@ruyah/protocol";
import { useEffect, useState } from "react";

export interface HomeSpatialPreviewProps {
  readonly mode: PresentationMode;
  readonly displayPreference: DisplayPreference;
  readonly previousAyah: CanonicalAyahView | null;
  readonly currentAyah: CanonicalAyahView | null;
  readonly nextAyah: CanonicalAyahView | null;
  readonly reducedMotion: boolean;
}

function PreviewArabicWords({
  ayah,
  activeWordIndex,
  size,
  muted = false,
}: {
  readonly ayah: CanonicalAyahView;
  readonly activeWordIndex: number | null;
  readonly size: "primary" | "secondary" | "surrounding";
  readonly muted?: boolean;
}) {
  return (
    <p
      dir="rtl"
      lang="ar"
      className={`arabic-text preview-arabic-${size} ${muted ? "arabic-muted" : ""}`}
    >
      {ayah.words.map((word, idx) => {
        const wordPos = idx + 1;
        const isActive = !muted && activeWordIndex === wordPos;
        return (
          <span key={wordPos}>
            <span className={isActive ? "arabic-word-active" : "arabic-word"}>{word}</span>
            {idx < ayah.words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </p>
  );
}

/**
 * Live interactive preview of the in-headset Qur'an presentation.
 * Uses authentic canonical Uthmani Arabic (`Amiri Quran`) untouched inside
 * the monochrome pixel-grid frame so users feel Ruyah before launching XR.
 */
export function HomeSpatialPreview({
  mode,
  displayPreference,
  previousAyah,
  currentAyah,
  nextAyah,
  reducedMotion,
}: HomeSpatialPreviewProps) {
  const wordCount = currentAyah?.words.length ?? 4;
  const [activeWordIndex, setActiveWordIndex] = useState(2);

  useEffect(() => {
    if (reducedMotion || wordCount <= 1) {
      setActiveWordIndex(Math.min(2, wordCount));
      return;
    }
    const timer = window.setInterval(() => {
      setActiveWordIndex((cur) => (cur >= wordCount ? 1 : cur + 1));
    }, 1500);
    return () => window.clearInterval(timer);
  }, [reducedMotion, wordCount]);

  const showArabic = displayPreference !== "translation-only";
  const showTranslation = displayPreference !== "arabic-only";

  return (
    <div className="home-preview-frame" aria-label="Live spatial subtitle preview">
      <div className="home-preview-bar">
        <span className="mono-tag">00 / LIVE SPATIAL PREVIEW</span>
        <span className="mono-tag mono-tag-muted">
          {currentAyah
            ? `${currentAyah.surahNameTransliteration.toUpperCase()} · ${currentAyah.surahId}:${currentAyah.ayahId}`
            : "LOADING DATASET"}
        </span>
      </div>

      <div className={`home-preview-stage preview-mode-${mode}`}>
        {!currentAyah ? (
          <p className="mono-tag mono-tag-muted">LOADING CANONICAL UTHMANI DATASET…</p>
        ) : (
          <>
            {mode === "follow-along" && previousAyah && showArabic && (
              <PreviewArabicWords
                ayah={previousAyah}
                activeWordIndex={null}
                size="surrounding"
                muted
              />
            )}

            {showArabic && (
              <PreviewArabicWords
                ayah={currentAyah}
                activeWordIndex={activeWordIndex}
                size={mode === "translation" ? "secondary" : "primary"}
              />
            )}

            {showTranslation && (
              <p className={`preview-translation preview-translation-${mode}`}>
                {currentAyah.translationText}
              </p>
            )}

            {mode === "follow-along" && nextAyah && showArabic && (
              <PreviewArabicWords
                ayah={nextAyah}
                activeWordIndex={null}
                size="surrounding"
                muted
              />
            )}

            {mode === "translation" && showTranslation && (
              <span className="preview-attribution">{currentAyah.translatorAttribution}</span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
