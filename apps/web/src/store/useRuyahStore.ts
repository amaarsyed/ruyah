import { BrowserMicController, type PreparedBrowserMic } from "@ruyah/audio";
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
import {
  pulseDemoVoiceEnergy,
  pushLiveMicDbfs,
  resetLiveAudioEnergy,
  setDemoAudioEnergyState,
} from "../audio/live-audio-level";
import { DEMO_TRACES } from "../demo-traces";
import { fetchWordInsights, getCachedWordInsights } from "../services/quran-foundation";

export type InferenceSource = "browser-worker" | "companion-ws" | "demo-playback";
export type TilawaTier = "lite" | "full";
export type ViewSurface = "onboarding" | "spatial-xr" | "desktop";

const SETTINGS_STORAGE_KEY = "ruyah.settings.v3";

interface PersistedSettings {
  mode?: PresentationMode;
  displayPreference?: DisplayPreference;
  translationId?: TranslationId;
  inferenceSource?: InferenceSource;
  tilawaTier?: TilawaTier;
  companionUrl?: string;
  selectedTraceId?: string;
  enableSanctuary?: boolean;
  comfort?: Partial<SpatialComfortSettings>;
}

function loadPersistedSettings(): PersistedSettings {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: PersistedSettings = {};
    if (parsed.mode === "ambient" || parsed.mode === "follow-along" || parsed.mode === "translation") {
      out.mode = parsed.mode;
    }
    if (
      parsed.displayPreference === "both" ||
      parsed.displayPreference === "arabic-only" ||
      parsed.displayPreference === "translation-only"
    ) {
      out.displayPreference = parsed.displayPreference;
    }
    if (parsed.translationId === "en-saheeh" || parsed.translationId === "en-pickthall") {
      out.translationId = parsed.translationId;
    }
    if (
      parsed.inferenceSource === "browser-worker" ||
      parsed.inferenceSource === "companion-ws"
    ) {
      // Never restore "demo-playback" from storage so normal launches always use live recognition
      out.inferenceSource = parsed.inferenceSource;
    }
    if (parsed.tilawaTier === "lite" || parsed.tilawaTier === "full") {
      out.tilawaTier = parsed.tilawaTier;
    }
    if (typeof parsed.companionUrl === "string" && parsed.companionUrl.trim().length > 0) {
      out.companionUrl = parsed.companionUrl;
    }
    if (
      typeof parsed.selectedTraceId === "string" &&
      DEMO_TRACES.some((t) => t.id === parsed.selectedTraceId)
    ) {
      out.selectedTraceId = parsed.selectedTraceId;
    }
    if (typeof parsed.enableSanctuary === "boolean") {
      out.enableSanctuary = parsed.enableSanctuary;
    }
    if (parsed.comfort && typeof parsed.comfort === "object") {
      const c = parsed.comfort as Record<string, unknown>;
      const comfort: {
        -readonly [K in keyof SpatialComfortSettings]?: SpatialComfortSettings[K];
      } = {};
      if (c.anchoringMode === "soft-follow" || c.anchoringMode === "world-locked") {
        comfort.anchoringMode = c.anchoringMode;
      }
      if (
        c.surfaceStyle === "frameless" ||
        c.surfaceStyle === "mist" ||
        c.surfaceStyle === "framed"
      ) {
        comfort.surfaceStyle = c.surfaceStyle;
      }
      if (typeof c.distanceM === "number" && c.distanceM >= 0.85 && c.distanceM <= 2.2) {
        comfort.distanceM = c.distanceM;
      }
      if (
        typeof c.verticalOffsetDeg === "number" &&
        c.verticalOffsetDeg >= -18 &&
        c.verticalOffsetDeg <= 8
      ) {
        comfort.verticalOffsetDeg = c.verticalOffsetDeg;
      }
      if (typeof c.scale === "number" && c.scale >= 0.75 && c.scale <= 1.4) {
        comfort.scale = c.scale;
      }
      if (typeof c.reducedMotion === "boolean") {
        comfort.reducedMotion = c.reducedMotion;
      }
      if (typeof c.showTajweed === "boolean") {
        comfort.showTajweed = c.showTajweed;
      }
      if (typeof c.showWordUnderline === "boolean") {
        comfort.showWordUnderline = c.showWordUnderline;
      }
      out.comfort = comfort;
    }
    return out;
  } catch {
    return {};
  }
}

