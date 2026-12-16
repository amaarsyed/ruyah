import {
  DEFAULT_NATIVE_CAPTURE_SAMPLES,
  buildAudioWorkletProcessorSource,
} from "./capture-worklet.js";
import { TARGET_SAMPLE_RATE } from "./resampler.js";
import type { AudioChunkFrame } from "./ring-buffer.js";
import { BoundedAudioFrameQueue } from "./ring-buffer.js";

export type MicState = "idle" | "requesting" | "active" | "paused" | "interrupted" | "error";

export interface PreparedBrowserMic {
  readonly context: AudioContext;
  readonly streamPromise: Promise<MediaStream>;
  release: () => void;
}

export interface BrowserMicOptions {
  readonly frameSamples?: number;
  readonly queueCapacity?: number;
  readonly deviceId?: string;
  /** Optional same-origin static AudioWorklet script URL (preferred on Safari/visionOS under COEP). */
  readonly workletModuleUrl?: string;
  readonly onFrame?: (
    frame: AudioChunkFrame,
    queueStats: ReturnType<BoundedAudioFrameQueue["getStats"]>,
  ) => void;
  readonly onStateChange?: (state: MicState, reason?: string) => void;
}

/**
 * Meta Quest / XR-adapted microphone constraints.
 *
 * Meta Quest's bottom-edge beamforming microphone array runs through Android's
 * AudioRecord HAL and frequently outputs -50 to -60 dBFS when `autoGainControl`
 * is forced off. Enabling `autoGainControl` + `noiseSuppression` while keeping
 * `echoCancellation: false` preserves continuous Qur'an recitation cadence while
 * bringing headset vocals cleanly into Tilawa's speech recognition band.
 */
function buildMicConstraints(deviceId?: string): MediaTrackConstraints {
  return {
    channelCount: { ideal: 1 },
    echoCancellation: false,
    noiseSuppression: true,
    autoGainControl: true,
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  };
}

async function requestMicStream(deviceId?: string): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: buildMicConstraints(deviceId),
      video: false,
    });
  } catch (err) {
    // Some Android / Quest / mobile browser HALs reject explicit track constraints;
    // fall back gracefully to default audio capture rather than failing silently.
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "SecurityError" || name === "NotFoundError") {
      throw err;
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }
}

/**
 * Explicit browser & Meta Quest microphone controller using AudioWorklet with
 * automatic ScriptProcessor fallback, adaptive vocal gain normalization, and
 * WebXR audio-HAL transition recovery.
 *
 * Privacy guarantee: never persists or records audio to disk, storage, or network.
 */
export class BrowserMicController {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private muteGainNode: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private visibilityHandler: (() => void) | null = null;
  private state: MicState = "idle";
  private lastFrameAtMs = 0;
  private startedAtMs = 0;
  private trackMutedSinceMs = 0;
  private usingScriptFallback = false;
  private reacquiring = false;
  private scriptAdaptiveGain = 1.0;
  readonly queue: BoundedAudioFrameQueue;

  constructor(private readonly options: BrowserMicOptions = {}) {
    this.queue = new BoundedAudioFrameQueue(options.queueCapacity ?? 32);
  }

  /**
   * Call synchronously inside a click/tap user gesture before async ONNX initialization
   * so browsers (Safari, Meta Quest Browser, Chrome) unlock the AudioContext and mic prompt.
   */
  static prepare(deviceId?: string): PreparedBrowserMic | null {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    const context = new AudioContext();
    void context.resume().catch(() => {});
    const streamPromise = requestMicStream(deviceId);
    streamPromise.catch(() => {});
    let released = false;
    return {
      context,
      streamPromise,
      release: () => {
        if (released) return;
        released = true;
        void streamPromise.then(
          (s) => s.getTracks().forEach((t) => t.stop()),
          () => {},
        );
        void context.close().catch(() => {});
      },
    };
  }

  get currentState(): MicState {
    return this.state;
  }

  private setState(next: MicState, reason?: string): void {
    this.state = next;
    this.options.onStateChange?.(next, reason);
  }

