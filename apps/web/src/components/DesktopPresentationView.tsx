import type { CanonicalAyahView, PresentationState } from "@ruyah/protocol";
import { BISMILLAH_UTHMANI } from "@ruyah/quran";

export interface DesktopPresentationViewProps {
  readonly presentation: PresentationState;
  readonly reducedMotion: boolean;
}

function ArabicWordsLine({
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
      className={`arabic-text arabic-${size} ${muted ? "arabic-muted" : ""}`}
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
 * Calm desktop companion renderer consuming the exact same PresentationState
 * as the WebXR spatial overlay across Ambient, Follow-Along, and Translation modes.
 */
export function DesktopPresentationView({
  presentation,
  reducedMotion,
}: DesktopPresentationViewProps) {
  const { currentAyah, previousAyah, nextAyah, mode, displayPreference, activeWordIndex } =
    presentation;
  const showArabic = displayPreference !== "translation-only";
  const showTranslation = displayPreference !== "arabic-only";

  if (!currentAyah) {
    const statusText =
      presentation.runtimeState === "INITIALIZING"
        ? "Preparing offline Qur'an recognition engine…"
        : presentation.runtimeState === "PAUSED"
          ? "Session paused"
          : presentation.runtimeState === "ERROR"
            ? presentation.errorMessage ?? "Unable to start recognition"
            : presentation.runtimeState === "ACQUIRING_POSITION"
              ? "Listening · Identifying recitation…"
              : "Listening quietly for recitation…";

    return (
      <div className={`desktop-stage ${reducedMotion ? "reduced-motion" : ""}`}>
        <div className="calm-card waiting-card">
          <span
            className={`status-dot ${presentation.runtimeState === "ERROR" ? "status-dot-warn" : ""}`}
          />
          <p className="waiting-title">{statusText}</p>
          <p className="waiting-subtitle">
            Hands-free · Canonical Uthmani text appears automatically when recitation locks.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`desktop-stage ${reducedMotion ? "reduced-motion" : ""}`}>
      <div className={`calm-card mode-${mode}`}>
        <header className="ayah-meta">
          <span>
            {currentAyah.surahNameTransliteration} · {currentAyah.surahId}:{currentAyah.ayahId}
          </span>
          {presentation.isHoldingLastConfirmed ||
          presentation.runtimeState === "RESYNCHRONIZING" ? (
            <span className="holding-pill">Holding verified ayah · Listening…</span>
          ) : (
            <span dir="rtl" lang="ar" className="surah-arabic-meta">
              {currentAyah.surahNameArabic}
            </span>
          )}
        </header>

        {currentAyah.showBismillahHeader && showArabic && (
          <p dir="rtl" lang="ar" className="bismillah-header">
            {BISMILLAH_UTHMANI}
          </p>
        )}

        {mode === "follow-along" && previousAyah && showArabic && (
          <div className="surrounding-ayah">
            <ArabicWordsLine ayah={previousAyah} activeWordIndex={null} size="surrounding" muted />
          </div>
        )}

        <div className="current-ayah-block">
          {showArabic && (
            <ArabicWordsLine
              ayah={currentAyah}
              activeWordIndex={activeWordIndex}
              size={mode === "translation" ? "secondary" : "primary"}
            />
          )}
          {showTranslation && (
            <p className={`translation-text translation-${mode}`}>{currentAyah.translationText}</p>
          )}
        </div>

        {mode === "follow-along" && nextAyah && showArabic && (
          <div className="surrounding-ayah">
            <ArabicWordsLine ayah={nextAyah} activeWordIndex={null} size="surrounding" muted />
          </div>
        )}

        {mode === "translation" && showTranslation && (
          <footer className="translator-footer">{currentAyah.translatorAttribution}</footer>
        )}
      </div>
    </div>
  );
}
