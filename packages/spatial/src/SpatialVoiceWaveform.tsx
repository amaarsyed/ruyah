import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";

const BAR_COUNT = 7;
const BAR_WEIGHTS = [0.42, 0.68, 0.9, 1.0, 0.9, 0.68, 0.42] as const;
const BAR_PHASES = [0.0, 0.95, 1.85, 2.75, 3.65, 4.55, 5.45] as const;
const BAR_OPACITIES = [0.48, 0.7, 0.88, 1.0, 0.88, 0.7, 0.48] as const;

export interface SpatialVoiceWaveformProps {
  /** Returns normalized voice energy in [0, 1]; sampled every frame in `useFrame`. */
  readonly getAudioLevel: () => number;
  /** World-space position inside the anchored spatial rig */
  readonly position: readonly [number, number, number];
  /** "waiting" renders a centered presence equalizer; "inline" renders a compact header wave */
  readonly variant: "waiting" | "inline";
  /** Emphasizes active listening / resynchronizing state */
  readonly emphasized?: boolean;
  readonly reducedMotion?: boolean;
  readonly paused?: boolean;
}

/**
 * Native 3D monochrome voice-reactive waveform for Meta Quest Passthrough, VR,
 * and Apple Vision Pro. Updates directly in `useFrame` with zero React re-renders
 * and zero 2D canvas redraws.
 */
export function SpatialVoiceWaveform({
  getAudioLevel,
  position,
  variant,
  emphasized = false,
  reducedMotion = false,
  paused = false,
}: SpatialVoiceWaveformProps) {
  const barRefs = useRef<Array<THREE.Mesh | null>>([]);
  const matRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const geom = useMemo(() => new THREE.PlaneGeometry(1, 1), []);

  const barWidth = variant === "waiting" ? 0.0085 : 0.0052;
  const barGap = variant === "waiting" ? 0.0155 : 0.0098;
  const minHeight = variant === "waiting" ? 0.011 : 0.0065;
  const maxHeight = variant === "waiting" ? 0.068 : 0.032;
  const totalSpan = (BAR_COUNT - 1) * barGap;

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const rawEnergy = paused ? 0 : Math.max(0, Math.min(1, getAudioLevel()));

    for (let i = 0; i < BAR_COUNT; i++) {
      const mesh = barRefs.current[i];
      const mat = matRefs.current[i];
      if (!mesh || !mat) continue;

      const weight = BAR_WEIGHTS[i]!;
      const phase = BAR_PHASES[i]!;
      const baseOpacity = BAR_OPACITIES[i]!;

      let height: number;
      if (paused) {
        height = minHeight * 0.75;
      } else if (reducedMotion) {
        height = minHeight + (maxHeight - minHeight) * rawEnergy * weight;
      } else {
        // Gentle idle shimmer so user knows mic is live + immediate voice-driven harmonic burst
        const idleFloor = emphasized ? 0.14 : 0.07;
        const idleWave = (0.5 + 0.5 * Math.sin(t * 2.4 + phase)) * idleFloor;
        const voiceRipple = 0.68 + 0.32 * Math.sin(t * 10.5 + phase * 1.45);
        const level = Math.min(1, idleWave + rawEnergy * voiceRipple);
        height = minHeight + (maxHeight - minHeight) * level * weight;
      }

      mesh.scale.set(barWidth, height, 1);
      const boost = paused ? 0.35 : emphasized ? 0.96 : 0.55 + rawEnergy * 0.45;
      mat.opacity = Math.min(1, baseOpacity * boost);
    }
  });

  return (
    <group position={[position[0], position[1], position[2]]}>
      {BAR_WEIGHTS.map((_, i) => {
        const x = -totalSpan / 2 + i * barGap;
        return (
          <mesh
            key={i}
            ref={(el) => {
              barRefs.current[i] = el;
            }}
            geometry={geom}
            position={[x, 0, 0]}
            scale={[barWidth, minHeight, 1]}
            renderOrder={12}
          >
            <meshBasicMaterial
              ref={(el) => {
                matRefs.current[i] = el;
              }}
              color="#ffffff"
              transparent
              opacity={BAR_OPACITIES[i]}
              side={THREE.DoubleSide}
              toneMapped={false}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}