function savePersistedSettings(state: RuyahStore): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedSettings = {
      mode: state.presentation.mode,
      displayPreference: state.presentation.displayPreference,
      translationId: state.presentation.translationId,
      // Never persist transient demo-playback as the user's permanent recognition source
      inferenceSource:
        state.inferenceSource === "demo-playback" ? "browser-worker" : state.inferenceSource,
      tilawaTier: state.tilawaTier,
      companionUrl: state.companionUrl,
      selectedTraceId: state.selectedTraceId,
      enableSanctuary: state.enableSanctuary,
      comfort: state.comfort,
    };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully
  }
}

export interface RuyahStore {
  surface: ViewSurface;
  inferenceSource: InferenceSource;
  activeSessionSource: InferenceSource;
  tilawaTier: TilawaTier;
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
  demoMuted: boolean;

  setSurface: (surface: ViewSurface) => void;
  toggleDemoMuted: () => void;
  setInferenceSource: (source: InferenceSource) => void;
  setTilawaTier: (tier: TilawaTier) => void;
  setCompanionUrl: (url: string) => void;
  setSelectedTraceId: (id: string) => void;
  setEnableSanctuary: (enabled: boolean) => void;
  updateComfort: (patch: Partial<SpatialComfortSettings>) => void;
  resetSettings: () => void;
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
  startSession: (
    targetSurface: Exclude<ViewSurface, "onboarding">,
    preparedMicOverride?: PreparedBrowserMic | null,
    sourceOverride?: InferenceSource,
  ) => Promise<void>;
  ensureMicRunning: () => Promise<void>;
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
let demoAudio: HTMLAudioElement | null = null;
let unsubState: (() => void) | null = null;
let unsubEvents: (() => void) | null = null;
const telemetryCollector = new TelemetryCollector(500);
let frameSampleCounter = 0;
let lastAudioEventUiSyncMs = 0;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function debugQueryEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

function queryModeOverride(): PresentationMode | null {
  if (typeof window === "undefined") return null;
  const m = new URLSearchParams(window.location.search).get("mode");
  if (m === "ambient" || m === "follow-along" || m === "translation") return m;
  return null;
}

const persisted = loadPersistedSettings();

export const useRuyahStore = create<RuyahStore>((set, get) => ({
  surface: "onboarding",
  inferenceSource: persisted.inferenceSource ?? "browser-worker",
  activeSessionSource: persisted.inferenceSource ?? "browser-worker",
  tilawaTier: persisted.tilawaTier ?? "lite",
  companionUrl: persisted.companionUrl ?? "ws://localhost:8787",
  selectedTraceId: persisted.selectedTraceId ?? DEMO_TRACES[0]!.id,
  enableSanctuary: persisted.enableSanctuary ?? true,
  comfort: {
    ...DEFAULT_COMFORT_SETTINGS,
    reducedMotion: prefersReducedMotion(),
    ...persisted.comfort,
  },
  recenterNonce: 0,
  loadingProgress: null,
  quranReady: false,
  quranError: null,
  presentation: {
    ...INITIAL_PRESENTATION,
    mode: queryModeOverride() ?? persisted.mode ?? "ambient",
    displayPreference: persisted.displayPreference ?? "both",
    translationId: persisted.translationId ?? "en-saheeh",
  },
  telemetry: telemetryCollector.getSnapshot(),
  rejectedEventsCount: 0,
  recentEvents: [],
  inspectorOpen: debugQueryEnabled(),
  demoMuted: false,

  setSurface: (surface) => set({ surface }),
  toggleDemoMuted: () =>
    set((s) => {
      const nextMuted = !s.demoMuted;
      if (demoAudio) {
        demoAudio.muted = nextMuted;
      }
      return { demoMuted: nextMuted };
    }),
  setInferenceSource: (inferenceSource) => {
    set({ inferenceSource });
    savePersistedSettings(get());
  },
  setTilawaTier: (tilawaTier) => {
    set({ tilawaTier });
    savePersistedSettings(get());
  },
  setCompanionUrl: (companionUrl) => {
    set({ companionUrl });
    savePersistedSettings(get());
  },
  setSelectedTraceId: (selectedTraceId) => {
    set({ selectedTraceId });
    savePersistedSettings(get());
  },
  setEnableSanctuary: (enableSanctuary) => {
    set({ enableSanctuary });
    savePersistedSettings(get());
  },
  updateComfort: (patch) => {
    set((s) => ({ comfort: { ...s.comfort, ...patch } }));
    savePersistedSettings(get());
  },
  resetSettings: () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
    const defaultComfort: SpatialComfortSettings = {
      ...DEFAULT_COMFORT_SETTINGS,
      reducedMotion: prefersReducedMotion(),
    };
    orchestrator?.setMode("ambient");
    orchestrator?.setDisplayPreference("both");
    orchestrator?.setTranslationId("en-saheeh");
    set((s) => ({
      inferenceSource: "browser-worker",
      tilawaTier: "lite",
      companionUrl: "ws://localhost:8787",
      selectedTraceId: DEMO_TRACES[0]!.id,
      enableSanctuary: true,
      comfort: defaultComfort,
      presentation: {
        ...s.presentation,
        mode: "ambient",
        displayPreference: "both",
        translationId: "en-saheeh",
      },
    }));
  },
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
    savePersistedSettings(get());
  },
  setDisplayPreference: (displayPreference) => {
    orchestrator?.setDisplayPreference(displayPreference);
    set((s) => ({ presentation: { ...s.presentation, displayPreference } }));
    savePersistedSettings(get());
  },
  setTranslationId: (translationId) => {
    orchestrator?.setTranslationId(translationId);
    set((s) => ({ presentation: { ...s.presentation, translationId } }));
    savePersistedSettings(get());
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

  startSession: async (targetSurface, preparedMicOverride, sourceOverride) => {
    const { inferenceSource: configuredSource, selectedTraceId: initialTraceId, demoMuted } = get();
    const effectiveSource = sourceOverride ?? configuredSource;
    // Prepare AudioContext + getUserMedia synchronously inside the user's tap gesture
    // before any async dataset/ONNX awaits expire transient user activation.
    const preparedMic =
      preparedMicOverride !== undefined
        ? preparedMicOverride
        : effectiveSource === "browser-worker"
          ? BrowserMicController.prepare()
          : null;
    // Also prepare audible QUL demo recitation audio synchronously inside the tap gesture
    // so Safari / visionOS / Meta Quest autoplay policies allow instant playback.
    const demoTracePreview =
      effectiveSource === "demo-playback"
        ? (DEMO_TRACES.find((t) => t.id === initialTraceId) ?? DEMO_TRACES[0]!)
        : null;
    const preparedDemoAudio =
      demoTracePreview?.audioUrl && typeof Audio !== "undefined"
        ? new Audio(demoTracePreview.audioUrl)
        : null;
    if (preparedDemoAudio) {
      preparedDemoAudio.preload = "auto";
      preparedDemoAudio.muted = demoMuted;
    }

    try {
      if (!quranResolver) {
        await get().bootstrapQuran();
      }
      if (!quranResolver) {
        throw new Error(get().quranError ?? "Canonical Qur'an dataset unavailable");
      }

      await get().exitSession();
      telemetryCollector.reset();

      const { tilawaTier, companionUrl, selectedTraceId, presentation } = get();

      let adapter: RecognitionAdapter;
      activePlayback = null;

      if (effectiveSource === "demo-playback") {
        const trace = DEMO_TRACES.find((t) => t.id === selectedTraceId) ?? DEMO_TRACES[0]!;
        activePlayback = new RecordedPlaybackAdapter(trace);
        adapter = activePlayback;
      } else if (effectiveSource === "companion-ws") {
        adapter = new CompanionWsAdapter({ url: companionUrl });
      } else {
        adapter = new TilawaWebWorkerAdapter({
          tier: tilawaTier,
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
      let presentation = next;
      if (next.currentAyah) {
        const cachedWords = getCachedWordInsights(
          next.currentAyah.surahId,
          next.currentAyah.ayahId,
        );
        if (cachedWords) {
          presentation = {
            ...next,
            currentAyah: { ...next.currentAyah, wordInsights: cachedWords },
          };
        } else if (cachedWords === undefined) {
          const { surahId, ayahId } = next.currentAyah;
          void fetchWordInsights(surahId, ayahId).then((words) => {
            if (!words) return;
            set((s) => {
              const cur = s.presentation.currentAyah;
              if (!cur || cur.surahId !== surahId || cur.ayahId !== ayahId) return s;
              return {
                presentation: {
                  ...s.presentation,
                  currentAyah: { ...cur, wordInsights: words },
                },
              };
            });
          });
        }
      }
      set({
        presentation,
        rejectedEventsCount: orchestrator?.reconciler.rejectedCount ?? 0,
      });
    });
    unsubEvents = orchestrator.subscribeEvents((ev) => {
      telemetryCollector.recordEvent(ev);
      if (ev.type === "WordAdvanced" || ev.type === "VerseChanged") {
        if (get().activeSessionSource === "demo-playback") {
          pulseDemoVoiceEnergy();
        }
      }
      if (ev.type === "AudioFrameReceived") {
        // Never trigger 24 Hz React/Zustand churn when Developer Inspector is closed
        if (!get().inspectorOpen) return;
        const now = performance.now();
        if (now - lastAudioEventUiSyncMs < 250) return;
        lastAudioEventUiSyncMs = now;
      }
      set((s) => ({
        recentEvents: [...s.recentEvents.slice(-199), ev],
        telemetry: telemetryCollector.getSnapshot(),
      }));
    });

    set({
      surface: targetSurface,
      activeSessionSource: effectiveSource,
      loadingProgress: null,
      recentEvents: [],
    });

      await orchestrator.initialize((progress) => {
        set({ loadingProgress: progress });
      });
      set({ loadingProgress: null });

      // Start Tilawa free-recitation session BEFORE streaming mic chunks so zero onset frames are lost
      await orchestrator.startListening();

      if (preparedDemoAudio) {
        demoAudio = preparedDemoAudio;
        demoAudio.currentTime = 0;
        demoAudio.muted = get().demoMuted;
        demoAudio.onended = () => setDemoAudioEnergyState(false);
        setDemoAudioEnergyState(true);
        void demoAudio.play().catch(() => {});
      }

      if (effectiveSource === "browser-worker") {
        micController = new BrowserMicController({
          onFrame: (frame, stats) => {
            pushLiveMicDbfs(frame.rmsDbfs);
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
                timestampMs: Date.now(),
                reason: "mic_interrupted",
              });
            } else if (micState === "error" && reason) {
              orchestrator?.ingestEvent({
                type: "RuntimeError",
                sequence: Date.now(),
                timestampMs: Date.now(),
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
      if (preparedDemoAudio) {
        preparedDemoAudio.pause();
        preparedDemoAudio.src = "";
      }
      throw err;
    } finally {
      set({ loadingProgress: null });
    }
  },

  ensureMicRunning: async () => {
    await micController?.ensureRunning();
  },

  pauseSession: () => {
    micController?.pause();
    demoAudio?.pause();
    setDemoAudioEnergyState(false);
    orchestrator?.pause();
  },

  resumeSession: () => {
    micController?.resume();
    if (demoAudio && demoAudio.paused && !demoAudio.ended) {
      setDemoAudioEnergyState(true);
      void demoAudio.play().catch(() => {});
    }
    orchestrator?.resume();
  },

  stepPlayback: () => {
    activePlayback?.step();
  },

  exitSession: async () => {
    resetLiveAudioEnergy();
    if (demoAudio) {
      demoAudio.pause();
      demoAudio.src = "";
      demoAudio = null;
    }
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
