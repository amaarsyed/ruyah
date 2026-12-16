import type { DisplayPreference, PresentationMode, TranslationId } from "@ruyah/protocol";
import { useEffect, useState } from "react";
import { DEMO_TRACES } from "../demo-traces";
import type { SpatialPlatform } from "../hooks/useXrCapabilities";
import { useRuyahStore, type InferenceSource, type TilawaTier } from "../store/useRuyahStore";
import { HomeSpatialPreview } from "./HomeSpatialPreview";
import { InstallAppButton } from "./InstallAppButton";
import { LivingPixelMark } from "./LivingPixelMark";

export interface OnboardingFlowProps {
  readonly platform?: SpatialPlatform;
  readonly onEnterXr: (kind: "ar" | "vr", sourceOverride?: InferenceSource) => Promise<void>;
  readonly onEnterDesktop: () => Promise<void>;
}

const MODE_CARDS: ReadonlyArray<{
  readonly id: PresentationMode;
  readonly index: string;
  readonly label: string;
  readonly caption: string;
}> = [
  { id: "ambient", index: "01", label: "AMBIENT", caption: "Single ayah · minimal AR" },
  { id: "follow-along", index: "02", label: "FOLLOW-ALONG", caption: "Prev · current · upcoming" },
  { id: "translation", index: "03", label: "TRANSLATION", caption: "Meaning-first · Arabic above" },
];

function TajweedSymbolIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* Iconic Arabic Maddah wave (~) + diamond nuqtah dot for Tajweed rules */}
      <path d="M4.5 10.5c1.8-2.6 4.4-2.6 6.2 0 1.8 2.6 4.4 2.6 6.2 0 1-1.4 1.8-1.9 2.6-1.9" />
      <rect x="10.4" y="15.2" width="3.2" height="3.2" transform="rotate(45 12 16.8)" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SettingsGearIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3.25" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-2.12 2.12-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21h-3v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06-2.12-2.12.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3v-3h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06 2.12-2.12.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3h3v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06 2.12 2.12-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21v3h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function VrHeadsetIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      <path d="M2.5 8.5C2.5 7.12 3.62 6 5 6h14c1.38 0 2.5 1.12 2.5 2.5v6.5c0 1.38-1.12 2.5-2.5 2.5h-4.2l-1.8-2.4a1.25 1.25 0 0 0-2 0L9.2 17.5H5c-1.38 0-2.5-1.12-2.5-2.5V8.5z" />
      <circle cx="8" cy="11.5" r="1.5" />
      <circle cx="16" cy="11.5" r="1.5" />
    </svg>
  );
}

