import type {
  DisplayPreference,
  PresentationMode,
  PresentationState,
  RuntimeEvent,
  RuntimeState,
  TranslationId,
} from "@ruyah/protocol";
import type { CanonicalQuranResolver } from "@ruyah/quran";
import type { RecognitionAdapter, RecognitionLoadProgress } from "@ruyah/recognition";
import { TemporalReconciler, type ReconcilerPolicy } from "./reconciler.js";
import { RuntimeStateMachine, type StateTransitionRecord } from "./state-machine.js";

export interface OrchestratorOptions {
  readonly quran: CanonicalQuranResolver;
  readonly adapter: RecognitionAdapter;
  readonly policy?: Partial<ReconcilerPolicy>;
  readonly initialMode?: PresentationMode;
  readonly initialDisplayPreference?: DisplayPreference;
  readonly initialTranslationId?: TranslationId;
  readonly maxEventHistory?: number;
}

export class RecitationRuntimeOrchestrator {
  readonly fsm = new RuntimeStateMachine();
  readonly reconciler: TemporalReconciler;
  private readonly quran: CanonicalQuranResolver;
  private adapter: RecognitionAdapter;
  private adapterUnsub: (() => void) | null = null;
  private readonly stateListeners = new Set<(state: PresentationState) => void>();
  private readonly eventListeners = new Set<(event: RuntimeEvent) => void>();
  private readonly eventHistory: RuntimeEvent[] = [];
  private readonly maxEventHistory: number;

  private mode: PresentationMode;
  private displayPreference: DisplayPreference;
  private translationId: TranslationId;
  private audioActivityDbfs = -100;
  private lastAudioNotifyMs = 0;
  private lastVoiceActive = false;
  private executionProvider: string | null = null;
  private modelVersion: string | null = null;
  private errorMessage: string | null = null;
  private isHoldingLastConfirmed = false;
  private derivedSeq = 1_000_000;
  private updatedAtMs = 0;

  constructor(options: OrchestratorOptions) {
    this.quran = options.quran;
    this.adapter = options.adapter;
    this.reconciler = new TemporalReconciler(options.quran, options.policy);
    this.mode = options.initialMode ?? "ambient";
    this.displayPreference = options.initialDisplayPreference ?? "both";
    this.translationId = options.initialTranslationId ?? "en-saheeh";
    this.maxEventHistory = options.maxEventHistory ?? 500;
    this.bindAdapter(options.adapter);
  }

  private bindAdapter(adapter: RecognitionAdapter): void {
    this.adapterUnsub?.();
    this.adapter = adapter;
    this.adapterUnsub = adapter.subscribe((event) => {
      this.ingestEvent(event);
    });
  }

  async switchAdapter(adapter: RecognitionAdapter): Promise<void> {
    await this.adapter.stopSession().catch(() => {});
    this.reconciler.reset();
    this.fsm.reset();
    this.errorMessage = null;
    this.isHoldingLastConfirmed = false;
    this.bindAdapter(adapter);
    this.notifyState();
  }

  get state(): RuntimeState {
    return this.fsm.state;
  }

  get events(): readonly RuntimeEvent[] {
    return this.eventHistory;
  }

  get transitions(): readonly StateTransitionRecord[] {
    return this.fsm.transitions;
  }

  getPresentationState(): PresentationState {
    const confirmed = this.reconciler.confirmedPosition;
    const window = confirmed
      ? this.quran.getContextWindow(confirmed.surahId, confirmed.ayahId, this.translationId)
      : null;

    return Object.freeze({
      runtimeState: this.fsm.state,
      mode: this.mode,
      displayPreference: this.displayPreference,
      translationId: this.translationId,
      confirmedPosition: confirmed,
      observedPosition: this.reconciler.observedPosition,
      previousAyah: window?.previous ?? null,
      currentAyah: window?.current ?? null,
      nextAyah: window?.next ?? null,
      activeWordIndex: confirmed?.wordIndex ?? null,
      isHoldingLastConfirmed: this.isHoldingLastConfirmed,
      audioActivityDbfs: this.audioActivityDbfs,
      executionProvider: this.executionProvider,
      modelVersion: this.modelVersion,
      errorMessage: this.errorMessage,
      updatedAtMs: this.updatedAtMs,
    });
  }

  subscribeState(listener: (state: PresentationState) => void): () => void {
    this.stateListeners.add(listener);
    listener(this.getPresentationState());
    return () => this.stateListeners.delete(listener);
  }

