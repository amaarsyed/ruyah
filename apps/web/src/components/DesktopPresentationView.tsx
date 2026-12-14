import { analyzeWordTajweed, TAJWEED_LEGEND } from "@ruyah/design-system";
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
  readonly showTajweed?: boolean;
  readonly showWordUnderline?: boolean;
}

function ArabicWordsLine({
  ayah,
  activeWordIndex,
  size,
  showTajweed = false,
  showWordUnderline = false,
  muted = false,
}: {
  readonly ayah: CanonicalAyahView;
  readonly activeWordIndex: number | null;
  readonly size: "primary" | "secondary" | "surrounding";
  readonly showTajweed?: boolean;
  readonly showWordUnderline?: boolean;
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
        const tj = !muted && showTajweed ? analyzeWordTajweed(word) : null;
        return (
          <span key={wordPos}>
            <span
              className={
                isActive
                  ? showWordUnderline
                    ? "arabic-word-active arabic-word-underline"
                    : "arabic-word-active"
                  : "arabic-word"
              }
              style={tj ? { color: tj.color } : undefined}
              title={tj ? `${tj.label} (${tj.shortHint})` : undefined}
            >
              {word}
            </span>
            {idx < ayah.words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </p>
  );
}

/**
 * Calm desktop companion renderer consuming the exact same PresentationState
 * and visual language as the WebXR spatial overlay across Ambient, Follow-Along,
 * and Translation modes (frameless transparent monochrome, Apple SF Pro + Amiri Quran).
 */
export function DesktopPresentationView({
  presentation,
  reducedMotion,
  surfaceStyle = "frameless",
  showTajweed = false,
  showWordUnderline = false,
}: DesktopPresentationViewProps) {
  const { currentAyah, previousAyah, nextAyah, mode, displayPreference, activeWordIndex } =
    presentation;
  const showArabic = displayPreference !== "translation-only";
  const showTranslation = displayPreference !== "arabic-only";
  const isFrameless = surfaceStyle !== "framed";
  const surfaceClass =
    surfaceStyle === "framed"
      ? "surface-framed"
      : surfaceStyle === "mist"
        ? "surface-frameless surface-mist"
        : "surface-frameless";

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
        ? "Preparing on-device engine…"
        : presentation.runtimeState === "PAUSED"
          ? "Paused"
          : presentation.runtimeState === "ERROR"
            ? presentation.errorMessage ?? "Recognition error"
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
                  : isQuietIdle
                    ? "status-dot-idle"
                    : ""
            }`}
            style={
              !reducedMotion && levelNorm > 0.04
                ? {
                    boxShadow: `0 0 0 ${Math.round(4 + levelNorm * 14)}px rgba(255, 255, 255, 0.18)`,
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

  const totalWords = currentAyah.words.length;
  const progressRatio =
    totalWords > 0 && activeWordIndex !== null
      ? Math.max(0.06, Math.min(1, activeWordIndex / totalWords))
      : 0.06;
  const activeInsight =
    activeWordIndex !== null && currentAyah.wordInsights
      ? currentAyah.wordInsights[activeWordIndex - 1] ?? null
      : null;
  const activeTj =
    showTajweed && activeWordIndex !== null
      ? analyzeWordTajweed(currentAyah.words[activeWordIndex - 1] ?? "")
      : null;
  const glossParts: string[] = [];
  if (activeTj) glossParts.push(`${activeTj.label} (${activeTj.shortHint})`);
  if (activeInsight?.transliteration) glossParts.push(activeInsight.transliteration);
  if (activeInsight?.translation) glossParts.push(activeInsight.translation);
  const activeGloss = glossParts.length > 0 ? glossParts.join(" · ") : null;

  return (
    <div className={`desktop-stage ${reducedMotion ? "reduced-motion" : ""}`}>
      <div
        key={`surah-${currentAyah.surahId}`}
        className={`calm-card mode-${mode} ${surfaceClass} desktop-surah-enter`}
      >
        {isFrameless ? (
          <header className="ayah-meta ayah-meta-centered">
            <span className="ayah-meta-pip" aria-hidden="true" />
            <span>
              {currentAyah.surahNameTransliteration} · {currentAyah.surahId}:{currentAyah.ayahId}
            </span>
            <span aria-hidden="true">·</span>
            {presentation.isHoldingLastConfirmed ||
            presentation.runtimeState === "RESYNCHRONIZING" ? (
              <span className="holding-pill">Holding verified ayah</span>
            ) : (
              <span dir="rtl" lang="ar" className="surah-arabic-meta">
                {currentAyah.surahNameArabic}
              </span>
            )}
          </header>
        ) : (
          <header className="ayah-meta">
            <span>
              Surah {currentAyah.surahNameTransliteration} · {currentAyah.surahId}:
              {currentAyah.ayahId}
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
        )}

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
              showTajweed={showTajweed}
              showWordUnderline={showWordUnderline}
            />
          )}
          {showArabic && showTranslation && activeGloss && (
            <p className="word-gloss-line">{activeGloss}</p>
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

        {showTajweed && showArabic && (
          <div className="tajweed-legend" aria-label="Tajweed color key">
            {TAJWEED_LEGEND.map((item) => (
              <span key={item.rule} className="tajweed-legend-item">
                <span
                  className="tajweed-legend-dot"
                  style={{ background: item.color }}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </span>
            ))}
          </div>
        )}

        <div
          className={`desktop-progress-track ${isFrameless ? "desktop-progress-centered" : ""}`}
          aria-hidden="true"
        >
          <div
            className="desktop-progress-fill"
            style={{ width: `${Math.round(progressRatio * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
