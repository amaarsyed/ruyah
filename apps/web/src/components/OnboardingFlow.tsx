import type { DisplayPreference, PresentationMode, TranslationId } from "@ruyah/protocol";
import { useState } from "react";
import { DEMO_TRACES } from "../demo-traces";
import { useRuyahStore, type InferenceSource, type TilawaTier } from "../store/useRuyahStore";
import { HomeSpatialPreview } from "./HomeSpatialPreview";
import { InstallAppButton } from "./InstallAppButton";
import { LivingPixelMark } from "./LivingPixelMark";

export interface OnboardingFlowProps {
  readonly onEnterXr: (kind: "ar" | "vr") => Promise<void>;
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

export function OnboardingFlow({ onEnterXr, onEnterDesktop }: OnboardingFlowProps) {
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

  const [showCustomize, setShowCustomize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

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
    setInferenceSource("demo-playback");
    await launch(() => onEnterXr("vr"));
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
          {!quranReady && (
            <span className="mono-tag mono-tag-muted" role="status">
              LOADING DATASET…
            </span>
          )}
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
          <InstallAppButton />
        </div>

        <div className="customize-strip">
          <button
            type="button"
            className="customize-toggle"
            aria-expanded={showCustomize}
            onClick={() => setShowCustomize((v) => !v)}
          >
            <span className="mono-tag">{showCustomize ? "[ − ] HIDE SETTINGS" : "[ + ] CUSTOMIZE"}</span>
            <span className="mono-tag mono-tag-muted">
              {sourceSummary} · {transSummary} · {surfaceSummary} · {comfort.distanceM.toFixed(2)}M
            </span>
          </button>
          <button
            type="button"
            className="demo-quick-btn"
            disabled={busy || !quranReady}
            onClick={() => void handleTryDemo()}
          >
            TRY DEMO
          </button>
        </div>

        {showCustomize && (
          <div className="comfort-drawer">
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
                    ["browser-worker", "ON-DEVICE MIC (TILAWA V2)"],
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
                      ["lite", "TILAWA LITE · 25MB (RECOMMENDED FOR QUEST)"],
                      ["full", "TILAWA FULL · 68MB (HIGHER ACCURACY)"],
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
        )}

        <footer className="privacy-footer">
          <span className="mono-tag mono-tag-muted">
            ON-DEVICE MICROPHONE ONLY · NO RECORDINGS STORED · SHIFT+D INSPECTOR
          </span>
        </footer>
      </section>
    </main>
  );
}