  private emitCapturedFrame(samples: Float32Array, sampleRate: number, rmsDbfs: number): void {
    const now = Date.now();
    this.lastFrameAtMs = now;
    const frame: AudioChunkFrame = {
      samples,
      sampleRate,
      capturedAtMs: now,
      rmsDbfs,
    };
    this.queue.push(frame);
    if (this.options.onFrame) {
      this.queue.shift();
      this.options.onFrame(frame, this.queue.getStats());
    }
  }

  private bindTrackListeners(stream: MediaStream): void {
    for (const track of stream.getAudioTracks()) {
      track.onmute = () => {
        this.trackMutedSinceMs = Date.now();
      };
      track.onunmute = () => {
        this.trackMutedSinceMs = 0;
        void this.ensureRunning();
      };
      track.onended = () => {
        if (this.state === "active" || this.state === "paused") {
          this.setState("interrupted", "Microphone track ended unexpectedly");
          void this.reacquireStream();
        }
      };
    }
  }

  private disconnectGraphNodes(): void {
    this.muteGainNode?.disconnect();
    this.workletNode?.disconnect();
    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
    }
    this.sourceNode?.disconnect();
    this.muteGainNode = null;
    this.workletNode = null;
    this.scriptNode = null;
    this.sourceNode = null;
  }

  private attachScriptProcessorFallback(context: AudioContext, stream: MediaStream): void {
    this.disconnectGraphNodes();
    const frameSamples = this.options.frameSamples ?? DEFAULT_NATIVE_CAPTURE_SAMPLES;
    const bufferSize = frameSamples <= 1024 ? 1024 : frameSamples <= 2048 ? 2048 : 4096;
    const createScript = (
      context as AudioContext & {
        createScriptProcessor?: (
          bufferSize?: number,
          numberOfInputChannels?: number,
          numberOfOutputChannels?: number,
        ) => ScriptProcessorNode;
      }
    ).createScriptProcessor;

    if (typeof createScript !== "function") return;

    this.sourceNode = context.createMediaStreamSource(stream);
    this.scriptNode = createScript.call(context, bufferSize, 1, 1);
    this.muteGainNode = context.createGain();
    this.muteGainNode.gain.value = 0;
    this.usingScriptFallback = true;

    this.scriptNode.onaudioprocess = (ev: AudioProcessingEvent) => {
      if (this.state !== "active") return;
      const input = ev.inputBuffer.getChannelData(0);
      if (!input || input.length === 0) return;

      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < input.length; i++) {
        const s = input[i]!;
        const a = s < 0 ? -s : s;
        if (a > peak) peak = a;
        sumSq += s * s;
      }
      const rawRms = Math.sqrt(sumSq / input.length);
      const targetRms = 0.095;
      let desiredGain = 1.0;
      if (rawRms > 0.0012) {
        desiredGain = Math.min(5.0, Math.max(1.0, targetRms / rawRms));
        if (peak * desiredGain > 0.92) {
          desiredGain = Math.max(1.0, 0.92 / peak);
        }
      }
      const alpha = desiredGain < this.scriptAdaptiveGain ? 0.5 : 0.22;
      this.scriptAdaptiveGain += (desiredGain - this.scriptAdaptiveGain) * alpha;

      const copy = new Float32Array(input.length);
      let outSumSq = 0;
      const g = this.scriptAdaptiveGain;
      for (let i = 0; i < input.length; i++) {
        let v = input[i]! * g;
        if (v > 0.96) v = 0.96 + 0.04 * Math.tanh((v - 0.96) * 10);
        else if (v < -0.96) v = -0.96 + 0.04 * Math.tanh((v + 0.96) * 10);
        copy[i] = v;
        outSumSq += v * v;
      }
      const outRms = Math.sqrt(outSumSq / input.length);
      const rmsDbfs = outRms <= 1e-5 ? -100 : Math.max(-100, 20 * Math.log10(outRms));
      this.emitCapturedFrame(copy, context.sampleRate, rmsDbfs);
    };

    this.sourceNode.connect(this.scriptNode);
    this.scriptNode.connect(this.muteGainNode);
    this.muteGainNode.connect(context.destination);
  }

  private async attachCaptureGraph(context: AudioContext, stream: MediaStream): Promise<void> {
    this.disconnectGraphNodes();
    this.usingScriptFallback = false;

    const frameSamples = this.options.frameSamples ?? DEFAULT_NATIVE_CAPTURE_SAMPLES;
    const staticWorkletUrl =
      this.options.workletModuleUrl ??
      (frameSamples === DEFAULT_NATIVE_CAPTURE_SAMPLES &&
      typeof location !== "undefined" &&
      (location.protocol === "https:" || location.protocol === "http:")
        ? "/audio/ruyah-capture-worklet.js"
        : null);

    let workletReady = false;
    if (context.audioWorklet && typeof AudioWorkletNode !== "undefined") {
      if (staticWorkletUrl) {
        try {
          await context.audioWorklet.addModule(staticWorkletUrl);
          workletReady = true;
        } catch {
          // Fallback to Blob URL below if static asset is unavailable in this host
        }
      }

      if (!workletReady) {
        try {
          const workletSource = buildAudioWorkletProcessorSource(TARGET_SAMPLE_RATE, frameSamples);
          if (this.workletBlobUrl) {
            URL.revokeObjectURL(this.workletBlobUrl);
          }
          this.workletBlobUrl = URL.createObjectURL(
            new Blob([workletSource], { type: "application/javascript" }),
          );
          await context.audioWorklet.addModule(this.workletBlobUrl);
          workletReady = true;
        } catch {
          workletReady = false;
        }
      }
    }

    if (!workletReady) {
      this.attachScriptProcessorFallback(context, stream);
      return;
    }

    this.sourceNode = context.createMediaStreamSource(stream);
    this.workletNode = new AudioWorkletNode(context, "ruyah-capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
    });

    // Browsers only pull an AudioWorkletNode whose graph reaches AudioContext.destination;
    // a 0-gain node keeps playback completely silent while driving real-time capture.
    this.muteGainNode = context.createGain();
    this.muteGainNode.gain.value = 0;

    this.workletNode.port.onmessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type: "frame"; samples: Float32Array; sampleRate: number; rmsDbfs: number }
        | undefined;
      if (!msg || msg.type !== "frame") return;
      this.emitCapturedFrame(msg.samples, msg.sampleRate, msg.rmsDbfs);
    };

    this.sourceNode.connect(this.workletNode);
    this.workletNode.connect(this.muteGainNode);
    this.muteGainNode.connect(context.destination);
  }

  private async reacquireStream(): Promise<void> {
    if (this.reacquiring || !this.context || (this.state !== "active" && this.state !== "interrupted")) {
      return;
    }
    this.reacquiring = true;
    try {
      const oldStream = this.stream;
      const freshStream = await requestMicStream(this.options.deviceId);
      if (!this.context) {
        freshStream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (oldStream) {
        oldStream.getTracks().forEach((t) => t.stop());
      }
      this.stream = freshStream;
      this.trackMutedSinceMs = 0;
      this.bindTrackListeners(freshStream);
      if (this.context.state !== "running") {
        await this.context.resume().catch(() => {});
      }
      if (this.usingScriptFallback) {
        this.attachScriptProcessorFallback(this.context, freshStream);
      } else {
        await this.attachCaptureGraph(this.context, freshStream);
      }
      this.lastFrameAtMs = Date.now();
      this.setState("active");
    } catch {
      // Keep interrupted state if re-acquisition fails; watchdog or user resume can retry
    } finally {
      this.reacquiring = false;
    }
  }

  /**
   * Call after entering or exiting WebXR (`immersive-ar` / `immersive-vr`) on Meta Quest
   * or Apple Vision Pro, where the OS audio HAL can briefly suspend `AudioContext` or
   * detach the MediaStreamTrack.
   */
  async ensureRunning(): Promise<void> {
    if (!this.context || !this.stream) return;
    if (this.state !== "active" && this.state !== "interrupted") return;
    const ctxState = this.context.state as string;
    if (ctxState !== "running") {
      await this.context.resume().catch(() => {});
    }
    const track = this.stream.getAudioTracks()[0];
    if (!track || track.readyState === "ended") {
      await this.reacquireStream();
    }
  }

  private startHealthWatchdog(): void {
    this.stopHealthWatchdog();
    this.watchdogTimer = setInterval(() => {
      if (this.state !== "active" || !this.context || !this.stream) return;
      const now = Date.now();
      const ctxState = this.context.state as string;
      if (ctxState !== "running") {
        void this.context.resume().catch(() => {});
      }

      const track = this.stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") {
        void this.reacquireStream();
        return;
      }

      if (track.muted && this.trackMutedSinceMs > 0 && now - this.trackMutedSinceMs > 2_500) {
        void this.reacquireStream();
        return;
      }

      // If AudioWorklet produced zero frames for >2.2s on Meta Quest Browser, fall back to
      // ScriptProcessorNode automatically so live recitation never stays deaf.
      const referenceMs = this.lastFrameAtMs > 0 ? this.lastFrameAtMs : this.startedAtMs;
      if (!this.usingScriptFallback && referenceMs > 0 && now - referenceMs > 2_200) {
        this.attachScriptProcessorFallback(this.context, this.stream);
        this.lastFrameAtMs = now;
      }
    }, 1_200);

    if (typeof document !== "undefined") {
      this.visibilityHandler = () => {
        if (document.visibilityState === "visible" && this.state === "active") {
          void this.ensureRunning();
        }
      };
      document.addEventListener("visibilitychange", this.visibilityHandler);
    }
  }

  private stopHealthWatchdog(): void {
    if (this.watchdogTimer !== null) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.visibilityHandler && typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.visibilityHandler);
      this.visibilityHandler = null;
    }
  }

  async start(prepared?: PreparedBrowserMic | null): Promise<void> {
    if (this.state === "active") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      prepared?.release();
      this.setState("error", "Microphone API unavailable (requires HTTPS or localhost)");
      throw new Error("Microphone API unavailable in this browser context");
    }

    this.setState("requesting");
    try {
      if (prepared) {
        this.context = prepared.context;
        this.stream = await prepared.streamPromise;
      } else {
        this.stream = await requestMicStream(this.options.deviceId);
        this.context = new AudioContext();
      }

      this.bindTrackListeners(this.stream);

      if (this.context.state !== "running") {
        await this.context.resume().catch(() => {});
      }

      // On Meta Quest Browser and Safari/visionOS, transitioning between 2D Browser and
      // Immersive AR/VR can suspend or interrupt AudioContext — recover automatically.
      this.context.onstatechange = () => {
        const ctx = this.context;
        if (!ctx) return;
        const ctxState = ctx.state as string;
        if (this.state === "active" && ctxState === "suspended") {
          void ctx.resume().catch(() => {});
        } else if (this.state === "active" && ctxState === "interrupted") {
          this.setState("interrupted", "Audio session interrupted by system");
          void ctx.resume().catch(() => {});
        }
      };

      await this.attachCaptureGraph(this.context, this.stream);
      this.startedAtMs = Date.now();
      this.lastFrameAtMs = 0;
      this.setState("active");
      this.startHealthWatchdog();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setState("error", message);
      await this.stop();
      throw err;
    }
  }

  pause(): void {
    if (this.state !== "active") return;
    this.workletNode?.port.postMessage({ type: "pause" });
    this.setState("paused");
  }

  resume(): void {
    if (this.state !== "paused") return;
    this.workletNode?.port.postMessage({ type: "resume" });
    this.setState("active");
    void this.ensureRunning();
  }

  async stop(): Promise<void> {
    this.stopHealthWatchdog();
    this.disconnectGraphNodes();

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        track.stop();
      }
      this.stream = null;
    }
    if (this.context) {
      this.context.onstatechange = null;
      await this.context.close().catch(() => {});
      this.context = null;
    }
    if (this.workletBlobUrl) {
      URL.revokeObjectURL(this.workletBlobUrl);
      this.workletBlobUrl = null;
    }
    this.queue.clear();
    this.lastFrameAtMs = 0;
    this.startedAtMs = 0;
    this.trackMutedSinceMs = 0;
    this.usingScriptFallback = false;
    if (this.state !== "error") {
      this.setState("idle");
    }
  }
}