export function OnboardingFlow({
  platform = "desktop",
  onEnterXr,
  onEnterDesktop,
}: OnboardingFlowProps) {
  const {
    inferenceSource,
    tilawaTier,
    companionUrl,
    selectedTraceId,
    enableSanctuary,
    comfort,
    presentation,
    quranReady,
    quranError,
    setInferenceSource,
    setTilawaTier,
    setCompanionUrl,
    setSelectedTraceId,
    setEnableSanctuary,
    updateComfort,
    resetSettings,
    setMode,
    setDisplayPreference,
    setTranslationId,
    getPreviewContext,
  } = useRuyahStore();

  const [showSettings, setShowSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowSettings(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showSettings]);

  const previewWindow = quranReady ? getPreviewContext(presentation.translationId) : null;

  const launch = async (fn: () => Promise<void>) => {
    setBusy(true);
    setLaunchError(null);
    try {
      await fn();
    } catch (err) {
      setLaunchError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTryDemo = async () => {
    // One-shot demo launch: never overwrite the user's live microphone recognition preference
    await launch(() => onEnterXr("vr", "demo-playback"));
  };

  const sourceSummary =
    inferenceSource === "browser-worker"
      ? `MIC (${tilawaTier.toUpperCase()})`
      : inferenceSource === "companion-ws"
        ? "COMPANION WS"
        : "DEMO REPLAY";
  const transSummary =
    presentation.displayPreference === "arabic-only"
      ? "ARABIC ONLY"
      : presentation.translationId === "en-saheeh"
        ? "SAHEEH"
        : "PICKTHALL";
  const surfaceSummary =
    comfort.surfaceStyle === "frameless"
      ? "TRANSPARENT"
      : comfort.surfaceStyle === "mist"
        ? "MIST"
        : "FRAMED";

  return (
    <main className={`onboarding-shell ${comfort.reducedMotion ? "reduced-motion" : ""}`}>
      <section className="onboarding-card">
        <header className="home-topbar">
          <div className="brand-mark-row">
            <LivingPixelMark reducedMotion={comfort.reducedMotion} />
          </div>
          <div className="topbar-actions">
            {!quranReady && (
              <span className="mono-tag mono-tag-muted" role="status">
                LOADING DATASET…
              </span>
            )}
            <button
              type="button"
              className={`settings-icon-btn ${comfort.showTajweed ? "settings-icon-btn-active" : ""}`}
              aria-label="Toggle Tajweed rules"
              aria-pressed={comfort.showTajweed}
              title={comfort.showTajweed ? "Tajweed rules: On" : "Tajweed rules: Off"}
              onClick={() => updateComfort({ showTajweed: !comfort.showTajweed })}
            >
              <TajweedSymbolIcon />
            </button>
            <button
              type="button"
              className={`settings-icon-btn ${showSettings ? "settings-icon-btn-active" : ""}`}
              aria-label="Settings"
              aria-expanded={showSettings}
              aria-haspopup="dialog"
              title="Settings"
              onClick={() => setShowSettings((v) => !v)}
            >
              <SettingsGearIcon />
            </button>
          </div>
        </header>

        <div className="brand-header">
          <h1 className="brand-title">Follow and understand live Qur&apos;an recitation.</h1>
          <p className="brand-subtitle">
            Hands-free spatial subtitles for listening, learning, and gatherings. Strictly
            on-device recognition.
          </p>
        </div>

        <HomeSpatialPreview
          mode={presentation.mode}
          displayPreference={presentation.displayPreference}
          previousAyah={previewWindow?.previous ?? null}
          currentAyah={previewWindow?.current ?? null}
          nextAyah={previewWindow?.next ?? null}
          showTajweed={comfort.showTajweed}
          showWordUnderline={comfort.showWordUnderline}
          reducedMotion={comfort.reducedMotion}
        />

        <div className="mode-grid" role="radiogroup" aria-label="Presentation Mode">
          {MODE_CARDS.map((card) => {
            const active = presentation.mode === card.id;
            return (
              <button
                key={card.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`mode-cell ${active ? "mode-cell-active" : ""}`}
                onClick={() => setMode(card.id)}
              >
                <span className="mode-cell-head">
                  <span className={`mode-pip ${active ? "mode-pip-active" : ""}`} aria-hidden="true" />
                  <span className="mono-tag mode-index">{card.index}</span>
                  <span className="mono-tag mode-name">{card.label}</span>
                </span>
                <span className="mode-caption">{card.caption}</span>
              </button>
            );
          })}
        </div>

        {(quranError || launchError) && (
          <p className="error-banner" role="alert">
            {launchError ?? quranError}
          </p>
        )}

        <div className="launch-actions">
          {platform === "apple-vision-pro" ? (
            <>
              <button
                type="button"
                className="primary-cta"
                disabled={busy || !quranReady}
                onClick={() => void launch(onEnterDesktop)}
              >
                <span className="cta-pip" aria-hidden="true" />
                <span>FLOATING WINDOW (PASSTHROUGH)</span>
              </button>
              <button
                type="button"
                className="secondary-cta"
                disabled={busy || !quranReady}
                onClick={() => void launch(() => onEnterXr("vr"))}
              >
                IMMERSIVE SPACE (VR)
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="primary-cta"
                disabled={busy || !quranReady}
                onClick={() => void launch(() => onEnterXr("ar"))}
              >
                <span className="cta-pip" aria-hidden="true" />
                <span>ENTER PASSTHROUGH (AR)</span>
              </button>
              <button
                type="button"
                className="secondary-cta"
                disabled={busy || !quranReady}
                onClick={() => void launch(() => onEnterXr("vr"))}
              >
                IMMERSIVE VR
              </button>
              <button
                type="button"
                className="secondary-cta"
                disabled={busy || !quranReady}
                onClick={() => void launch(onEnterDesktop)}
              >
                DESKTOP
              </button>
            </>
          )}
          <button
            type="button"
            className="secondary-cta demo-vr-cta"
            disabled={busy || !quranReady}
            onClick={() => void handleTryDemo()}
          >
            <VrHeadsetIcon />
            <span>TRY DEMO</span>
          </button>
          <InstallAppButton />
        </div>
      </section>

      {showSettings && (
        <div
          className="settings-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Ruyah Settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSettings(false);
          }}
        >
          <div className="settings-modal-panel">
            <div className="settings-modal-head">
              <div className="settings-modal-title-group">
                <span className="mono-tag">SETTINGS</span>
                <span className="mono-tag mono-tag-muted">
                  {sourceSummary} · {transSummary} · {surfaceSummary} · {comfort.distanceM.toFixed(2)}M
                </span>
              </div>
              <button
                type="button"
                className="settings-close-btn"
                aria-label="Close settings"
                onClick={() => setShowSettings(false)}
              >
                ✕
              </button>
            </div>

            <div className="comfort-drawer settings-modal-body">
              <div className="config-group">
                <label className="config-label">TEXT &amp; TRANSLATION</label>
                <div className="segmented-row">
                  {(
                    [
                      ["both", "ARABIC + ENGLISH"],
                      ["arabic-only", "ARABIC ONLY"],
                      ["translation-only", "TRANSLATION ONLY"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`seg-btn ${presentation.displayPreference === id ? "seg-btn-active" : ""}`}
                      onClick={() => setDisplayPreference(id as DisplayPreference)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="segmented-row" style={{ marginTop: 8 }}>
                  {(
                    [
                      ["en-saheeh", "SAHEEH INTERNATIONAL"],
                      ["en-pickthall", "PICKTHALL (PUBLIC DOMAIN)"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`seg-btn ${presentation.translationId === id ? "seg-btn-active" : ""}`}
                      onClick={() => setTranslationId(id as TranslationId)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="config-group">
                <label className="config-label">RECOGNITION SOURCE</label>
                <div className="segmented-row">
                  {(
                    [
                      ["browser-worker", "ON-DEVICE MIC (TILAWA V3)"],
                      ["companion-ws", "LAPTOP COMPANION WS"],
                      ["demo-playback", "DEMO REPLAY (NO MIC)"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`seg-btn ${inferenceSource === id ? "seg-btn-active" : ""}`}
                      onClick={() => setInferenceSource(id as InferenceSource)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {inferenceSource === "browser-worker" && (
                  <div className="segmented-row" style={{ marginTop: 8 }}>
                    {(
                      [
                        ["lite", "TILAWA V3 LITE · 24MB (RECOMMENDED FOR QUEST)"],
                        ["full", "TILAWA V3 FULL · 65MB (VISION PRO / DESKTOP)"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={`seg-btn ${tilawaTier === id ? "seg-btn-active" : ""}`}
                        onClick={() => setTilawaTier(id as TilawaTier)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}

                {inferenceSource === "companion-ws" && (
                  <input
                    type="text"
                    value={companionUrl}
                    onChange={(e) => setCompanionUrl(e.target.value)}
                    placeholder="ws://192.168.1.x:8787"
                    className="text-input"
                    aria-label="Companion WebSocket URL"
                  />
                )}

                {inferenceSource === "demo-playback" && (
                  <select
                    value={selectedTraceId}
                    onChange={(e) => setSelectedTraceId(e.target.value)}
                    className="text-input"
                    aria-label="Deterministic demo recitation"
                  >
                    {DEMO_TRACES.map((trace) => (
                      <option key={trace.id} value={trace.id}>
                        {trace.name} — {trace.description}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="config-group">
                <label className="config-label">SPATIAL COMFORT &amp; ACCESSIBILITY</label>
                <div className="comfort-row">
                  <span className="mono-tag mono-tag-muted">VR BACKDROP</span>
                  <div className="segmented-row">
                    <button
                      type="button"
                      className={`seg-btn ${comfort.surfaceStyle === "frameless" ? "seg-btn-active" : ""}`}
                      onClick={() => updateComfort({ surfaceStyle: "frameless" })}
                    >
                      TRANSPARENT
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${comfort.surfaceStyle === "mist" ? "seg-btn-active" : ""}`}
                      onClick={() => updateComfort({ surfaceStyle: "mist" })}
                    >
                      SOFT MIST
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${comfort.surfaceStyle === "framed" ? "seg-btn-active" : ""}`}
                      onClick={() => updateComfort({ surfaceStyle: "framed" })}
                    >
                      FRAMED BOX
                    </button>
                  </div>
                </div>
                <div className="comfort-row">
                  <span className="mono-tag mono-tag-muted">ANCHORING</span>
                  <div className="segmented-row">
                    <button
                      type="button"
                      className={`seg-btn ${comfort.anchoringMode === "soft-follow" ? "seg-btn-active" : ""}`}
                      onClick={() => updateComfort({ anchoringMode: "soft-follow" })}
                    >
                      SOFT HEAD-FOLLOW
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${comfort.anchoringMode === "world-locked" ? "seg-btn-active" : ""}`}
                      onClick={() => updateComfort({ anchoringMode: "world-locked" })}
                    >
                      WORLD-LOCKED
                    </button>
                  </div>
                </div>
                <label className="comfort-slider">
                  <span className="mono-tag mono-tag-muted">
                    DISTANCE ({comfort.distanceM.toFixed(2)} M)
                  </span>
                  <input
                    type="range"
                    className="pixel-range"
                    min="0.85"
                    max="2.2"
                    step="0.05"
                    value={comfort.distanceM}
                    onChange={(e) => updateComfort({ distanceM: Number(e.target.value) })}
                  />
                </label>
                <label className="comfort-slider">
                  <span className="mono-tag mono-tag-muted">
                    VERTICAL OFFSET ({comfort.verticalOffsetDeg}°)
                  </span>
                  <input
                    type="range"
                    className="pixel-range"
                    min="-18"
                    max="8"
                    step="1"
                    value={comfort.verticalOffsetDeg}
                    onChange={(e) => updateComfort({ verticalOffsetDeg: Number(e.target.value) })}
                  />
                </label>
                <label className="comfort-slider">
                  <span className="mono-tag mono-tag-muted">
                    OVERLAY SCALE ({Math.round(comfort.scale * 100)}%)
                  </span>
                  <input
                    type="range"
                    className="pixel-range"
                    min="0.75"
                    max="1.4"
                    step="0.05"
                    value={comfort.scale}
                    onChange={(e) => updateComfort({ scale: Number(e.target.value) })}
                  />
                </label>
                <div className="checkbox-row">
                  <label className="pixel-check">
                    <input
                      type="checkbox"
                      checked={comfort.showTajweed}
                      onChange={(e) => updateComfort({ showTajweed: e.target.checked })}
                    />
                    <span>Tajweed color rules</span>
                  </label>
                  <label className="pixel-check">
                    <input
                      type="checkbox"
                      checked={comfort.showWordUnderline}
                      onChange={(e) => updateComfort({ showWordUnderline: e.target.checked })}
                    />
                    <span>Underline active Arabic word</span>
                  </label>
                  <label className="pixel-check">
                    <input
                      type="checkbox"
                      checked={enableSanctuary}
                      onChange={(e) => setEnableSanctuary(e.target.checked)}
                    />
                    <span>Quiet twilight sanctuary in VR</span>
                  </label>
                  <label className="pixel-check">
                    <input
                      type="checkbox"
                      checked={comfort.reducedMotion}
                      onChange={(e) => updateComfort({ reducedMotion: e.target.checked })}
                    />
                    <span>Reduced motion</span>
                  </label>
                </div>
                <div className="comfort-row" style={{ marginTop: 6 }}>
                  <span className="mono-tag mono-tag-muted">
                    SETTINGS AUTO-SAVE ON THIS DEVICE
                  </span>
                  <button type="button" className="seg-btn" onClick={resetSettings}>
                    RESET DEFAULTS
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
