import { DEFAULT_FRAME_SAMPLES, TARGET_SAMPLE_RATE } from "./resampler.js";

/**
 * Self-contained AudioWorkletProcessor script registered via Blob URL so it works
 * cleanly across Vite dev, production bundles, and Meta Quest Browser without
 * external asset path drift. Resamples device PCM to 16 kHz mono Float32 frames
 * and posts fixed-size chunks with RMS dBFS telemetry.
 */
export function buildAudioWorkletProcessorSource(
  targetSampleRate: number = TARGET_SAMPLE_RATE,
  frameSamples: number = DEFAULT_FRAME_SAMPLES,
): string {
  return `
class RuyahCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = ${targetSampleRate};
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

    const ratio = sampleRate / this.targetRate;
    const outLen = Math.max(1, Math.floor(ch0.length / ratio));

    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(ch0.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j++) {
        let mono = ch0[j];
        if (input.length > 1) {
          for (let c = 1; c < input.length; c++) mono += input[c][j] || 0;
          mono /= input.length;
        }
        sum += mono;
      }
      this.acc[this.accOffset++] = sum / (end - start);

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
          { type: "frame", samples: copy, sampleRate: this.targetRate, rmsDbfs },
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
