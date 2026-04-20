// imu.ts — IMU sensor fusion for device motion tracking
// Uses DeviceOrientation (gyroscope) to predict camera motion each frame.
//
// Slide-off fix:
//   The root cause was that large tilt deltas (legitimate fast motion OR
//   gimbal-lock jumps) were being applied as pixel shifts directly.
//   Fix: hard per-frame pixel cap is now 2% of the shorter canvas dimension
//   (down from 6%), AND any single-frame delta exceeding MAX_DELTA_GAMMA_DEG
//   or MAX_DELTA_BETA_DEG returns null so vision.ts falls back to optical flow
//   instead of a huge IMU nudge that throws the anchor off-screen.
//
//   Additionally, a velocity smoother (EMA) is applied to the raw deltas
//   before they leave this module, so a single noisy reading can't spike
//   through to the anchor positions.

export type IMUDelta = {
  dx: number;
  dy: number;
  confidence: number; // 0-1
};

type Orientation = {
  alpha: number;
  beta: number;
  gamma: number;
  timestamp: number;
};

let lastOrientation: Orientation | null = null;
let currentOrientation: Orientation | null = null;
let isListening = false;
let permissionGranted = false;

let focalLengthPx = 800;

// Tighter caps than before:
//   gamma (left/right tilt): real motion rarely exceeds 8° per frame at 60fps.
//   Anything above that is almost certainly a gimbal-lock artifact.
//   beta (forward/back tilt): allow up to 14° before zeroing just that axis.
const MAX_DELTA_GAMMA_DEG = 8;
const MAX_DELTA_BETA_DEG  = 14;

// EMA smoothing factor — higher = more smoothing, more lag (0.6 is a good balance)
const EMA_ALPHA = 0.6;
let smoothDx = 0;
let smoothDy = 0;

export function setFocalLength(canvasWidth: number) {
  focalLengthPx = canvasWidth / (2 * Math.tan((70 * Math.PI) / 360));
}

export async function startIMU(): Promise<boolean> {
  if (isListening) return permissionGranted;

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
  smoothDx = 0;
  smoothDy = 0;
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

function wrapDelta(d: number): number {
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function getIMUDelta(canvasWidth: number, canvasHeight: number): IMUDelta | null {
  if (!currentOrientation || !lastOrientation) return null;

  const dt = currentOrientation.timestamp - lastOrientation.timestamp;
  if (dt <= 0 || dt > 200) return null;

  const dGamma = wrapDelta(currentOrientation.gamma - lastOrientation.gamma);
  const dBeta  = wrapDelta(currentOrientation.beta  - lastOrientation.beta);

  // Discard the entire frame if horizontal axis is implausible
  if (Math.abs(dGamma) > MAX_DELTA_GAMMA_DEG) return null;

  // Zero just the vertical axis if it's implausible — horizontal still works
  const safeBeta = Math.abs(dBeta) <= MAX_DELTA_BETA_DEG ? dBeta : 0;

  const dGammaRad = (dGamma   * Math.PI) / 180;
  const dBetaRad  = (safeBeta * Math.PI) / 180;

  const rawDx = focalLengthPx * Math.tan(dGammaRad);
  const rawDy = focalLengthPx * Math.tan(dBetaRad);

  // EMA smoothing — attenuates single-frame spikes
  smoothDx = EMA_ALPHA * smoothDx + (1 - EMA_ALPHA) * rawDx;
  smoothDy = EMA_ALPHA * smoothDy + (1 - EMA_ALPHA) * rawDy;

  // Hard pixel cap: 2% of shorter canvas dimension per frame
  // (down from 6% — prevents large tilts from sliding anchors off-screen)
  const maxShift  = Math.min(canvasWidth, canvasHeight) * 0.02;
  const clampedDx = Math.max(-maxShift, Math.min(maxShift, smoothDx));
  const clampedDy = Math.max(-maxShift, Math.min(maxShift, smoothDy));

  const magnitude  = Math.hypot(clampedDx, clampedDy);
  const confidence = Math.max(0, 1 - magnitude / 40);

  return { dx: clampedDx, dy: clampedDy, confidence };
}

export function isIMUAvailable(): boolean {
  return permissionGranted && isListening;
}