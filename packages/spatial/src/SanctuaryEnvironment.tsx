import { useMemo } from "react";

export interface SanctuaryEnvironmentProps {
  readonly enabled: boolean;
}

/**
 * Calm, minimal procedural twilight mosque sanctuary for immersive-vr sessions
 * when camera passthrough is unavailable. Automatically disabled in immersive-ar
 * passthrough mode and completely optional (app works cleanly without it).
 */
export function SanctuaryEnvironment({ enabled }: SanctuaryEnvironmentProps) {
  const pillars = useMemo(() => {
    const items: Array<{ x: number; z: number; rotY: number }> = [];
    const radius = 7.5;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.PI / 8;
      items.push({
        x: Math.sin(angle) * radius,
        z: -Math.cos(angle) * radius,
        rotY: -angle,
      });
    }
    return items;
  }, []);

  if (!enabled) return null;

  return (
    <group>
      {/* Calm twilight ambient & soft warm lantern uplight */}
      <ambientLight intensity={0.28} color="#9BA8B4" />
      <pointLight position={[0, 4.2, -3.5]} intensity={12} distance={16} color="#E6C999" />

      {/* Quiet dark stone floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[12, 48]} />
        <meshStandardMaterial color="#101318" roughness={0.92} metalness={0.05} />
      </mesh>

      {/* Subtle geometric mihrab ring on floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]}>
        <ringGeometry args={[2.4, 2.46, 64]} />
        <meshBasicMaterial color="#7B9E89" transparent opacity={0.18} />
      </mesh>

      {/* Minimal octagonal colonnade silhouette */}
      {pillars.map((p, idx) => (
        <group key={idx} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
          <mesh position={[0, 2.6, 0]}>
            <cylinderGeometry args={[0.18, 0.22, 5.2, 16]} />
            <meshStandardMaterial color="#181C22" roughness={0.85} />
          </mesh>
          <mesh position={[0, 5.2, 0]}>
            <boxGeometry args={[0.6, 0.25, 0.6]} />
            <meshStandardMaterial color="#20262E" roughness={0.8} />
          </mesh>
        </group>
      ))}

      {/* Subtle twilight dome */}
      <mesh position={[0, 0, 0]}>
        <sphereGeometry args={[18, 32, 16]} />
        <meshBasicMaterial color="#0A0D12" side={1} />
      </mesh>
    </group>
  );
}
