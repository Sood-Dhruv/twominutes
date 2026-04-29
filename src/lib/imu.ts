// imu.ts — FINAL (stable, no slide, no lag)

export type IMUDelta = {
  dx: number;
  dy: number;
  confidence: number;
};

type Orientation = {
  alpha: number;
  beta: number;
  gamma: number;
  timestamp: number;
};

let last: Orientation | null = null;
let curr: Orientation | null = null;

let listening = false;
let granted = false;

let focalLengthPx = 800;

// Tightened caps — phone gamma is very noisy when device is held vertical
const MAX_GAMMA = 4;   // was 10 — kills more horizontal noise
const MAX_BETA  = 10;  // was 18 — tighter vertical cap too

export function setFocalLength(canvasWidth: number) {
  focalLengthPx = canvasWidth / (2 * Math.tan((70 * Math.PI) / 360));
}

export async function startIMU(): Promise<boolean> {
  if (listening) return granted;

  if (typeof (DeviceOrientationEvent as any).requestPermission === "function") {
    try {
      const res = await (DeviceOrientationEvent as any).requestPermission();
      if (res !== "granted") return false;
    } catch {
      return false;
    }
  }

  window.addEventListener("deviceorientation", handle, { passive: true });
  listening = true;
  granted = true;
  return true;
}

function handle(e: DeviceOrientationEvent) {
  if (e.alpha === null || e.beta === null || e.gamma === null) return;
  last = curr;
  curr = {
    alpha: e.alpha,
    beta: e.beta,
    gamma: e.gamma,
    timestamp: e.timeStamp,
  };
}

function wrap(d: number): number {
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

export function getIMUDelta(W: number, H: number): IMUDelta | null {
  if (!curr || !last) return null;

  const dt = curr.timestamp - last.timestamp;
  if (dt <= 0 || dt > 200) return null;

  const dGamma = wrap(curr.gamma - last.gamma);
  const dBeta  = wrap(curr.beta  - last.beta);

  // Kill noisy spikes
  if (Math.abs(dGamma) > MAX_GAMMA) return null;
  if (Math.abs(dBeta)  > MAX_BETA)  return null;

  const dx = focalLengthPx * Math.tan((dGamma * Math.PI) / 180);
  const dy = focalLengthPx * Math.tan((dBeta  * Math.PI) / 180);

  const max = Math.min(W, H) * 0.015; // was 0.02 — tighter clamp

  const clampedDx = Math.max(-max, Math.min(max, dx));
  const clampedDy = Math.max(-max, Math.min(max, dy));

  const mag = Math.hypot(clampedDx, clampedDy);

  return {
    dx: clampedDx,
    dy: clampedDy,
    confidence: Math.max(0, 1 - mag / 50),
  };
}