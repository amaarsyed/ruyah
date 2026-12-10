import { BrowserMicController } from "@ruyah/audio";
import {
  DEFAULT_COMFORT_SETTINGS,
  type CanonicalAyahView,
  type DisplayPreference,
  type PresentationMode,
  type PresentationState,
  type RuntimeEvent,
  type SpatialComfortSettings,
  type TranslationId,
} from "@ruyah/protocol";
import { CanonicalQuranResolver, loadQuranBundleFromUrls } from "@ruyah/quran";
import {
  CompanionWsAdapter,
  RecordedPlaybackAdapter,
  TilawaWebWorkerAdapter,
  type RecognitionAdapter,
  type RecognitionLoadProgress,
} from "@ruyah/recognition";
import { RecitationRuntimeOrchestrator } from "@ruyah/runtime";
import { TelemetryCollector, type TelemetrySnapshot } from "@ruyah/telemetry";
import { create } from "zustand";
import { DEMO_TRACES } from "../demo-traces";

export type InferenceSource = "browser-worker" | "companion-ws" | "demo-playback";
export type ViewSurface = "onboarding" | "spatial-xr" | "desktop";

export interface RuyahStore {
  surface: ViewSurface;
  inferenceSource: InferenceSource;
  companionUrl: string;
  selectedTraceId: string;
  enableSanctuary: boolean;
  comfort: SpatialComfortSettings;
  recenterNonce: number;
  loadingProgress: RecognitionLoadProgress | null;
  quranReady: boolean;
  quranError: string | null;
  presentation: PresentationState;
  telemetry: TelemetrySnapshot;
  rejectedEventsCount: number;
  recentEvents: readonly RuntimeEvent[];
  inspectorOpen: boolean;

  setSurface: (surface: ViewSurface) => void;
  setInferenceSource: (source: InferenceSource) => void;
  setCompanionUrl: (url: string) => void;
  setSelectedTraceId: (id: string) => void;
  setEnableSanctuary: (enabled: boolean) => void;
  updateComfort: (patch: Partial<SpatialComfortSettings>) => void;
  triggerRecenter: () => void;
  setMode: (mode: PresentationMode) => void;
  setDisplayPreference: (pref: DisplayPreference) => void;
  setTranslationId: (id: TranslationId) => void;
  setInspectorOpen: (open: boolean) => void;
  recordXrFrameSample: (deltaMs: number) => void;
  exportTelemetryJson: () => string;
  getPreviewContext: (
    translationId: TranslationId,
  ) => {
    previous: CanonicalAyahView | null;
    current: CanonicalAyahView;
    next: CanonicalAyahView | null;
  } | null;

  bootstrapQuran: () => Promise<void>;
  startSession: (targetSurface: Exclude<ViewSurface, "onboarding">) => Promise<void>;
  pauseSession: () => void;
  resumeSession: () => void;
  stepPlayback: () => void;
  exitSession: () => Promise<void>;
}

const INITIAL_PRESENTATION: PresentationState = {
  runtimeState: "UNINITIALIZED",
  mode: "ambient",
  displayPreference: "both",
  translationId: "en-saheeh",
  confirmedPosition: null,
  observedPosition: null,
  previousAyah: null,
  currentAyah: null,
  nextAyah: null,
  activeWordIndex: null,
  isHoldingLastConfirmed: false,
  audioActivityDbfs: -100,
  executionProvider: null,
  modelVersion: null,
  errorMessage: null,
  updatedAtMs: 0,
};

let quranResolver: CanonicalQuranResolver | null = null;
let orchestrator: RecitationRuntimeOrchestrator | null = null;
let micController: BrowserMicController | null = null;
let activePlayback: RecordedPlaybackAdapter | null = null;
let unsubState: (() => void) | null = null;
let unsubEvents: (() => void) | null = null;
const telemetryCollector = new TelemetryCollector(500);
let frameSampleCounter = 0;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function debugQueryEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

function initialModeFromQuery(): PresentationMode {
  if (typeof window === "undefined") return "ambient";
  const m = new URLSearchParams(window.location.search).get("mode");
  if (m === "ambient" || m === "follow-along" || m === "translation") return m;
  return "ambient";
}

