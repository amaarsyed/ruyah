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
  readonly onFrame?: (frame: AudioChunkFrame, queueStats: ReturnType<BoundedAudioFrameQueue["getStats"]>) => void;
  readonly onStateChange?: (state: MicState, reason?: string) => void;
}

/**
 * Explicit browser microphone controller using AudioWorklet.
 * Privacy guarantee: never persists or records audio to disk, storage, or network.
 */
export class BrowserMicController {
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private muteGainNode: GainNode | null = null;
  private workletBlobUrl: string | null = null;
  private state: MicState = "idle";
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
    const audioConstraints: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };
    const streamPromise = navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: false,
    });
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
        const audioConstraints: MediaTrackConstraints = {
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          ...(this.options.deviceId ? { deviceId: { exact: this.options.deviceId } } : {}),
        };

        this.stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
        this.context = new AudioContext();
      }

      for (const track of this.stream.getAudioTracks()) {
        track.onended = () => {
          if (this.state === "active" || this.state === "paused") {
            this.setState("interrupted", "Microphone track ended unexpectedly");
          }
        };
      }

      if (this.context.state === "suspended") {
        await this.context.resume();
      }

      // On Safari / visionOS, transitioning between Spatial Window and Immersive Space
      // can temporarily suspend or interrupt the AudioContext — recover automatically when active.
      this.context.onstatechange = () => {
        const ctx = this.context;
        if (!ctx) return;
        const ctxState = ctx.state as string;
        if (this.state === "active" && ctxState === "suspended") {
          void ctx.resume().catch(() => {});
        } else if (this.state === "active" && ctxState === "interrupted") {
          this.setState("interrupted", "Audio session interrupted by system");
        }
      };

      const frameSamples = this.options.frameSamples ?? DEFAULT_NATIVE_CAPTURE_SAMPLES;
      const staticWorkletUrl =
        this.options.workletModuleUrl ??
        (frameSamples === DEFAULT_NATIVE_CAPTURE_SAMPLES &&
        typeof location !== "undefined" &&
        (location.protocol === "https:" || location.protocol === "http:")
          ? "/audio/ruyah-capture-worklet.js"
          : null);

      let loadedStatic = false;
      if (staticWorkletUrl) {
        try {
          await this.context.audioWorklet.addModule(staticWorkletUrl);
          loadedStatic = true;
        } catch {
          // Fallback to Blob URL below if static asset is unavailable in this host
        }
      }

      if (!loadedStatic) {
        const workletSource = buildAudioWorkletProcessorSource(TARGET_SAMPLE_RATE, frameSamples);
        this.workletBlobUrl = URL.createObjectURL(
          new Blob([workletSource], { type: "application/javascript" }),
        );
        await this.context.audioWorklet.addModule(this.workletBlobUrl);
      }

      this.sourceNode = this.context.createMediaStreamSource(this.stream);
      this.workletNode = new AudioWorkletNode(this.context, "ruyah-capture-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
      });

      // Browsers only pull an AudioWorkletNode whose graph reaches AudioContext.destination;
      // a 0-gain node keeps playback completely silent while driving real-time capture.
      this.muteGainNode = this.context.createGain();
      this.muteGainNode.gain.value = 0;

      this.workletNode.port.onmessage = (event: MessageEvent) => {
        const msg = event.data as
          | { type: "frame"; samples: Float32Array; sampleRate: number; rmsDbfs: number }
          | undefined;
        if (!msg || msg.type !== "frame") return;
        const frame: AudioChunkFrame = {
          samples: msg.samples,
          sampleRate: msg.sampleRate,
          capturedAtMs: performance.now(),
          rmsDbfs: msg.rmsDbfs,
        };
        this.queue.push(frame);
        const stats = this.queue.getStats();
        if (this.options.onFrame) {
          // Consume immediately when a live frame listener is attached so queue depth stays accurate
          this.queue.shift();
          this.options.onFrame(frame, this.queue.getStats());
        } else {
          void stats;
        }
      };

      this.sourceNode.connect(this.workletNode);
      this.workletNode.connect(this.muteGainNode);
      this.muteGainNode.connect(this.context.destination);
      this.setState("active");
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
  }

  async stop(): Promise<void> {
    this.muteGainNode?.disconnect();
    this.workletNode?.disconnect();
    this.sourceNode?.disconnect();
    this.muteGainNode = null;
    this.workletNode = null;
    this.sourceNode = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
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
    if (this.state !== "error") {
      this.setState("idle");
    }
  }
}
