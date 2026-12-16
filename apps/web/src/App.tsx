import { BrowserMicController } from "@ruyah/audio";
import { XrScene, type SpatialSplashFrameRenderer } from "@ruyah/spatial";
import { createXRStore } from "@react-three/xr";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sampleLiveAudioEnergy } from "./audio/live-audio-level";
import { AccessibilityLiveRegion } from "./components/AccessibilityLiveRegion";
import { DesktopPresentationView } from "./components/DesktopPresentationView";
import { DeveloperInspector } from "./components/DeveloperInspector";
import { OnboardingFlow } from "./components/OnboardingFlow";
import { useXrCapabilities } from "./hooks/useXrCapabilities";
import { createRenderer, type RuyahRenderer } from "./launch/canvas";
import { LaunchSplash } from "./launch/LaunchSplash";
import { GRID_H, GRID_W, INTRO_END } from "./launch/ruyah";
import { useRuyahStore, type InferenceSource } from "./store/useRuyahStore";
import "./styles/ruyah.css";

const xrStore = createXRStore({ emulate: false });

const MODE_ORDER = ["ambient", "follow-along", "translation"] as const;
const XR_HOLD_AFTER_READY = 0.75;
const XR_REDUCED_MOTION_HOLD = 1.0;

export function App() {
  const {
    surface,
    activeSessionSource,
    demoMuted,
    comfort,
    enableSanctuary,
    recenterNonce,
    loadingProgress,
    quranReady,
    quranError,
    presentation,
    bootstrapQuran,
    startSession,
    ensureMicRunning,
    pauseSession,
    resumeSession,
    toggleDemoMuted,
    triggerRecenter,
    setMode,
    exitSession,
    setInspectorOpen,
    recordXrFrameSample,
  } = useRuyahStore();

  const xrCaps = useXrCapabilities();
  const [splashDone, setSplashDone] = useState(false);
  const [xrSplashDone, setXrSplashDone] = useState(true);
  const [pendingXrEntry, setPendingXrEntry] = useState<"ar" | "vr" | null>(null);
  const xrRendererCache = useRef<WeakMap<HTMLCanvasElement, RuyahRenderer>>(new WeakMap());

  useEffect(() => {
    void bootstrapQuran();
  }, [bootstrapQuran]);

  // Whenever WebXR enters or exits an immersive session on Meta Quest / Vision Pro,
  // re-verify the AudioContext and MediaStreamTrack so OS audio-HAL switches never mute the mic.
  useEffect(() => {
    let prevSession = xrStore.getState().session;
    const unsub = xrStore.subscribe((state) => {
      if (state.session !== prevSession) {
        prevSession = state.session;
        if (state.session) {
          setPendingXrEntry(null);
          void ensureMicRunning();
          window.setTimeout(() => void ensureMicRunning(), 450);
        } else {
          void ensureMicRunning();
        }
      }
    });
    return unsub;
  }, [ensureMicRunning]);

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

  const renderSpatialSplashFrame: SpatialSplashFrameRenderer = useCallback(
    (canvas, elapsedSec, initDoneAtSec, reducedMotion) => {
      let renderer = xrRendererCache.current.get(canvas);
      if (!renderer) {
        renderer = createRenderer(canvas, GRID_W, GRID_H, { transparent: true });
        xrRendererCache.current.set(canvas, renderer);
      }
      if (reducedMotion) {
        renderer.finalFrame();
        return initDoneAtSec !== null && elapsedSec >= XR_REDUCED_MOTION_HOLD;
      }
      renderer.renderLive(elapsedSec, initDoneAtSec);
      return (
        initDoneAtSec !== null &&
        elapsedSec >= Math.max(initDoneAtSec, INTRO_END) + XR_HOLD_AFTER_READY
      );
    },
    [],
  );

  const xrSessionReady =
    presentation.runtimeState !== "UNINITIALIZED" &&
    presentation.runtimeState !== "INITIALIZING";

  const xrLaunchSplash = useMemo(
    () => ({
      active: !xrSplashDone,
      ready: xrSessionReady,
      renderFrame: renderSpatialSplashFrame,
      onDone: () => setXrSplashDone(true),
    }),
    [xrSplashDone, xrSessionReady, renderSpatialSplashFrame],
  );

  const spatialSessionActions = useMemo(
    () => ({
      onRecenter: () => triggerRecenter(),
      onCycleMode: () => {
        const cur = useRuyahStore.getState().presentation.mode;
        const next = MODE_ORDER[(MODE_ORDER.indexOf(cur) + 1) % MODE_ORDER.length]!;
        setMode(next);
      },
      onTogglePause: () => {
        if (useRuyahStore.getState().presentation.runtimeState === "PAUSED") {
          resumeSession();
        } else {
          pauseSession();
        }
      },
      onExit: () => {
        const activeSession = xrStore.getState().session;
        if (activeSession) {
          void activeSession.end().catch(() => {});
        }
        void exitSession();
      },
    }),
    [triggerRecenter, setMode, pauseSession, resumeSession, exitSession],
  );

  const enterImmersiveXr = useCallback(
    async (kind: "ar" | "vr") => {
      const sessionMode = kind === "ar" ? "immersive-ar" : "immersive-vr";
      const xr = navigator.xr;
      if (!xr || !(await xr.isSessionSupported(sessionMode))) return;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (kind === "ar") {
        await xrStore.enterAR();
      } else {
        await xrStore.enterVR();
      }
      setPendingXrEntry(null);
      await ensureMicRunning();
      window.setTimeout(() => void ensureMicRunning(), 500);
    },
    [ensureMicRunning],
  );

  const handleEnterXr = async (kind: "ar" | "vr", sourceOverride?: InferenceSource) => {
    setPendingXrEntry(null);
    // Skip 3D splash for audible QUL demo playback so word #1 syncs immediately with audio at t=0
    const currentSource = sourceOverride ?? useRuyahStore.getState().inferenceSource;
    const isDemo = currentSource === "demo-playback";
    setXrSplashDone(isDemo);

    // Prepare mic synchronously inside the tap gesture.
    // Critical Meta Quest fix: if mic permission has not been granted yet, resolve the 2D
    // permission prompt BEFORE entering immersive-ar/vr so Quest never hides the dialog behind XR.
    const preparedMic =
      currentSource === "browser-worker" ? BrowserMicController.prepare() : null;
    let micAlreadyGranted = false;
    if (preparedMic && typeof navigator !== "undefined" && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({
          name: "microphone" as PermissionName,
        });
        micAlreadyGranted = perm.state === "granted";
      } catch {
        // Safari/older browsers may not support microphone permission query
      }
    }

    const sessionPromise = startSession("spatial-xr", preparedMic, currentSource);

    if (preparedMic && !micAlreadyGranted) {
      // Wait for user to allow microphone in 2D browser before entering Quest immersive mode
      try {
        await preparedMic.streamPromise;
      } catch {
        // Permission denied or mic error — sessionPromise reports it cleanly
      }
    }

    const sessionMode = kind === "ar" ? "immersive-ar" : "immersive-vr";
    try {
      const xr = navigator.xr;
      if (xr && (await xr.isSessionSupported(sessionMode))) {
        await enterImmersiveXr(kind);
      }
    } catch {
      // If transient user activation expired while accepting the Quest mic permission prompt,
      // surface a 1-tap banner so the user can enter Passthrough/VR immediately with mic active.
      if (navigator.xr && (await navigator.xr.isSessionSupported(sessionMode).catch(() => false))) {
        setPendingXrEntry(kind);
      }
    }

    await sessionPromise;
    await ensureMicRunning();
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

      {splashDone && surface === "onboarding" && (
        <OnboardingFlow
          platform={xrCaps.platform}
          onEnterXr={handleEnterXr}
          onEnterDesktop={() => startSession("desktop")}
        />
      )}

      {surface === "spatial-xr" && (
        <XrScene
          xrStore={xrStore}
          presentation={presentation}
          comfort={comfort}
          recenterNonce={recenterNonce}
          enableSanctuary={enableSanctuary}
          resolutionScale={xrCaps.canvasResolutionScale}
          sessionActions={spatialSessionActions}
          launchSplash={xrLaunchSplash}
          getAudioLevel={sampleLiveAudioEnergy}
          onFrameSample={recordXrFrameSample}
        />
      )}

      {surface === "spatial-xr" && pendingXrEntry && (
        <button
          type="button"
          className="xr-enter-banner"
          onClick={() => void enterImmersiveXr(pendingXrEntry).catch(() => {})}
        >
          {pendingXrEntry === "ar"
            ? "MIC READY · TAP TO ENTER PASSTHROUGH (AR)"
            : "MIC READY · TAP TO ENTER IMMERSIVE VR"}
        </button>
      )}

      <DeveloperInspector />

      {surface === "desktop" && (
        <DesktopPresentationView
          presentation={presentation}
          reducedMotion={comfort.reducedMotion}
          surfaceStyle={comfort.surfaceStyle}
          showTajweed={comfort.showTajweed}
          showWordUnderline={comfort.showWordUnderline}
        />
      )}

      {loadingProgress && xrSplashDone && (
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
          {activeSessionSource === "demo-playback" && (
            <button type="button" className="chrome-btn" onClick={toggleDemoMuted}>
              {demoMuted ? "Unmute" : "Mute"}
            </button>
          )}
          <button
            type="button"
            className="chrome-btn"
            onClick={() => {
              setPendingXrEntry(null);
              void exitSession();
            }}
          >
            Exit
          </button>
        </nav>
      )}
    </div>
  );
}
