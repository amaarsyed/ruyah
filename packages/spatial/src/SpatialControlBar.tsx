import { RUYAH_TYPOGRAPHY } from "@ruyah/design-system";
import type { PresentationMode } from "@ruyah/protocol";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";

export interface SpatialSessionActions {
  readonly onRecenter: () => void;
  readonly onCycleMode: () => void;
  readonly onTogglePause: () => void;
  readonly onExit: () => void;
}

export interface SpatialControlBarProps {
  readonly panelHeightM: number;
  readonly mode: PresentationMode;
  readonly paused: boolean;
  readonly actions: SpatialSessionActions;
}

interface ButtonSpec {
  readonly id: string;
  readonly label: string;
  readonly onClick: () => void;
}

function renderButtonCanvas(
  canvas: HTMLCanvasElement,
  label: string,
  hovered: boolean,
): void {
  const width = 360;
  const height = 96;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = hovered ? "rgba(255, 255, 255, 0.96)" : "rgba(6, 6, 8, 0.78)";
  ctx.fillRect(2, 2, width - 4, height - 4);

  ctx.strokeStyle = hovered ? "#FFFFFF" : "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  ctx.font = `500 28px ${RUYAH_TYPOGRAPHY.latinFontFamily}`;
  ctx.fillStyle = hovered ? "#000000" : "#F5F5F2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, width / 2, height / 2);
}

function SpatialButton({
  label,
  positionX,
  widthM,
  heightM,
  onClick,
}: {
  readonly label: string;
  readonly positionX: number;
  readonly widthM: number;
  readonly heightM: number;
  readonly onClick: () => void;
}) {
  const [hovered, setHovered] = useState(false);

  const canvasAndTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 96;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    return { canvas, texture };
  }, []);

  useEffect(() => {
    renderButtonCanvas(canvasAndTexture.canvas, label, hovered);
    canvasAndTexture.texture.needsUpdate = true;
  }, [canvasAndTexture, label, hovered]);

  useEffect(() => {
    return () => {
      canvasAndTexture.texture.dispose();
    };
  }, [canvasAndTexture]);

  return (
    <mesh
      position={[positionX, 0, 0.005]}
      renderOrder={12}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
    >
      <planeGeometry args={[widthM, heightM]} />
      <meshBasicMaterial
        map={canvasAndTexture.texture}
        transparent
        opacity={hovered ? 0.98 : 0.34}
        toneMapped={false}
        depthWrite={false}
      />
    </mesh>
  );
}

/**
 * Whisper-minimal 3D monochrome control bar rendered strictly inside active WebXR sessions.
 * Responds natively to Apple Vision Pro `transient-pointer` (look + pinch) and
 * Meta Quest hand-pinch / controller ray selection via @react-three/xr.
 */
export function SpatialControlBar({
  panelHeightM,
  mode,
  paused,
  actions,
}: SpatialControlBarProps) {
  const modeLabel =
    mode === "ambient" ? "Ambient" : mode === "follow-along" ? "Follow" : "Meaning";

  const buttons: readonly ButtonSpec[] = [
    { id: "recenter", label: "Recenter", onClick: actions.onRecenter },
    { id: "mode", label: `Mode: ${modeLabel}`, onClick: actions.onCycleMode },
    { id: "pause", label: paused ? "Resume" : "Pause", onClick: actions.onTogglePause },
    { id: "exit", label: "Exit", onClick: actions.onExit },
  ];

  const btnWidth = 0.165;
  const btnHeight = 0.044;
  const gap = 0.014;
  const totalWidth = buttons.length * btnWidth + (buttons.length - 1) * gap;
  const startX = -totalWidth / 2 + btnWidth / 2;
  const yOffset = -(panelHeightM / 2 + 0.068);

  return (
    <group position={[0, yOffset, 0]}>
      {buttons.map((btn, idx) => (
        <SpatialButton
          key={btn.id}
          label={btn.label}
          positionX={startX + idx * (btnWidth + gap)}
          widthM={btnWidth}
          heightM={btnHeight}
          onClick={btn.onClick}
        />
      ))}
    </group>
  );
}
