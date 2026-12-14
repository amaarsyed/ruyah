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
  /** Optional canvas texture DPI multiplier (e.g. 1.35 on Apple Vision Pro micro-OLED) */
  readonly resolutionScale?: number;
}

export function QuranSpatialPanel({
  presentation,
  comfort,
  resolutionScale = 1,
}: QuranSpatialPanelProps) {
  const { gl } = useThree();
  const [fontReady, setFontReady] = useState(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null);
  const transitionStartRef = useRef(0);
  const lastAyahKeyRef = useRef<string | null>(null);
  const lastSurahIdRef = useRef<number | null>(null);
  const zoomStartRef = useRef(0);

  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) {
      setFontReady(true);
      return;
    }
    let cancelled = false;
    void document.fonts
      .load('400 72px "Amiri Quran"')
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFontReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const scale = Math.max(1, Math.min(1.5, resolutionScale));
  const dims = getCanvasDimensionsForMode(presentation.mode);
  const panelSize = computeSpatialPanelSize(comfort, dims.aspectRatio);
  const pixelWidth = Math.round(dims.width * scale);
  const pixelHeight = Math.round(dims.height * scale);

  const canvasAndTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = Math.min(16, gl.capabilities.getMaxAnisotropy());
    return { canvas, texture };
  }, [pixelWidth, pixelHeight, gl]);

  useEffect(() => {
    return () => {
      canvasAndTexture.texture.dispose();
    };
  }, [canvasAndTexture]);

  useEffect(() => {
    renderPresentationToCanvas(
      canvasAndTexture.canvas,
      presentation,
      comfort.surfaceStyle,
      scale,
      comfort.showTajweed,
      comfort.showWordUnderline,
    );
    canvasAndTexture.texture.needsUpdate = true;

    const ayahKey = presentation.currentAyah
      ? `${presentation.currentAyah.surahId}:${presentation.currentAyah.ayahId}`
      : null;
    if (ayahKey !== lastAyahKeyRef.current) {
      lastAyahKeyRef.current = ayahKey;
      transitionStartRef.current = performance.now();
    }

    const surahId = presentation.currentAyah?.surahId ?? null;
    if (surahId !== null && surahId !== lastSurahIdRef.current) {
      lastSurahIdRef.current = surahId;
      zoomStartRef.current = performance.now();
    } else if (surahId === null) {
      lastSurahIdRef.current = null;
    }
  }, [
    canvasAndTexture,
    presentation,
    comfort.surfaceStyle,
    comfort.showTajweed,
    comfort.showWordUnderline,
    scale,
    fontReady,
  ]);

  useFrame(() => {
    const mat = materialRef.current;
    const mesh = meshRef.current;
    if (!mat) return;
    if (comfort.reducedMotion) {
      mat.opacity = 1;
      if (mesh) {
        mesh.scale.setScalar(1);
        mesh.position.z = 0;
      }
      return;
    }

    const now = performance.now();
    if (transitionStartRef.current === 0) {
      mat.opacity = 1;
    } else {
      const elapsed = now - transitionStartRef.current;
      const t = Math.min(1, elapsed / RUYAH_MOTION.transitionMs);
      mat.opacity = 0.78 + 0.22 * (1 - Math.pow(1 - t, 3));
    }

    // Prominent zoom-in settle when a Surah locks (0.92 -> 1.00 + slight forward pop toward viewer)
    if (mesh) {
      if (zoomStartRef.current === 0) {
        mesh.scale.setScalar(1);
        mesh.position.z = 0;
      } else {
        const zt = Math.min(1, (now - zoomStartRef.current) / 240);
        const eased = 1 - Math.pow(1 - zt, 3);
        mesh.scale.setScalar(0.92 + 0.08 * eased);
        mesh.position.z = -0.06 * (1 - eased);
      }
    }
  });

  return (
    <mesh ref={meshRef} renderOrder={10}>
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
