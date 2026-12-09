import {
  RUYAH_MOTION,
  computeSpatialPanelSize,
  getCanvasDimensionsForMode,
  renderPresentationToCanvas,
} from "@ruyah/design-system";
import type { PresentationState, SpatialComfortSettings } from "@ruyah/protocol";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

export interface QuranSpatialPanelProps {
  readonly presentation: PresentationState;
  readonly comfort: SpatialComfortSettings;
}

export function QuranSpatialPanel({ presentation, comfort }: QuranSpatialPanelProps) {
  const { gl } = useThree();
  const [fontReady, setFontReady] = useState(false);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const transitionStartRef = useRef(0);
  const lastAyahKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) {
      setFontReady(true);
      return;
    }
    let cancelled = false;
    void Promise.all([
      document.fonts.load('400 72px "Amiri Quran"'),
      document.fonts.load('400 32px "Inter"'),
    ])
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFontReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dims = getCanvasDimensionsForMode(presentation.mode);
  const panelSize = computeSpatialPanelSize(comfort, dims.aspectRatio);

  const canvasAndTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = dims.width;
    canvas.height = dims.height;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    return { canvas, texture };
  }, [dims.width, dims.height, gl]);

  useEffect(() => {
    return () => {
      canvasAndTexture.texture.dispose();
    };
  }, [canvasAndTexture]);

  useEffect(() => {
    renderPresentationToCanvas(canvasAndTexture.canvas, presentation);
    canvasAndTexture.texture.needsUpdate = true;

    const ayahKey = presentation.currentAyah
      ? `${presentation.currentAyah.surahId}:${presentation.currentAyah.ayahId}`
      : null;
    if (ayahKey !== lastAyahKeyRef.current) {
      lastAyahKeyRef.current = ayahKey;
      transitionStartRef.current = performance.now();
    }
  }, [canvasAndTexture, presentation, fontReady]);

  useFrame(() => {
    const mat = materialRef.current;
    if (!mat) return;
    if (comfort.reducedMotion || transitionStartRef.current === 0) {
      mat.opacity = 1;
      return;
    }
    const elapsed = performance.now() - transitionStartRef.current;
    const t = Math.min(1, elapsed / RUYAH_MOTION.transitionMs);
    // Gentle 150-200ms ease-out reveal without jarring blink
    mat.opacity = 0.72 + 0.28 * (1 - Math.pow(1 - t, 3));
  });

  return (
    <mesh renderOrder={10}>
      <planeGeometry args={[panelSize.widthM, panelSize.heightM]} />
      <meshBasicMaterial
        ref={materialRef}
        map={canvasAndTexture.texture}
        transparent
        side={THREE.DoubleSide}
        toneMapped={false}
        depthWrite={false}
      />
    </mesh>
  );
}
