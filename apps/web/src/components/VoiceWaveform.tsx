import { useEffect, useRef } from "react";
import { sampleLiveAudioEnergy } from "../audio/live-audio-level";

const BAR_WEIGHTS = [0.42, 0.68, 0.9, 1.0, 0.9, 0.68, 0.42] as const;
const BAR_PHASES = [0.0, 0.95, 1.85, 2.75, 3.65, 4.55, 5.45] as const;
const BAR_OPACITIES = [0.48, 0.7, 0.88, 1.0, 0.88, 0.7, 0.48] as const;

export interface VoiceWaveformProps {
  /** "inline" sits cleanly in the Surah header; "waiting" is the calm centered mic indicator */
  readonly variant: "inline" | "waiting";
  /** Emphasizes when listening closely / resynchronizing while holding a verified ayah */
  readonly emphasized?: boolean;
  readonly reducedMotion?: boolean;
  readonly paused?: boolean;
  readonly ariaLabel?: string;
}

/**
 * Live voice-reactive monochrome waveform driven directly by `requestAnimationFrame`
 * from the zero-overhead audio energy bus (GPU-composited `scaleY`, zero React re-renders).
 */
export function VoiceWaveform({
  variant,
  emphasized = false,
  reducedMotion = false,
  paused = false,
  ariaLabel = "Live microphone voice activity",
}: VoiceWaveformProps) {
  const barRefs = useRef<Array<HTMLSpanElement | null>>([]);

  useEffect(() => {
    let rafId = 0;

    const tick = (nowMs: number) => {
      const t = nowMs * 0.001;
      const energy = paused ? 0 : sampleLiveAudioEnergy();

      for (let i = 0; i < BAR_WEIGHTS.length; i++) {
        const el = barRefs.current[i];
        if (!el) continue;

        const weight = BAR_WEIGHTS[i]!;
        const phase = BAR_PHASES[i]!;
        const baseOpacity = BAR_OPACITIES[i]!;

        let scaleY: number;
        if (paused) {
          scaleY = 0.14;
        } else if (reducedMotion) {
          scaleY = 0.18 + energy * 0.82 * weight;
        } else {
          const idleFloor = emphasized ? 0.15 : 0.08;
          const idleWave = (0.5 + 0.5 * Math.sin(t * 2.4 + phase)) * idleFloor;
          const voiceRipple = 0.68 + 0.32 * Math.sin(t * 10.5 + phase * 1.45);
          const level = Math.min(1, idleWave + energy * voiceRipple);
          scaleY = Math.max(0.14, 0.16 + 0.84 * level * weight);
        }

        el.style.transform = `scaleY(${scaleY.toFixed(3)})`;
        const boost = paused ? 0.35 : emphasized ? 0.96 : 0.58 + energy * 0.42;
        el.style.opacity = Math.min(1, baseOpacity * boost).toFixed(3);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [emphasized, paused, reducedMotion]);

  return (
    <span
      className={`voice-waveform voice-waveform-${variant}${emphasized ? " voice-waveform-emphasized" : ""}`}
      role="img"
      aria-label={ariaLabel}
    >
      {BAR_WEIGHTS.map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            barRefs.current[i] = el;
          }}
          className="voice-waveform-bar"
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
