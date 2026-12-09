import { XrScene } from "@ruyah/spatial";
import { createXRStore } from "@react-three/xr";
import { useEffect, useState } from "react";
import { AccessibilityLiveRegion } from "./components/AccessibilityLiveRegion";
import { DesktopPresentationView } from "./components/DesktopPresentationView";
import { DeveloperInspector } from "./components/DeveloperInspector";
import { OnboardingFlow } from "./components/OnboardingFlow";
import { LaunchSplash } from "./launch/LaunchSplash";
import { useRuyahStore } from "./store/useRuyahStore";
import "./styles/ruyah.css";

const xrStore = createXRStore({ emulate: false });

const MODE_ORDER = ["ambient", "follow-along", "translation"] as const;

export function App() {
  const {
    surface,
    comfort,
    enableSanctuary,
    recenterNonce,
    loadingProgress,
    quranReady,
    quranError,
    presentation,
    bootstrapQuran,
    startSession,
    pauseSession,
    resumeSession,
    triggerRecenter,
    setMode,
    exitSession,
    setInspectorOpen,
    recordXrFrameSample,
  } = useRuyahStore();

  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    void bootstrapQuran();
  }, [bootstrapQuran]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === "D" || e.key === "d")) {
        setInspectorOpen(!useRuyahStore.getState().inspectorOpen);
      } else if (surface !== "onboarding" && (e.key === "r" || e.key === "R")) {
        triggerRecenter();
      } else if (surface !== "onboarding" && (e.key === "m" || e.key === "M")) {
        const cur = useRuyahStore.getState().presentation.mode;
        const next = MODE_ORDER[(MODE_ORDER.indexOf(cur) + 1) % MODE_ORDER.length]!;
        setMode(next);
      } else if (surface !== "onboarding" && e.key === "Escape") {
        void exitSession();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [surface, triggerRecenter, setMode, exitSession, setInspectorOpen]);

  const handleEnterXr = async (kind: "ar" | "vr") => {
    await startSession("spatial-xr");
    const sessionMode = kind === "ar" ? "immersive-ar" : "immersive-vr";
    try {
      const xr = navigator.xr;
      if (xr && (await xr.isSessionSupported(sessionMode))) {
        if (kind === "ar") {
          await xrStore.enterAR();
        } else {
          await xrStore.enterVR();
        }
      }
    } catch {
      // Desktop browsers without WebXR hardware remain cleanly in the live 3D spatial preview
    }
  };

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <AccessibilityLiveRegion presentation={presentation} />

      {!splashDone && (
        <LaunchSplash
          ready={quranReady || quranError !== null}
          onDone={() => setSplashDone(true)}
        />
      )}

      {surface === "onboarding" && (
        <OnboardingFlow onEnterXr={handleEnterXr} onEnterDesktop={() => startSession("desktop")} />
      )}

      {surface === "spatial-xr" && (
        <XrScene
          xrStore={xrStore}
          presentation={presentation}
          comfort={comfort}
          recenterNonce={recenterNonce}
          enableSanctuary={enableSanctuary}
          onFrameSample={recordXrFrameSample}
        />
      )}

      <DeveloperInspector />

      {surface === "desktop" && (
        <DesktopPresentationView
          presentation={presentation}
          reducedMotion={comfort.reducedMotion}
        />
      )}

      {loadingProgress && (
        <div className="progress-overlay">
          Loading {loadingProgress.stage}: {Math.round(loadingProgress.fraction * 100)}%
          {loadingProgress.fromCache ? " (offline cache)" : ""}
        </div>
      )}

      {surface !== "onboarding" && (
        <nav className="session-chrome" aria-label="Session controls">
          <button type="button" className="chrome-btn" onClick={triggerRecenter}>
            Recenter
          </button>
          <button
            type="button"
            className="chrome-btn"
            onClick={() => {
              const next =
                MODE_ORDER[(MODE_ORDER.indexOf(presentation.mode) + 1) % MODE_ORDER.length]!;
              setMode(next);
            }}
          >
            Mode: {presentation.mode}
          </button>
          {presentation.runtimeState === "PAUSED" ? (
            <button type="button" className="chrome-btn" onClick={resumeSession}>
              Resume
            </button>
          ) : (
            <button type="button" className="chrome-btn" onClick={pauseSession}>
              Pause
            </button>
          )}
          <button type="button" className="chrome-btn" onClick={() => void exitSession()}>
            Exit
          </button>
        </nav>
      )}
    </div>
  );
}
