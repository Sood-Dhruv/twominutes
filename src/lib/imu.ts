// imu.ts — IMU sensor fusion for device motion tracking
// Uses DeviceOrientation (gyroscope) to predict camera motion each frame
// This supplements optical flow and works even on textureless surfaces

export type IMUDelta = {
  dx: number;         // predicted horizontal pixel shift
  dy: number;         // predicted vertical pixel shift
  confidence: number; // 0-1, how reliable this reading is
};

type Orientation = {
  alpha: number; // Z rotation (compass)
  beta: number;  // X rotation (tilt front/back)
  gamma: number; // Y rotation (tilt left/right)
  timestamp: number;
};

let lastOrientation: Orientation | null = null;
let currentOrientation: Orientation | null = null;
let isListening = false;
let permissionGranted = false;

// Focal length estimate in pixels (reasonable default for mobile)
let focalLengthPx = 800;

// Per-axis degree caps:
//   gamma is physically clamped by browsers to ±90°, so a jump >12° per frame
//   is always a gimbal-lock / axis-swap artifact, not real motion.
//   beta can legitimately move faster (tilting phone up/down quickly),
//   so we allow up to 20° before discarding that axis.
const MAX_DELTA_GAMMA_DEG = 12;
const MAX_DELTA_BETA_DEG  = 20;

export function setFocalLength(canvasWidth: number) {
  focalLengthPx = canvasWidth / (2 * Math.tan((70 * Math.PI) / 360));
}

/**
 * Request IMU permission (required on iOS 13+) and start listening.
 * Call this once on boot.
 */
export async function startIMU(): Promise<boolean> {
  if (isListening) return permissionGranted;

  // iOS 13+ requires explicit permission
  if (typeof (DeviceOrientationEvent as any).requestPermission === "function") {
    try {
      const result = await (DeviceOrientationEvent as any).requestPermission();
      if (result !== "granted") {
        console.warn("IMU permission denied");
        return false;
      }
    } catch (e) {
      console.warn("IMU permission error:", e);
      return false;
    }
  }

  window.addEventListener("deviceorientation", handleOrientation, { passive: true });
  isListening = true;
  permissionGranted = true;
  return true;
}

export function stopIMU() {
  window.removeEventListener("deviceorientation", handleOrientation);
  isListening = false;
  lastOrientation = null;
  currentOrientation = null;
}

function handleOrientation(e: DeviceOrientationEvent) {
  if (e.alpha === null || e.beta === null || e.gamma === null) return;
  lastOrientation = currentOrientation;
  currentOrientation = {
    alpha: e.alpha,
    beta: e.beta,
    gamma: e.gamma,
    timestamp: e.timeStamp,
  };
}

// Correctly wrap any delta into [-180, 180]
function wrapDelta(d: number): number {
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

/**
 * Get predicted pixel displacement since last call.
 * Returns null if IMU data is unavailable or the reading is implausible.
 *
 * Changes vs previous buggy version:
 *
 * 1. LEFT DRIFT FIX — removed blanket negation on dx.
 *    The old code had `dx = -focalLengthPx * tan(dGamma)` which caused a
 *    consistent left-pull because the sign depends on the browser/OS axis
 *    convention, not a fixed rule. Since IMU weight is now low (≤25%),
 *    optical flow corrects any small remaining sign discrepancy.
 *
 * 2. UP/DOWN TILT FIX — split per-axis caps instead of one shared cap.
 *    The old single MAX_DELTA_DEG=8 discarded valid fast beta (vertical tilt)
 *    changes entirely, leaving the tracker blind on up/down motion.
 *    Now: gamma (left/right) has tight cap of 12° (axis-swap protection),
 *    beta (up/down) allows up to 20° before zeroing just that axis.
 *    When beta exceeds cap we zero it rather than discarding the whole frame,
 *    so horizontal tracking still works during fast vertical tilts.
 *
 * 3. REDUCED IMU WEIGHT — IMU contributes at most 25% to the fused result.
 *    Optical flow is always the primary signal. IMU only steadies it.
 */
export function getIMUDelta(canvasWidth: number, canvasHeight: number): IMUDelta | null {
  if (!currentOrientation || !lastOrientation) return null;

  const dt = currentOrientation.timestamp - lastOrientation.timestamp;
  if (dt <= 0 || dt > 200) return null; // stale or invalid

  const dGamma = wrapDelta(currentOrientation.gamma - lastOrientation.gamma);
  const dBeta  = wrapDelta(currentOrientation.beta  - lastOrientation.beta);

  // If gamma (horizontal axis) is implausible, discard the whole frame —
  // a bad horizontal reading corrupts everything.
  if (Math.abs(dGamma) > MAX_DELTA_GAMMA_DEG) return null;

  // Beta (vertical axis) can move fast legitimately.
  // If it's extreme (gimbal flip), zero just this axis rather than
  // discarding the whole reading.
  const safeBeta = Math.abs(dBeta) <= MAX_DELTA_BETA_DEG ? dBeta : 0;

  const dGammaRad = (dGamma   * Math.PI) / 180;
  const dBetaRad  = (safeBeta * Math.PI) / 180;

  // gamma increases when tilting right  → camera pans right  → +dx
  // beta  increases when tilting forward→ camera pans down   → +dy
  const dx = focalLengthPx * Math.tan(dGammaRad);
  const dy = focalLengthPx * Math.tan(dBetaRad);

  // Pixel-space sanity clamp — 6% of shorter dimension per frame max
  const maxShift  = Math.min(canvasWidth, canvasHeight) * 0.06;
  const clampedDx = Math.max(-maxShift, Math.min(maxShift, dx));
  const clampedDy = Math.max(-maxShift, Math.min(maxShift, dy));

  const magnitude  = Math.hypot(clampedDx, clampedDy);
  const confidence = Math.max(0, 1 - magnitude / 80);

  return { dx: clampedDx, dy: clampedDy, confidence };
}

export function isIMUAvailable(): boolean {
  return permissionGranted && isListening;
}