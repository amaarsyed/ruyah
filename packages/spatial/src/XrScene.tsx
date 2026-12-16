import { computeSpatialPanelSize, getCanvasDimensionsForMode } from "@ruyah/design-system";
import type { PresentationState, SpatialComfortSettings } from "@ruyah/protocol";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { XR, useXR, type XRStore } from "@react-three/xr";
import { useEffect } from "react";
import { QuranSpatialPanel } from "./QuranSpatialPanel.js";
import { SanctuaryEnvironment } from "./SanctuaryEnvironment.js";
import { SpatialAnchoringRig } from "./SpatialAnchoringRig.js";
import { SpatialControlBar, type SpatialSessionActions } from "./SpatialControlBar.js";
import { SpatialVoiceWaveform } from "./SpatialVoiceWaveform.js";
import {
  SpatialLaunchSplash,
  type SpatialSplashFrameRenderer,
} from "./SpatialLaunchSplash.js";

export interface XrLaunchSplashConfig {
  readonly active: boolean;
  readonly ready: boolean;
  readonly renderFrame: SpatialSplashFrameRenderer;
  readonly onDone: () => void;
}

export interface XrSceneProps {
  readonly xrStore: XRStore;
  readonly presentation: PresentationState;
  readonly comfort: SpatialComfortSettings;
  readonly recenterNonce: number;
  readonly enableSanctuary: boolean;
  readonly resolutionScale?: number;
  readonly sessionActions?: SpatialSessionActions;
  readonly launchSplash?: XrLaunchSplashConfig;
  readonly getAudioLevel?: () => number;
  readonly onFrameSample?: (deltaMs: number) => void;
}

function FrameTimingProbe({ onFrameSample }: { readonly onFrameSample?: (deltaMs: number) => void }) {
  useFrame((_, delta) => {
    if (onFrameSample) {
      onFrameSample(delta * 1000);
    }
  });
  return null;
}

/**
 * Guarantees WebGL clears to alpha = 0 (fully transparent) so Meta Quest
 * `immersive-ar` passthrough never shows an opaque black backdrop behind floating UI.
 */
function PassthroughClearController() {
  const { gl, scene } = useThree();
  const mode = useXR((s) => s.mode);

  useEffect(() => {
    gl.setClearColor(0x000000, 0);
    scene.background = null;
  }, [gl, scene, mode]);

  return null;
}

/**
 * R3F defaults to camera.lookAt(0, 0, 0), which pitches a standing eye-level
 * camera at [0, 1.55, 0] straight down at the floor. Reset to natural level
 * forward gaze (-Z) when not driven by an active WebXR headset pose.
 */
function LevelGazeInitializer() {
  const { camera } = useThree();
  const mode = useXR((s) => s.mode);

  useEffect(() => {
    if (mode == null) {
      camera.position.set(0, 1.55, 0);
      camera.rotation.set(0, 0, 0);
      camera.updateMatrixWorld();
    }
  }, [camera, mode]);

  return null;
}

function InnerXrScene({
  presentation,
  comfort,
  recenterNonce,
  enableSanctuary,
  resolutionScale = 1,
  sessionActions,
  launchSplash,
  getAudioLevel,
  onFrameSample,
}: Omit<XrSceneProps, "xrStore">) {
  const mode = useXR((s) => s.mode);
  const isPassthroughAr = mode === "immersive-ar";
  const inImmersiveXr = mode !== null;
  const splashActive = Boolean(launchSplash?.active);
  const dims = getCanvasDimensionsForMode(presentation.mode);
  const panelSize = computeSpatialPanelSize(comfort, dims.aspectRatio);
  const isHolding =
    presentation.isHoldingLastConfirmed ||
    presentation.runtimeState === "RESYNCHRONIZING" ||
    presentation.runtimeState === "UNCERTAIN";
  const isWaiting = !presentation.currentAyah && presentation.runtimeState !== "ERROR";
  const waveformPos: readonly [number, number, number] = isWaiting
    ? [0, 0.045, 0.004]
    : [0, panelSize.heightM / 2 + 0.018, 0.004];

  return (
    <>
      <PassthroughClearController />
      <LevelGazeInitializer />
      <FrameTimingProbe onFrameSample={onFrameSample} />
      <SanctuaryEnvironment enabled={enableSanctuary && !isPassthroughAr} />
      <SpatialAnchoringRig settings={comfort} recenterNonce={recenterNonce}>
        {splashActive && launchSplash ? (
          <SpatialLaunchSplash
            comfort={comfort}
            ready={launchSplash.ready}
            renderFrame={launchSplash.renderFrame}
            onDone={launchSplash.onDone}
          />
        ) : (
          <>
            <QuranSpatialPanel
              presentation={presentation}
              comfort={comfort}
              resolutionScale={resolutionScale}
            />
            {getAudioLevel && (isWaiting || presentation.currentAyah !== null) && (
              <SpatialVoiceWaveform
                getAudioLevel={getAudioLevel}
                position={waveformPos}
                variant={isWaiting ? "waiting" : "inline"}
                emphasized={isHolding || isWaiting}
                reducedMotion={comfort.reducedMotion}
                paused={presentation.runtimeState === "PAUSED"}
              />
            )}
            {inImmersiveXr && sessionActions && (
              <SpatialControlBar
                panelHeightM={panelSize.heightM}
                mode={presentation.mode}
                paused={presentation.runtimeState === "PAUSED"}
                actions={sessionActions}
              />
            )}
          </>
        )}
      </SpatialAnchoringRig>
    </>
  );
}

export function XrScene(props: XrSceneProps) {
  return (
    <Canvas
      camera={{ position: [0, 1.55, 0], fov: 62, near: 0.1, far: 40 }}
      gl={{
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
    >
      <XR store={props.xrStore}>
        <InnerXrScene
          presentation={props.presentation}
          comfort={props.comfort}
          recenterNonce={props.recenterNonce}
          enableSanctuary={props.enableSanctuary}
          resolutionScale={props.resolutionScale}
          sessionActions={props.sessionActions}
          launchSplash={props.launchSplash}
          getAudioLevel={props.getAudioLevel}
          onFrameSample={props.onFrameSample}
        />
      </XR>
    </Canvas>
  );
}
