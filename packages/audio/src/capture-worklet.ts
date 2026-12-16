import { TARGET_SAMPLE_RATE } from "./resampler.js";

/** 2048 native samples = 16 Web Audio 128-frame render quanta (~42.7 ms at 48 kHz) */
export const DEFAULT_NATIVE_CAPTURE_SAMPLES = 2_048 as const;

/**
 * Self-contained AudioWorkletProcessor script emitted to `/audio/ruyah-capture-worklet.js`
 * at build time (with Blob URL fallback) so it works across Vite dev, production builds,
 * Safari/visionOS COEP, and Meta Quest Browser.
 *
 * Key Meta Quest adaptations:
 * - Accumulates lossless mono Float32 PCM at the AudioContext's native `sampleRate`
 *   (zero dropped samples across 128-frame blocks) so `@tilawa/core`'s 16-tap
 *   windowed-sinc low-pass resampler receives phase-continuous audio.
 * - Includes a gentle, noise-gated adaptive vocal gain normalizer (max +14 dB boost,
 *   soft peak limiter at 0.95) so Meta Quest's near-field bottom-edge mic array reliably
 *   reaches Tilawa's speech recognition band even if Quest OS ignores `autoGainControl`
 *   inside immersive WebXR sessions.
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
    this.adaptiveGain = 1.0;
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
        let peak = 0;
        for (let k = 0; k < this.frameSize; k++) {
          const s = this.acc[k];
          const a = s < 0 ? -s : s;
          if (a > peak) peak = a;
          sumSq += s * s;
        }
        const rawRms = Math.sqrt(sumSq / this.frameSize);

        // Noise-gated soft AGC for quiet headset mics (Meta Quest / Android Audio HAL):
        // Only boost frames above the ambient noise floor (~-58 dBFS) toward target vocal RMS (~-20 dBFS).
        const targetRms = 0.095;
        let desiredGain = 1.0;
        if (rawRms > 0.0012) {
          desiredGain = Math.min(5.0, Math.max(1.0, targetRms / rawRms));
          if (peak * desiredGain > 0.92) {
            desiredGain = Math.max(1.0, 0.92 / peak);
          }
        }
        // Fast attack when voice gets loud (prevents clipping), smooth release when boosting quiet speech
        const alpha = desiredGain < this.adaptiveGain ? 0.5 : 0.22;
        this.adaptiveGain += (desiredGain - this.adaptiveGain) * alpha;

        const copy = new Float32Array(this.frameSize);
        let outSumSq = 0;
        const g = this.adaptiveGain;
        for (let k = 0; k < this.frameSize; k++) {
          let v = this.acc[k] * g;
          if (v > 0.96) v = 0.96 + 0.04 * Math.tanh((v - 0.96) * 10);
          else if (v < -0.96) v = -0.96 + 0.04 * Math.tanh((v + 0.96) * 10);
          copy[k] = v;
          outSumSq += v * v;
        }
        const outRms = Math.sqrt(outSumSq / this.frameSize);
        const rmsDbfs = outRms <= 1e-5 ? -100 : Math.max(-100, 20 * Math.log10(outRms));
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
