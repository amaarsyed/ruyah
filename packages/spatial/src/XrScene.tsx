import type { PresentationState, SpatialComfortSettings } from "@ruyah/protocol";
import { Canvas, useFrame } from "@react-three/fiber";
import { XR, useXR, type XRStore } from "@react-three/xr";
import { QuranSpatialPanel } from "./QuranSpatialPanel.js";
import { SanctuaryEnvironment } from "./SanctuaryEnvironment.js";
import { SpatialAnchoringRig } from "./SpatialAnchoringRig.js";

export interface XrSceneProps {
  readonly xrStore: XRStore;
  readonly presentation: PresentationState;
  readonly comfort: SpatialComfortSettings;
  readonly recenterNonce: number;
  readonly enableSanctuary: boolean;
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

function InnerXrScene({
  presentation,
  comfort,
  recenterNonce,
  enableSanctuary,
  onFrameSample,
}: Omit<XrSceneProps, "xrStore">) {
  const mode = useXR((s) => s.mode);
  const isPassthroughAr = mode === "immersive-ar";

  return (
    <>
      <FrameTimingProbe onFrameSample={onFrameSample} />
      <SanctuaryEnvironment enabled={enableSanctuary && !isPassthroughAr} />
      <SpatialAnchoringRig settings={comfort} recenterNonce={recenterNonce}>
        <QuranSpatialPanel presentation={presentation} comfort={comfort} />
      </SpatialAnchoringRig>
    </>
  );
}

export function XrScene(props: XrSceneProps) {
  return (
    <Canvas
      camera={{ position: [0, 1.55, 0], fov: 62, near: 0.1, far: 40 }}
      gl={{ alpha: true, antialias: true, powerPreference: "high-performance" }}
      style={{ width: "100%", height: "100%", background: "transparent" }}
    >
      <XR store={props.xrStore}>
        <InnerXrScene
          presentation={props.presentation}
          comfort={props.comfort}
          recenterNonce={props.recenterNonce}
          enableSanctuary={props.enableSanctuary}
          onFrameSample={props.onFrameSample}
        />
      </XR>
    </Canvas>
  );
}
