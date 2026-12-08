import { RUYAH_MOTION } from "@ruyah/design-system";
import type { SpatialComfortSettings } from "@ruyah/protocol";
import * as THREE from "three";

export interface AnchorTargetPose {
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
}

/**
 * Computes the ergonomic spatial pose in front of the user's head at
 * `distanceM` metres and `verticalOffsetDeg` below natural gaze, keeping the
 * central visual field unobstructed and facing the viewer upright.
 */
export function computeComfortPose(
  headPosition: THREE.Vector3,
  headQuaternion: THREE.Quaternion,
  settings: SpatialComfortSettings,
): AnchorTargetPose {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuaternion);
  const horizontalForward = new THREE.Vector3(forward.x, 0, forward.z);
  if (horizontalForward.lengthSq() < 1e-5) {
    horizontalForward.set(0, 0, -1);
  } else {
    horizontalForward.normalize();
  }

  const offsetRad = (settings.verticalOffsetDeg * Math.PI) / 180;
  const horizontalDist = settings.distanceM * Math.cos(offsetRad);
  const verticalDelta = settings.distanceM * Math.sin(offsetRad);

  const position = new THREE.Vector3(
    headPosition.x + horizontalForward.x * horizontalDist,
    headPosition.y + verticalDelta,
    headPosition.z + horizontalForward.z * horizontalDist,
  );

  // Orient panel cleanly toward viewer's eye position without roll
  const lookMatrix = new THREE.Matrix4().lookAt(headPosition, position, new THREE.Vector3(0, 1, 0));
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(lookMatrix);
  return { position, quaternion };
}

/**
 * Checks whether the viewer's head has turned past the soft-follow angular
 * deadzone relative to the currently anchored panel direction.
 */
export function exceedsAnchoringDeadzone(
  headPosition: THREE.Vector3,
  headQuaternion: THREE.Quaternion,
  panelPosition: THREE.Vector3,
  verticalOffsetDeg: number = -12,
  yawDeadzoneDeg: number = RUYAH_MOTION.deadzoneYawDeg,
  pitchDeadzoneDeg: number = RUYAH_MOTION.deadzonePitchDeg,
): boolean {
  const headForward = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuaternion).normalize();
  const toPanel = panelPosition.clone().sub(headPosition).normalize();

  const headYaw = Math.atan2(headForward.x, -headForward.z);
  const panelYaw = Math.atan2(toPanel.x, -toPanel.z);
  let yawDiff = Math.abs(headYaw - panelYaw);
  if (yawDiff > Math.PI) yawDiff = 2 * Math.PI - yawDiff;

  // Compare panel pitch against the ergonomically offset target pitch (headPitch + verticalOffset)
  const expectedPanelPitch =
    Math.asin(THREE.MathUtils.clamp(headForward.y, -1, 1)) + (verticalOffsetDeg * Math.PI) / 180;
  const panelPitch = Math.asin(THREE.MathUtils.clamp(toPanel.y, -1, 1));
  const pitchDiff = Math.abs(expectedPanelPitch - panelPitch);

  const yawRad = (yawDeadzoneDeg * Math.PI) / 180;
  const pitchRad = (pitchDeadzoneDeg * Math.PI) / 180;

  return yawDiff > yawRad || pitchDiff > pitchRad;
}
