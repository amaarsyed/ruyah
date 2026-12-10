import { TARGET_SAMPLE_RATE } from "./resampler.js";

/** 2048 native samples = 16 Web Audio 128-frame render quanta (~42.7 ms at 48 kHz) */
export const DEFAULT_NATIVE_CAPTURE_SAMPLES = 2_048 as const;

/**
 * Self-contained AudioWorkletProcessor script registered via Blob URL so it works
 * cleanly across Vite dev, production bundles, and Meta Quest Browser without
 * external asset path drift.
 *
 * Accumulates lossless mono Float32 PCM at the AudioContext's native `sampleRate`
 * (zero dropped samples across 128-frame blocks) so `@tilawa/core`'s 16-tap
 * windowed-sinc low-pass resampler receives phase-continuous audio.
 */
export function buildAudioWorkletProcessorSource(
  _targetSampleRate: number = TARGET_SAMPLE_RATE,
  frameSamples: number = DEFAULT_NATIVE_CAPTURE_SAMPLES,
): string {
  return `
class RuyahCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameSize = ${frameSamples};
    this.acc = new Float32Array(this.frameSize);
    this.accOffset = 0;
    this.paused = false;
    this.port.onmessage = (event) => {
      if (event.data && event.data.type === "pause") this.paused = true;
      if (event.data && event.data.type === "resume") this.paused = false;
    };
  }

  process(inputs) {
    if (this.paused) return true;
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const ch0 = input[0];
    if (!ch0 || ch0.length === 0) return true;

    const channels = input.length;
    for (let i = 0; i < ch0.length; i++) {
      let mono = ch0[i];
      if (channels > 1) {
        for (let c = 1; c < channels; c++) {
          mono += (input[c] && input[c][i]) || 0;
        }
        mono /= channels;
      }
      this.acc[this.accOffset++] = mono;

      if (this.accOffset >= this.frameSize) {
        let sumSq = 0;
        for (let k = 0; k < this.frameSize; k++) {
          const s = this.acc[k];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / this.frameSize);
        const rmsDbfs = rms <= 1e-5 ? -100 : Math.max(-100, 20 * Math.log10(rms));
        const copy = new Float32Array(this.acc);
        this.port.postMessage(
          { type: "frame", samples: copy, sampleRate, rmsDbfs },
          [copy.buffer]
        );
        this.accOffset = 0;
      }
    }
    return true;
  }
}

registerProcessor("ruyah-capture-processor", RuyahCaptureProcessor);
`;
}
