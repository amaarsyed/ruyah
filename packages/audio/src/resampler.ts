export const TARGET_SAMPLE_RATE = 16_000 as const;
/** 100 ms frames at 16 kHz = 1,600 Float32 samples */
export const DEFAULT_FRAME_SAMPLES = 1_600 as const;

/**
 * Downmixes multi-channel planar Float32 audio to mono.
 */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  const first = channels[0]!;
  if (channels.length === 1) return first;
  const out = new Float32Array(first.length);
  const scale = 1 / channels.length;
  for (let i = 0; i < first.length; i++) {
    let sum = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      sum += channels[ch]?.[i] ?? 0;
    }
    out[i] = sum * scale;
  }
  return out;
}

/**
 * Resamples mono Float32 PCM to targetSampleRate (default 16 kHz) using linear
 * interpolation with box-filter pre-averaging when downsampling to prevent aliasing.
 */
export function resampleToTargetRate(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number = TARGET_SAMPLE_RATE,
): Float32Array {
  if (input.length === 0) return new Float32Array(0);
  if (inputSampleRate === targetSampleRate) {
    return new Float32Array(input);
  }
  const ratio = inputSampleRate / targetSampleRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);

  if (ratio > 1) {
    // Anti-aliasing box-average over the source window corresponding to each output sample
    for (let i = 0; i < outLength; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let acc = 0;
      for (let j = start; j < end; j++) {
        acc += input[j] ?? 0;
      }
      out[i] = acc / (end - start);
    }
  } else {
    // Linear interpolation when upsampling
    for (let i = 0; i < outLength; i++) {
      const srcPos = i * ratio;
      const idx = Math.floor(srcPos);
      const frac = srcPos - idx;
      const a = input[idx] ?? 0;
      const b = input[Math.min(idx + 1, input.length - 1)] ?? a;
      out[i] = a + (b - a) * frac;
    }
  }
  return out;
}

/**
 * Computes root-mean-square level in dBFS (clamped at -100 dBFS for silence).
 */
export function computeRmsDbfs(samples: Float32Array): number {
  if (samples.length === 0) return -100;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i] ?? 0;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / samples.length);
  if (rms <= 1e-5) return -100;
  return Math.max(-100, 20 * Math.log10(rms));
}
