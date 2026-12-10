import { computeSpatialPanelSize } from "@ruyah/design-system";
import type { SpatialComfortSettings } from "@ruyah/protocol";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

export type SpatialSplashFrameRenderer = (
  canvas: HTMLCanvasElement,
  elapsedSec: number,
  initDoneAtSec: number | null,
  reducedMotion: boolean,
) => boolean;

export interface SpatialLaunchSplashProps {
  readonly comfort: SpatialComfortSettings;
  readonly ready: boolean;
  readonly renderFrame: SpatialSplashFrameRenderer;
  readonly onDone: () => void;
}

const FADE_OUT_SEC = 0.22;

/**
 * Fully transparent 3D floating launch animation for WebXR Passthrough (`immersive-ar`)
 * and Immersive VR (`immersive-vr`). Draws only the crisp white pixel mark (alpha = 0
 * background) on a nearest-filtered CanvasTexture so no black rectangle appears in passthrough.
 */
export function SpatialLaunchSplash({
  comfort,
  ready,
  renderFrame,
  onDone,
}: SpatialLaunchSplashProps) {
  const readyRef = useRef(ready);
  const onDoneRef = useRef(onDone);
  const renderFrameRef = useRef(renderFrame);
  readyRef.current = ready;
  onDoneRef.current = onDone;
  renderFrameRef.current = renderFrame;

  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const elapsedRef = useRef(0);
  const initDoneAtRef = useRef<number | null>(null);
  const fadeStartRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 320;
    c.height = 180;
    return c;
  }, []);

  const texture = useMemo(() => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }, [canvas]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  // Allow skipping the 3D launch splash with a click, tap, or key press
  useEffect(() => {
    const skip = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onDoneRef.current();
    };
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  }, []);

  useFrame((_, delta) => {
    if (completedRef.current) return;
    elapsedRef.current += Math.min(delta, 0.1);
    const t = elapsedRef.current;

    if (initDoneAtRef.current === null && readyRef.current) {
      initDoneAtRef.current = t;
    }

    const done = renderFrameRef.current(
      canvas,
      t,
      initDoneAtRef.current,
      comfort.reducedMotion,
    );
    texture.needsUpdate = true;

    if (done) {
      if (comfort.reducedMotion) {
        completedRef.current = true;
        onDoneRef.current();
        return;
      }
      if (fadeStartRef.current === null) {
        fadeStartRef.current = t;
      }
      const fadeProgress = Math.min(1, (t - fadeStartRef.current) / FADE_OUT_SEC);
      if (matRef.current) {
        matRef.current.opacity = 1 - fadeProgress;
      }
      if (fadeProgress >= 1) {
        completedRef.current = true;
        onDoneRef.current();
      }
    }
  });

  const panelSize = computeSpatialPanelSize(comfort, 16 / 9);

  return (
    <mesh
      renderOrder={12}
      onClick={() => {
        if (!completedRef.current) {
          completedRef.current = true;
          onDoneRef.current();
        }
      }}
    >
      <planeGeometry args={[panelSize.widthM, panelSize.heightM]} />
      <meshBasicMaterial
        ref={matRef}
        map={texture}
        transparent
        opacity={1}
        depthWrite={false}
        toneMapped={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