export const useRuyahStore = create<RuyahStore>((set, get) => ({
  surface: "onboarding",
  inferenceSource: "browser-worker",
  companionUrl: "ws://localhost:8787",
  selectedTraceId: DEMO_TRACES[0]!.id,
  enableSanctuary: true,
  comfort: {
    ...DEFAULT_COMFORT_SETTINGS,
    reducedMotion: prefersReducedMotion(),
  },
  recenterNonce: 0,
  loadingProgress: null,
  quranReady: false,
  quranError: null,
  presentation: {
    ...INITIAL_PRESENTATION,
    mode: initialModeFromQuery(),
  },
  telemetry: telemetryCollector.getSnapshot(),
  rejectedEventsCount: 0,
  recentEvents: [],
  inspectorOpen: debugQueryEnabled(),

  setSurface: (surface) => set({ surface }),
  setInferenceSource: (inferenceSource) => set({ inferenceSource }),
  setCompanionUrl: (companionUrl) => set({ companionUrl }),
  setSelectedTraceId: (selectedTraceId) => set({ selectedTraceId }),
  setEnableSanctuary: (enableSanctuary) => set({ enableSanctuary }),
  updateComfort: (patch) => set((s) => ({ comfort: { ...s.comfort, ...patch } })),
  triggerRecenter: () => set((s) => ({ recenterNonce: s.recenterNonce + 1 })),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),

  recordXrFrameSample: (deltaMs) => {
    telemetryCollector.recordXrFrame(deltaMs);
    frameSampleCounter++;
    // Throttle React telemetry store updates to ~2 Hz so telemetry never impacts XR frame pacing
    if (get().inspectorOpen && frameSampleCounter % 36 === 0) {
      set({ telemetry: telemetryCollector.getSnapshot() });
    }
  },

  exportTelemetryJson: () => telemetryCollector.exportTraceJson(),

  getPreviewContext: (translationId) => {
    if (!quranResolver) return null;
    return quranResolver.getContextWindow(1, 2, translationId);
  },

  setMode: (mode) => {
    orchestrator?.setMode(mode);
    set((s) => ({ presentation: { ...s.presentation, mode } }));
  },
  setDisplayPreference: (displayPreference) => {
    orchestrator?.setDisplayPreference(displayPreference);
    set((s) => ({ presentation: { ...s.presentation, displayPreference } }));
  },
  setTranslationId: (translationId) => {
    orchestrator?.setTranslationId(translationId);
    set((s) => ({ presentation: { ...s.presentation, translationId } }));
  },

  bootstrapQuran: async () => {
    if (quranResolver) return;
    try {
      const bundle = await loadQuranBundleFromUrls("/quran");
      quranResolver = new CanonicalQuranResolver(bundle);
      set({ quranReady: true, quranError: null });
    } catch (err) {
      set({
        quranReady: false,
        quranError: err instanceof Error ? err.message : String(err),
      });
    }
  },

  startSession: async (targetSurface) => {
    const { inferenceSource } = get();
    // Prepare AudioContext + getUserMedia synchronously inside the user's tap gesture
    // before any async dataset/ONNX awaits expire transient user activation.
    const preparedMic =
      inferenceSource === "browser-worker" ? BrowserMicController.prepare() : null;

    try {
      if (!quranResolver) {
        await get().bootstrapQuran();
      }
      if (!quranResolver) {
        throw new Error(get().quranError ?? "Canonical Qur'an dataset unavailable");
      }

      await get().exitSession();
      telemetryCollector.reset();

      const { companionUrl, selectedTraceId, presentation } = get();

    let adapter: RecognitionAdapter;
    activePlayback = null;

    if (inferenceSource === "demo-playback") {
      const trace = DEMO_TRACES.find((t) => t.id === selectedTraceId) ?? DEMO_TRACES[0]!;
      activePlayback = new RecordedPlaybackAdapter(trace);
      adapter = activePlayback;
    } else if (inferenceSource === "companion-ws") {
      adapter = new CompanionWsAdapter({ url: companionUrl });
    } else {
      adapter = new TilawaWebWorkerAdapter({
        tier: "lite",
        providers: ["wasm"],
      });
    }

    orchestrator = new RecitationRuntimeOrchestrator({
      quran: quranResolver,
      adapter,
      initialMode: presentation.mode,
      initialDisplayPreference: presentation.displayPreference,
      initialTranslationId: presentation.translationId,
    });

    unsubState = orchestrator.subscribeState((next) => {
      set({
        presentation: next,
        rejectedEventsCount: orchestrator?.reconciler.rejectedCount ?? 0,
      });
    });
    unsubEvents = orchestrator.subscribeEvents((ev) => {
      telemetryCollector.recordEvent(ev);
      set((s) => ({
        recentEvents: [...s.recentEvents.slice(-199), ev],
        telemetry: telemetryCollector.getSnapshot(),
      }));
    });

    set({ surface: targetSurface, loadingProgress: null, recentEvents: [] });

      await orchestrator.initialize((progress) => {
        set({ loadingProgress: progress });
      });
      set({ loadingProgress: null });

      // Start Tilawa free-recitation session BEFORE streaming mic chunks so zero onset frames are lost
      await orchestrator.startListening();

      if (inferenceSource === "browser-worker") {
        micController = new BrowserMicController({
          onFrame: (frame, stats) => {
            orchestrator?.pushAudioFrame(frame.samples, frame.sampleRate, {
              rmsDbfs: frame.rmsDbfs,
              queueDepth: stats.depth,
              droppedFrames: stats.droppedFrames,
              timestampMs: frame.capturedAtMs,
            });
          },
          onStateChange: (micState, reason) => {
            if (micState === "interrupted") {
              orchestrator?.ingestEvent({
                type: "TrackingLost",
                sequence: Date.now(),
                timestampMs: performance.now(),
                reason: "mic_interrupted",
              });
            } else if (micState === "error" && reason) {
              orchestrator?.ingestEvent({
                type: "RuntimeError",
                sequence: Date.now(),
                timestampMs: performance.now(),
                code: "MIC_ERROR",
                message: reason,
                recoverable: true,
              });
            }
          },
        });
        await micController.start(preparedMic);
      }
    } catch (err) {
      preparedMic?.release();
      throw err;
    } finally {
      set({ loadingProgress: null });
    }
  },

  pauseSession: () => {
    micController?.pause();
    orchestrator?.pause();
  },

  resumeSession: () => {
    micController?.resume();
    orchestrator?.resume();
  },

  stepPlayback: () => {
    activePlayback?.step();
  },

  exitSession: async () => {
    if (micController) {
      await micController.stop();
      micController = null;
    }
    unsubState?.();
    unsubEvents?.();
    unsubState = null;
    unsubEvents = null;
    if (orchestrator) {
      await orchestrator.dispose();
      orchestrator = null;
    }
    activePlayback = null;
    set((s) => ({
      surface: "onboarding",
      loadingProgress: null,
      presentation: {
        ...INITIAL_PRESENTATION,
        mode: s.presentation.mode,
        displayPreference: s.presentation.displayPreference,
        translationId: s.presentation.translationId,
      },
    }));
  },
}));
