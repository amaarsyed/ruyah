import { buildAudioWorkletProcessorSource } from "./capture-worklet.js";
import { DEFAULT_FRAME_SAMPLES, TARGET_SAMPLE_RATE } from "./resampler.js";
import type { AudioChunkFrame } from "./ring-buffer.js";
import { BoundedAudioFrameQueue } from "./ring-buffer.js";

export type MicState = "idle" | "requesting" | "active" | "paused" | "interrupted" | "error";

export interface BrowserMicOptions {
  readonly frameSamples?: number;
  readonly queueCapacity?: number;
  readonly deviceId?: string;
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
  private workletBlobUrl: string | null = null;
  private state: MicState = "idle";
  readonly queue: BoundedAudioFrameQueue;

  constructor(private readonly options: BrowserMicOptions = {}) {
    this.queue = new BoundedAudioFrameQueue(options.queueCapacity ?? 32);
  }

  get currentState(): MicState {
    return this.state;
  }

  private setState(next: MicState, reason?: string): void {
    this.state = next;
    this.options.onStateChange?.(next, reason);
  }

  async start(): Promise<void> {
    if (this.state === "active") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      this.setState("error", "Microphone API unavailable (requires HTTPS secure context)");
      throw new Error("Microphone API unavailable in this browser context");
    }

    this.setState("requesting");
    try {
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

      for (const track of this.stream.getAudioTracks()) {
        track.onended = () => {
          if (this.state === "active" || this.state === "paused") {
            this.setState("interrupted", "Microphone track ended unexpectedly");
          }
        };
      }

      this.context = new AudioContext();
      if (this.context.state === "suspended") {
        await this.context.resume();
      }

      const workletSource = buildAudioWorkletProcessorSource(
        TARGET_SAMPLE_RATE,
        this.options.frameSamples ?? DEFAULT_FRAME_SAMPLES,
      );
      this.workletBlobUrl = URL.createObjectURL(
        new Blob([workletSource], { type: "application/javascript" }),
      );
      await this.context.audioWorklet.addModule(this.workletBlobUrl);

      this.sourceNode = this.context.createMediaStreamSource(this.stream);
      this.workletNode = new AudioWorkletNode(this.context, "ruyah-capture-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
      });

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
        this.options.onFrame?.(frame, this.queue.getStats());
      };

      this.sourceNode.connect(this.workletNode);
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
    this.workletNode?.disconnect();
    this.sourceNode?.disconnect();
    this.workletNode = null;
    this.sourceNode = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.context) {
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
