import { RUYAH_MOTION } from "@ruyah/design-system";
import type { SpatialComfortSettings } from "@ruyah/protocol";
import { useFrame, useThree } from "@react-three/fiber";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { computeComfortPose, exceedsAnchoringDeadzone } from "./anchoring.js";

export interface SpatialAnchoringRigProps {
  readonly settings: SpatialComfortSettings;
  /** Incrementing this counter triggers an immediate smooth recenter in front of gaze */
  readonly recenterNonce: number;
  readonly children: ReactNode;
}

export function SpatialAnchoringRig({
  settings,
  recenterNonce,
  children,
}: SpatialAnchoringRigProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { camera } = useThree();

  const initializedRef = useRef(false);
  const targetPosRef = useRef(new THREE.Vector3(0, 1.35, -settings.distanceM));
  const targetQuatRef = useRef(new THREE.Quaternion());
  const headPosScratch = useRef(new THREE.Vector3());
  const headQuatScratch = useRef(new THREE.Quaternion());
  const lastRecenterNonce = useRef(recenterNonce);

  useEffect(() => {
    if (recenterNonce !== lastRecenterNonce.current) {
      lastRecenterNonce.current = recenterNonce;
      camera.getWorldPosition(headPosScratch.current);
      camera.getWorldQuaternion(headQuatScratch.current);
      const pose = computeComfortPose(headPosScratch.current, headQuatScratch.current, settings);
      targetPosRef.current.copy(pose.position);
      targetQuatRef.current.copy(pose.quaternion);
    }
  }, [recenterNonce, camera, settings]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;

    camera.getWorldPosition(headPosScratch.current);
    camera.getWorldQuaternion(headQuatScratch.current);

    if (!initializedRef.current) {
      const initial = computeComfortPose(headPosScratch.current, headQuatScratch.current, settings);
      targetPosRef.current.copy(initial.position);
      targetQuatRef.current.copy(initial.quaternion);
      group.position.copy(initial.position);
      group.quaternion.copy(initial.quaternion);
      initializedRef.current = true;
      return;
    }

    if (settings.anchoringMode === "soft-follow") {
      const outside = exceedsAnchoringDeadzone(
        headPosScratch.current,
        headQuatScratch.current,
        targetPosRef.current,
        settings.verticalOffsetDeg,
      );
      if (outside) {
        const pose = computeComfortPose(headPosScratch.current, headQuatScratch.current, settings);
        targetPosRef.current.copy(pose.position);
        targetQuatRef.current.copy(pose.quaternion);
      }
    }

    if (settings.reducedMotion) {
      group.position.copy(targetPosRef.current);
      group.quaternion.copy(targetQuatRef.current);
    } else {
      const alpha = 1 - Math.exp(-RUYAH_MOTION.anchoringDamping * Math.min(delta, 0.1));
      group.position.lerp(targetPosRef.current, alpha);
      group.quaternion.slerp(targetQuatRef.current, alpha);
    }
  });

  return <group ref={groupRef}>{children}</group>;
}
