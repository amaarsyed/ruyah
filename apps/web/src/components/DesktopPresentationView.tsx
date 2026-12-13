import type {
  CanonicalAyahView,
  PresentationState,
  SpatialSurfaceStyle,
} from "@ruyah/protocol";
import { BISMILLAH_UTHMANI } from "@ruyah/quran";

export interface DesktopPresentationViewProps {
  readonly presentation: PresentationState;
  readonly reducedMotion: boolean;
  readonly surfaceStyle?: SpatialSurfaceStyle;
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
  surfaceStyle = "frameless",
}: DesktopPresentationViewProps) {
  const { currentAyah, previousAyah, nextAyah, mode, displayPreference, activeWordIndex } =
    presentation;
  const showArabic = displayPreference !== "translation-only";
  const showTranslation = displayPreference !== "arabic-only";
  const isFrameless = surfaceStyle !== "framed";
  const surfaceClass = isFrameless ? "surface-frameless" : "surface-framed";

  if (!currentAyah) {
    const hearingVoice = presentation.audioActivityDbfs > -55;
    const levelNorm = Math.max(0, Math.min(1, (presentation.audioActivityDbfs + 60) / 45));
    const isQuietIdle =
      isFrameless &&
      presentation.runtimeState === "LISTENING" &&
      !hearingVoice &&
      presentation.observedPosition === null;

    const statusText =
      presentation.runtimeState === "INITIALIZING"
        ? "Preparing offline Qur'an recognition engine…"
        : presentation.runtimeState === "PAUSED"
          ? "Session paused"
          : presentation.runtimeState === "ERROR"
            ? presentation.errorMessage ?? "Unable to start recognition"
            : presentation.observedPosition !== null
              ? "Continue reciting to lock surah…"
              : presentation.runtimeState === "ACQUIRING_POSITION" || hearingVoice
                ? "Hearing voice · Identifying…"
                : "Listening quietly for recitation…";

    const subtitleText =
      presentation.observedPosition !== null
        ? "Shared openings (like Bismillāh) lock onto the surah as you continue into the next verse."
        : "Hands-free · Recite any ayah continuously for ~2 seconds to lock canonical Uthmani text.";

    return (
      <div className={`desktop-stage ${reducedMotion ? "reduced-motion" : ""}`}>
        <div className={`calm-card waiting-card ${surfaceClass}`}>
          <span
            className={`status-dot ${
              presentation.runtimeState === "ERROR"
                ? "status-dot-warn"
                : hearingVoice || presentation.observedPosition !== null
                  ? "status-dot-hearing"
                  : ""
            }`}
            style={
              !reducedMotion && levelNorm > 0.04
                ? {
                    boxShadow: `0 0 0 ${Math.round(4 + levelNorm * 12)}px rgba(255, 255, 255, 0.22)`,
                  }
                : undefined
            }
          />
          {!isQuietIdle && <p className="waiting-title">{statusText}</p>}
          {!isFrameless && <p className="waiting-subtitle">{subtitleText}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={`desktop-stage ${reducedMotion ? "reduced-motion" : ""}`}>
      <div className={`calm-card mode-${mode} ${surfaceClass}`}>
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
