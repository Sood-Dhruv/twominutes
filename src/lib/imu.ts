// imu.ts — IMU sensor fusion for device motion tracking
// Uses DeviceOrientation (gyroscope) to predict camera motion each frame
// This supplements optical flow and works even on textureless surfaces

export type IMUDelta = {
  dx: number; // predicted horizontal pixel shift
  dy: number; // predicted vertical pixel shift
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
// Higher = wires move more per degree of rotation
let focalLengthPx = 800;

export function setFocalLength(canvasWidth: number) {
  // Approximate focal length based on typical mobile camera FOV (~70 degrees)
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

/**
 * Get predicted pixel displacement since last call.
 * Returns null if IMU data is not available.
 * 
 * How it works:
 *  - gamma change (left/right tilt) → horizontal pixel shift
 *  - beta change (forward/back tilt) → vertical pixel shift
 *  - We multiply by focal length to convert degrees → pixels
 */
export function getIMUDelta(canvasWidth: number, canvasHeight: number): IMUDelta | null {
  if (!currentOrientation || !lastOrientation) return null;

  const dt = currentOrientation.timestamp - lastOrientation.timestamp;
  if (dt <= 0 || dt > 200) return null; // stale or invalid

  // Raw angle deltas in degrees
  let dGamma = currentOrientation.gamma - lastOrientation.gamma;
  let dBeta = currentOrientation.beta - lastOrientation.beta;

  // Handle wrap-around (e.g. 179 → -179)
  if (dGamma > 180) dGamma -= 360;
  if (dGamma < -180) dGamma += 360;
  if (dBeta > 180) dBeta -= 360;
  if (dBeta < -180) dBeta += 360;

  // Convert degrees to radians
  const dGammaRad = (dGamma * Math.PI) / 180;
  const dBetaRad = (dBeta * Math.PI) / 180;

  // Convert rotation to pixel displacement using focal length
  // A rotation of θ radians moves a point by f*tan(θ) ≈ f*θ pixels
  const dx = -focalLengthPx * Math.tan(dGammaRad);
  const dy = focalLengthPx * Math.tan(dBetaRad);

  // Sanity clamp — if IMU gives crazy values, don't trust it
  const maxShift = Math.max(canvasWidth, canvasHeight) * 0.3;
  if (Math.abs(dx) > maxShift || Math.abs(dy) > maxShift) return null;

  // Confidence: high when motion is small (stable), lower when large (fast motion)
  const magnitude = Math.hypot(dx, dy);
  const confidence = Math.max(0, 1 - magnitude / 100);

  return { dx, dy, confidence };
}

export function isIMUAvailable(): boolean {
  return permissionGranted && isListening;
}