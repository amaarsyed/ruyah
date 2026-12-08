import type {
  DisplayPreference,
  PresentationMode,
  TranslationId,
} from "@ruyah/protocol";
import { useState } from "react";
import { DEMO_TRACES } from "../demo-traces";
import { useRuyahStore, type InferenceSource } from "../store/useRuyahStore";
import { InstallAppButton } from "./InstallAppButton";

export interface OnboardingFlowProps {
  readonly onEnterXr: (kind: "ar" | "vr") => Promise<void>;
  readonly onEnterDesktop: () => Promise<void>;
}

export function OnboardingFlow({ onEnterXr, onEnterDesktop }: OnboardingFlowProps) {
  const {
    inferenceSource,
    companionUrl,
    selectedTraceId,
    enableSanctuary,
    comfort,
    presentation,
    quranReady,
    quranError,
    setInferenceSource,
    setCompanionUrl,
    setSelectedTraceId,
    setEnableSanctuary,
    updateComfort,
    setMode,
    setDisplayPreference,
    setTranslationId,
  } = useRuyahStore();

  const [showComfort, setShowComfort] = useState(false);
  const [busy, setBusy] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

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

  return (
    <main className="onboarding-shell">
      <section className="onboarding-card">
        <div className="brand-header">
          <div className="brand-mark-row">
            <img src="/icons/icon-192.png" alt="Ruyah logo" className="brand-logo" />
            <p className="brand-eyebrow">RUYAH · رؤية</p>
          </div>
          <h1 className="brand-title">Follow and understand live Qur&apos;an recitation.</h1>
          <p className="brand-subtitle">
            An offline-first spatial companion for listening, learning, and recitation gatherings.
            Once recitation begins, Ruyah stays hands-free.
          </p>
        </div>

        <div className="config-grid">
          <div className="config-group">
            <label className="config-label">Presentation Mode</label>
            <div className="segmented-row">
              {(
                [
                  ["ambient", "Ambient"],
                  ["follow-along", "Follow-Along"],
                  ["translation", "Translation"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`seg-btn ${presentation.mode === id ? "seg-btn-active" : ""}`}
                  onClick={() => setMode(id as PresentationMode)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="config-group">
            <label className="config-label">Text &amp; Translation</label>
            <div className="segmented-row">
              {(
                [
                  ["both", "Arabic + English"],
                  ["arabic-only", "Arabic Only"],
                  ["translation-only", "Translation Only"],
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
                  ["en-saheeh", "Saheeh International"],
                  ["en-pickthall", "Pickthall (Public Domain)"],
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
            <label className="config-label">Recognition Engine Source</label>
            <div className="segmented-row">
              {(
                [
                  ["browser-worker", "On-Device Mic (Tilawa v2)"],
                  ["companion-ws", "Laptop Companion WS"],
                  ["demo-playback", "Demo Replay (No Mic)"],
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
        </div>

        <button
          type="button"
          className="link-toggle"
          onClick={() => setShowComfort((v) => !v)}
        >
          {showComfort ? "Hide" : "Adjust"} spatial comfort &amp; accessibility
        </button>

        {showComfort && (
          <div className="comfort-drawer">
            <div className="comfort-row">
              <span>Anchoring</span>
              <div className="segmented-row">
                <button
                  type="button"
                  className={`seg-btn ${comfort.anchoringMode === "soft-follow" ? "seg-btn-active" : ""}`}
                  onClick={() => updateComfort({ anchoringMode: "soft-follow" })}
                >
                  Soft Head-Follow
                </button>
                <button
                  type="button"
                  className={`seg-btn ${comfort.anchoringMode === "world-locked" ? "seg-btn-active" : ""}`}
                  onClick={() => updateComfort({ anchoringMode: "world-locked" })}
                >
                  World-Locked
                </button>
              </div>
            </div>
            <label className="comfort-slider">
              <span>Distance ({comfort.distanceM.toFixed(2)} m)</span>
              <input
                type="range"
                min="1.2"
                max="2.5"
                step="0.05"
                value={comfort.distanceM}
                onChange={(e) => updateComfort({ distanceM: Number(e.target.value) })}
              />
            </label>
            <label className="comfort-slider">
              <span>Vertical offset ({comfort.verticalOffsetDeg}°)</span>
              <input
                type="range"
                min="-20"
                max="0"
                step="1"
                value={comfort.verticalOffsetDeg}
                onChange={(e) => updateComfort({ verticalOffsetDeg: Number(e.target.value) })}
              />
            </label>
            <label className="comfort-slider">
              <span>Overlay scale ({Math.round(comfort.scale * 100)}%)</span>
              <input
                type="range"
                min="0.75"
                max="1.4"
                step="0.05"
                value={comfort.scale}
                onChange={(e) => updateComfort({ scale: Number(e.target.value) })}
              />
            </label>
            <div className="checkbox-row">
              <label>
                <input
                  type="checkbox"
                  checked={enableSanctuary}
                  onChange={(e) => setEnableSanctuary(e.target.checked)}
                />
                <span>Quiet twilight sanctuary in VR</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={comfort.reducedMotion}
                  onChange={(e) => updateComfort({ reducedMotion: e.target.checked })}
                />
                <span>Reduced motion</span>
              </label>
            </div>
          </div>
        )}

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
            Enter Passthrough (Meta Quest AR)
          </button>
          <button
            type="button"
            className="secondary-cta"
            disabled={busy || !quranReady}
            onClick={() => void launch(() => onEnterXr("vr"))}
          >
            Enter Immersive VR
          </button>
          <button
            type="button"
            className="secondary-cta"
            disabled={busy || !quranReady}
            onClick={() => void launch(onEnterDesktop)}
          >
            Open Desktop Companion
          </button>
          <InstallAppButton />
        </div>

        <footer className="privacy-footer">
          <span>
            {quranReady
              ? "Canonical Uthmani dataset ready (6,236 ayahs · offline-first)."
              : "Loading canonical Qur'an dataset…"}
          </span>
          <span>Microphone stays strictly on-device. No recordings are stored or uploaded.</span>
        </footer>
      </section>
    </main>
  );
}