  subscribeEvents(listener: (event: RuntimeEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  setMode(mode: PresentationMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.notifyState();
  }

  setDisplayPreference(pref: DisplayPreference): void {
    if (this.displayPreference === pref) return;
    this.displayPreference = pref;
    this.notifyState();
  }

  setTranslationId(id: TranslationId): void {
    if (this.translationId === id) return;
    this.translationId = id;
    this.notifyState();
  }

  async initialize(onProgress?: (progress: RecognitionLoadProgress) => void): Promise<void> {
    this.errorMessage = null;
    this.fsm.transition("INITIALIZING", "initialize_requested", Date.now());
    this.notifyState();
    try {
      await this.adapter.initialize(onProgress);
      if (this.fsm.state === "INITIALIZING") {
        this.fsm.transition("READY", "adapter_initialized", Date.now());
        this.notifyState();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.errorMessage = msg;
      this.fsm.transition("ERROR", msg, Date.now());
      this.recordAndBroadcast({
        type: "RuntimeError",
        sequence: ++this.derivedSeq,
        timestampMs: Date.now(),
        code: "INIT_FAILED",
        message: msg,
        recoverable: true,
      });
      this.notifyState();
      throw err;
    }
  }

  async startListening(): Promise<void> {
    if (this.fsm.state === "UNINITIALIZED") {
      await this.initialize();
    }
    this.errorMessage = null;
    this.reconciler.reset();
    this.isHoldingLastConfirmed = false;
    this.fsm.transition("LISTENING", "session_started", Date.now());
    this.notifyState();
    await this.adapter.startSession();
  }

  pushAudioFrame(
    samples: Float32Array,
    sampleRate: number,
    meta: { rmsDbfs: number; queueDepth: number; droppedFrames: number; timestampMs?: number },
  ): void {
    const now = meta.timestampMs ?? Date.now();
    this.audioActivityDbfs = meta.rmsDbfs;
    const frameEvent: RuntimeEvent = {
      type: "AudioFrameReceived",
      sequence: ++this.derivedSeq,
      timestampMs: now,
      sampleRate,
      sampleCount: samples.length,
      rmsDbfs: meta.rmsDbfs,
      queueDepth: meta.queueDepth,
      droppedFrames: meta.droppedFrames,
    };
    this.recordAndBroadcast(frameEvent);

    let stateChanged = false;
    const voiceActive = meta.rmsDbfs > -55;

    if (this.fsm.state === "LISTENING" && voiceActive) {
      this.fsm.transition("ACQUIRING_POSITION", "speech_detected", now);
      stateChanged = true;
    }

    const inactivityState = this.reconciler.evaluateInactivity(now, this.fsm.state);
    if (inactivityState !== this.fsm.state) {
      this.isHoldingLastConfirmed = Boolean(this.reconciler.confirmedPosition);
      this.fsm.transition(inactivityState, "silence_timeout", now);
      stateChanged = true;
    }

    this.adapter.pushAudio(samples, sampleRate, now);

    // Avoid broadcasting 24 Hz React/WebGL state updates on raw audio frames when no ayah or
    // FSM state changed (live waveforms read the zero-overhead audio level bus at 60–90 Hz).
    // Notify immediately on FSM transitions or voice-onset edges while waiting for first lock.
    const voiceEdgeWhileWaiting =
      !this.reconciler.confirmedPosition && voiceActive !== this.lastVoiceActive;
    this.lastVoiceActive = voiceActive;

    if (stateChanged || voiceEdgeWhileWaiting || (!this.reconciler.confirmedPosition && now - this.lastAudioNotifyMs >= 350)) {
      this.lastAudioNotifyMs = now;
      this.notifyState();
    }
  }

  pause(): void {
    this.adapter.pause();
    this.fsm.transition("PAUSED", "user_paused", Date.now());
    this.notifyState();
  }

  resume(): void {
    this.adapter.resume();
    this.fsm.transition(
      this.reconciler.confirmedPosition ? "TRACKING" : "LISTENING",
      "user_resumed",
      Date.now(),
    );
    this.notifyState();
  }

  async stop(): Promise<void> {
    await this.adapter.stopSession();
    this.reconciler.reset();
    this.isHoldingLastConfirmed = false;
    this.fsm.transition("READY", "session_stopped", Date.now());
    this.notifyState();
  }

  async recover(): Promise<void> {
    this.errorMessage = null;
    this.reconciler.reset();
    this.fsm.transition("INITIALIZING", "recovery_requested", Date.now());
    this.notifyState();
    await this.initialize();
  }

  async dispose(): Promise<void> {
    this.adapterUnsub?.();
    this.adapterUnsub = null;
    await this.adapter.dispose();
    this.stateListeners.clear();
    this.eventListeners.clear();
  }

  /**
   * Public ingestion entry point for domain events from any RecognitionAdapter
   * or deterministic replay harness.
   */
  ingestEvent(event: RuntimeEvent): void {
    this.updatedAtMs = event.timestampMs;
    this.recordAndBroadcast(event);

    switch (event.type) {
      case "ModelInitialized": {
        this.executionProvider = event.executionProvider;
        this.modelVersion = event.modelVersion;
        if (this.fsm.state === "INITIALIZING" || this.fsm.state === "UNINITIALIZED") {
          this.fsm.transition("READY", "model_initialized", event.timestampMs);
        }
        break;
      }

      case "AudioFrameReceived": {
        this.audioActivityDbfs = event.rmsDbfs;
        if (this.fsm.state === "LISTENING" && event.rmsDbfs > -55) {
          this.fsm.transition("ACQUIRING_POSITION", "audio_activity", event.timestampMs);
        }
        const nextBySilence = this.reconciler.evaluateInactivity(event.timestampMs, this.fsm.state);
        if (nextBySilence !== this.fsm.state) {
          this.isHoldingLastConfirmed = Boolean(this.reconciler.confirmedPosition);
          this.fsm.transition(nextBySilence, "inactivity_timeout", event.timestampMs);
        }
        break;
      }

      case "PositionObserved": {
        if (this.fsm.state === "PAUSED") break;
        if (this.fsm.state === "READY") {
          this.fsm.transition("LISTENING", "implicit_observation_start", event.timestampMs);
        }
        if (this.fsm.state === "LISTENING") {
          this.fsm.transition("ACQUIRING_POSITION", "first_observation", event.timestampMs);
        }

        const prevConfirmed = this.reconciler.confirmedPosition;
        const decision = this.reconciler.ingestObservation(event, this.fsm.state);
        this.isHoldingLastConfirmed = decision.isHoldingLastConfirmed;

        if (!decision.accepted) {
          break;
        }

        if (decision.recommendedState !== this.fsm.state) {
          this.fsm.transition(
            decision.recommendedState,
            decision.confirmReason ?? event.trackerState,
            event.timestampMs,
          );
        }

        if (decision.confirmedChanged && decision.confirmedPosition && decision.confirmReason) {
          this.recordAndBroadcast({
            type: "PositionConfirmed",
            sequence: ++this.derivedSeq,
            timestampMs: event.timestampMs,
            position: decision.confirmedPosition,
            reason: decision.confirmReason,
          });
        }

        if (decision.verseChanged && decision.confirmedPosition) {
          this.recordAndBroadcast({
            type: "VerseChanged",
            sequence: ++this.derivedSeq,
            timestampMs: event.timestampMs,
            previous: prevConfirmed,
            current: decision.confirmedPosition,
          });
        } else if (decision.wordAdvanced && decision.confirmedPosition) {
          this.recordAndBroadcast({
            type: "WordAdvanced",
            sequence: ++this.derivedSeq,
            timestampMs: event.timestampMs,
            position: decision.confirmedPosition,
          });
        }
        break;
      }

      case "TrackingLost": {
        if (this.fsm.state === "PAUSED" || this.fsm.state === "READY") break;
        this.isHoldingLastConfirmed = Boolean(this.reconciler.confirmedPosition);
        this.fsm.transition("RESYNCHRONIZING", event.reason, event.timestampMs);
        break;
      }

      case "SessionPaused": {
        this.fsm.transition("PAUSED", event.reason ?? "paused", event.timestampMs);
        break;
      }

      case "SessionResumed": {
        this.fsm.transition(
          this.reconciler.confirmedPosition ? "TRACKING" : "LISTENING",
          "resumed",
          event.timestampMs,
        );
        break;
      }

      case "RuntimeError": {
        this.errorMessage = event.message;
        this.fsm.transition("ERROR", event.message, event.timestampMs);
        break;
      }

      case "PositionConfirmed":
      case "VerseChanged":
      case "WordAdvanced":
        break;
    }

    this.notifyState();
  }

  private recordAndBroadcast(event: RuntimeEvent): void {
    if (this.eventHistory.length >= this.maxEventHistory) {
      this.eventHistory.shift();
    }
    this.eventHistory.push(event);
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }

  private notifyState(): void {
    const snapshot = this.getPresentationState();
    for (const listener of this.stateListeners) {
      listener(snapshot);
    }
  }
}
