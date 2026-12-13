import { RUYAH_MOTION } from "@ruyah/design-system";
import { DEFAULT_COMFORT_SETTINGS, type SpatialComfortSettings } from "@ruyah/protocol";
import * as THREE from "three";

export interface AnchorTargetPose {
  readonly position: THREE.Vector3;
  readonly quaternion: THREE.Quaternion;
}

const MIN_GAZE_PITCH_RAD = (-35 * Math.PI) / 180;
const MAX_GAZE_PITCH_RAD = (20 * Math.PI) / 180;

/**
 * Computes a prominent, arm's-length spatial pose at `distanceM` metres in front
 * of the viewer's head:
 * - Follows vertical head pitch (clamped to [-35 deg, +20 deg]) plus `verticalOffsetDeg`
 *   so looking down brings the Surah panel close in front of your eyes instead of leaving
 *   it far away on the horizon.
 * - Orients the panel strictly upright (yaw-only, zero backward lectern tilt) so it hangs
 *   cleanly like a floating architectural window.
 */
export function computeComfortPose(
  headPosition: THREE.Vector3,
  headQuaternion: THREE.Quaternion,
  settings: SpatialComfortSettings,
): AnchorTargetPose {
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuaternion).normalize();
  const horizontalForward = new THREE.Vector3(forward.x, 0, forward.z);
  if (horizontalForward.lengthSq() < 1e-5) {
    horizontalForward.set(0, 0, -1);
  } else {
    horizontalForward.normalize();
  }

  const headPitchRad = Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1));
  const clampedGazePitch = THREE.MathUtils.clamp(
    headPitchRad + (settings.verticalOffsetDeg * Math.PI) / 180,
    MIN_GAZE_PITCH_RAD,
    MAX_GAZE_PITCH_RAD,
  );

  const horizontalDist = settings.distanceM * Math.cos(clampedGazePitch);
  const verticalDelta = settings.distanceM * Math.sin(clampedGazePitch);

  const position = new THREE.Vector3(
    headPosition.x + horizontalForward.x * horizontalDist,
    headPosition.y + verticalDelta,
    headPosition.z + horizontalForward.z * horizontalDist,
  );

  // Strictly upright yaw-only orientation facing viewer (zero backward lectern tilt)
  const levelEyeTarget = new THREE.Vector3(headPosition.x, position.y, headPosition.z);
  const lookMatrix = new THREE.Matrix4().lookAt(levelEyeTarget, position, new THREE.Vector3(0, 1, 0));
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
  verticalOffsetDeg: number = DEFAULT_COMFORT_SETTINGS.verticalOffsetDeg,
  yawDeadzoneDeg: number = RUYAH_MOTION.deadzoneYawDeg,
  pitchDeadzoneDeg: number = RUYAH_MOTION.deadzonePitchDeg,
): boolean {
  const headForward = new THREE.Vector3(0, 0, -1).applyQuaternion(headQuaternion).normalize();
  const toPanel = panelPosition.clone().sub(headPosition).normalize();

  const headYaw = Math.atan2(headForward.x, -headForward.z);
  const panelYaw = Math.atan2(toPanel.x, -toPanel.z);
  let yawDiff = Math.abs(headYaw - panelYaw);
  if (yawDiff > Math.PI) yawDiff = 2 * Math.PI - yawDiff;

  const expectedPanelPitch = THREE.MathUtils.clamp(
    Math.asin(THREE.MathUtils.clamp(headForward.y, -1, 1)) + (verticalOffsetDeg * Math.PI) / 180,
    MIN_GAZE_PITCH_RAD,
    MAX_GAZE_PITCH_RAD,
  );
  const panelPitch = Math.asin(THREE.MathUtils.clamp(toPanel.y, -1, 1));
  const pitchDiff = Math.abs(expectedPanelPitch - panelPitch);

  const yawRad = (yawDeadzoneDeg * Math.PI) / 180;
  const pitchRad = (pitchDeadzoneDeg * Math.PI) / 180;

  return yawDiff > yawRad || pitchDiff > pitchRad;
}
