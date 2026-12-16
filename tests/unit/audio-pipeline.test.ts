import { describe, expect, it } from "vitest";
import {
  BoundedAudioFrameQueue,
  DEFAULT_NATIVE_CAPTURE_SAMPLES,
  SharedPcmRingBuffer,
  TARGET_SAMPLE_RATE,
  buildAudioWorkletProcessorSource,
  computeRmsDbfs,
  downmixToMono,
  resampleToTargetRate,
} from "../../packages/audio/src/index.js";

describe("Audio Pipeline — 16 kHz Resampling & Bounded Queues", () => {
  it("downmixes stereo to mono and resamples 48 kHz and 44.1 kHz to 16 kHz", () => {
    const left = new Float32Array(4800).fill(0.5);
    const right = new Float32Array(4800).fill(-0.1);
    const mono = downmixToMono([left, right]);
    expect(mono).toHaveLength(4800);
    expect(mono[0]).toBeCloseTo(0.2, 5);

    const resampled48 = resampleToTargetRate(mono, 48_000, TARGET_SAMPLE_RATE);
    expect(resampled48).toHaveLength(1600);
    expect(resampled48[100]).toBeCloseTo(0.2, 4);

    const tone44 = new Float32Array(4410);
    for (let i = 0; i < tone44.length; i++) {
      tone44[i] = Math.sin((2 * Math.PI * 440 * i) / 44_100);
    }
    const resampled44 = resampleToTargetRate(tone44, 44_100, TARGET_SAMPLE_RATE);
    expect(resampled44).toHaveLength(1600);
    expect(computeRmsDbfs(resampled44)).toBeGreaterThan(-6);
    expect(computeRmsDbfs(new Float32Array(1600))).toBe(-100);
  });

  it("enforces bounded capacity with drop-oldest backpressure", () => {
    const q = new BoundedAudioFrameQueue(3);
    for (let i = 0; i < 5; i++) {
      q.push({
        samples: new Float32Array([i]),
        sampleRate: 16_000,
        capturedAtMs: i * 100,
        rmsDbfs: -20,
      });
    }
    const stats = q.getStats();
    expect(stats.depth).toBe(3);
    expect(stats.droppedFrames).toBe(2);
    expect(stats.totalPushed).toBe(5);
    // Oldest frames (0 and 1) dropped; next shift returns frame 2
    expect(q.shift()?.samples[0]).toBe(2);
  });

  it("supports lock-free SharedArrayBuffer PCM ring buffer wraparound and drop accounting", () => {
    const ring = SharedPcmRingBuffer.create(8);
    expect(ring.write(new Float32Array([1, 2, 3, 4]))).toBe(4);
    expect(Array.from(ring.read(2))).toEqual([1, 2]);
    // Available space is now 5 (capacity 8 - 1 sentinel - 2 unread)
    const written = ring.write(new Float32Array([5, 6, 7, 8, 9, 10, 11]));
    expect(written).toBe(5);
    expect(ring.droppedSamples).toBe(2);
    expect(Array.from(ring.read(10))).toEqual([3, 4, 5, 6, 7, 8, 9]);
  });

  it("accumulates 128-frame AudioWorklet blocks losslessly without dropping samples", () => {
    const src = buildAudioWorkletProcessorSource(TARGET_SAMPLE_RATE, DEFAULT_NATIVE_CAPTURE_SAMPLES);
    const emitted: Array<{ samples: Float32Array; sampleRate: number; rmsDbfs: number }> = [];

    class MockWorkletProcessor {
      port = {
        onmessage: null as ((ev: { data: unknown }) => void) | null,
        postMessage: (msg: { samples: Float32Array; sampleRate: number; rmsDbfs: number }) => {
          emitted.push(msg);
        },
      };
    }

    let RegisteredCtor: (new () => { process(inputs: Float32Array[][]): boolean }) | null = null;
    const fn = new Function(
      "AudioWorkletProcessor",
      "sampleRate",
      "registerProcessor",
      src,
    );
    fn(MockWorkletProcessor, 44_100, (_name: string, ctor: typeof RegisteredCtor) => {
      RegisteredCtor = ctor;
    });

    expect(RegisteredCtor).not.toBeNull();
    const proc = new RegisteredCtor!();

    // Feed 16 blocks * 128 samples = 2,048 samples with a monotonic ramp
    let counter = 0;
    for (let b = 0; b < 16; b++) {
      const block = new Float32Array(128);
      for (let i = 0; i < 128; i++) {
        block[i] = Math.sin((2 * Math.PI * 220 * counter++) / 44_100);
      }
      proc.process([[block]]);
    }

    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.sampleRate).toBe(44_100);
    expect(emitted[0]!.samples).toHaveLength(2_048);
    // Verify sample-exact continuity across 128-sample block boundary (index 127 -> 128)
    expect(emitted[0]!.samples[128]).toBeCloseTo(Math.sin((2 * Math.PI * 220 * 128) / 44_100), 6);
  });

  it("applies noise-gated adaptive vocal gain for quiet Meta Quest headset microphones", () => {
    const src = buildAudioWorkletProcessorSource(TARGET_SAMPLE_RATE, DEFAULT_NATIVE_CAPTURE_SAMPLES);
    const emitted: Array<{ samples: Float32Array; sampleRate: number; rmsDbfs: number }> = [];

    class MockWorkletProcessor {
      port = {
        onmessage: null as ((ev: { data: unknown }) => void) | null,
        postMessage: (msg: { samples: Float32Array; sampleRate: number; rmsDbfs: number }) => {
          emitted.push(msg);
        },
      };
    }

    let RegisteredCtor: (new () => { process(inputs: Float32Array[][]): boolean }) | null = null;
    new Function("AudioWorkletProcessor", "sampleRate", "registerProcessor", src)(
      MockWorkletProcessor,
      48_000,
      (_name: string, ctor: typeof RegisteredCtor) => {
        RegisteredCtor = ctor;
      },
    );

    const proc = new RegisteredCtor!();
    // Simulate a quiet Meta Quest bottom-edge mic (~-37 dBFS sine wave) over 5 frames
    let counter = 0;
    for (let f = 0; f < 5; f++) {
      for (let b = 0; b < 16; b++) {
        const block = new Float32Array(128);
        for (let i = 0; i < 128; i++) {
          block[i] = 0.02 * Math.sin((2 * Math.PI * 300 * counter++) / 48_000);
        }
        proc.process([[block]]);
      }
    }

    expect(emitted).toHaveLength(5);
    const rawDbfs = 20 * Math.log10(0.02 / Math.SQRT2); // ~ -37 dBFS
    // Adaptive gain should lift quiet speech meaningfully above raw level without clipping
    expect(emitted[4]!.rmsDbfs).toBeGreaterThan(rawDbfs + 6);
    expect(emitted[4]!.rmsDbfs).toBeLessThan(-10);
  });
});
