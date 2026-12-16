/**
 * Zero-overhead live voice energy bus for 60–120 Hz monochrome waveform animations
 * on both Desktop (`requestAnimationFrame`) and 3D WebXR (`useFrame`) without
 * triggering React re-renders or GPU canvas texture re-uploads on every audio frame.
 */

let targetEnergy = 0;
let smoothedEnergy = 0;
let lastFrameAtMs = 0;
let demoAudioActive = false;
let demoPulseUntilMs = 0;

/**
 * Push a live microphone RMS reading (in dBFS, -100..0).
 * Maps typical quiet-to-normal recitation (-58 dBFS to -18 dBFS) onto 0..1.
 */
export function pushLiveMicDbfs(rmsDbfs: number): void {
  const normalized = Math.max(0, Math.min(1, (rmsDbfs + 58) / 38));
  // Slight perceptual curve so gentle recitation visibly moves the waveform immediately
  targetEnergy = Math.pow(normalized, 0.72);
  lastFrameAtMs = performance.now();
}

/**
 * Notify the bus when audible QUL demo playback is running so the waveform
 * stays gently alive in sync with word transitions even without a microphone.
 */
export function setDemoAudioEnergyState(active: boolean): void {
  demoAudioActive = active;
  if (!active) {
    demoPulseUntilMs = 0;
  }
}

export function pulseDemoVoiceEnergy(durationMs = 680): void {
  demoPulseUntilMs = performance.now() + durationMs;
}

export function resetLiveAudioEnergy(): void {
  targetEnergy = 0;
  smoothedEnergy = 0;
  lastFrameAtMs = 0;
  demoAudioActive = false;
  demoPulseUntilMs = 0;
}

/**
 * Sample smoothly interpolated live voice energy in [0, 1].
 * Safe to call inside `requestAnimationFrame` or R3F `useFrame` at 90–120 Hz.
 */
export function sampleLiveAudioEnergy(): number {
  const now = performance.now();
  let goal = 0;

  if (now - lastFrameAtMs < 420) {
    goal = targetEnergy;
  } else if (demoAudioActive) {
    const t = now * 0.0045;
    const base = 0.24 + 0.14 * Math.sin(t) + 0.08 * Math.sin(t * 2.3 + 0.8);
    goal = now < demoPulseUntilMs ? Math.min(0.85, base + 0.34) : base;
  }

  // Fast attack (~0.32), smooth release (~0.14) for crisp vocal responsiveness
  const alpha = goal > smoothedEnergy ? 0.32 : 0.14;
  smoothedEnergy += (goal - smoothedEnergy) * alpha;
  if (smoothedEnergy < 0.002) smoothedEnergy = 0;
  return smoothedEnergy;
}
