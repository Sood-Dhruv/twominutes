// cam.ts — safe camera switching with iOS/iPadOS facingMode fix

let currentStream: MediaStream | null = null;

// Stores the facingMode detected for each deviceId at enumeration time
const facingModeMap = new Map<string, "environment" | "user" | "unknown">();

export async function getCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter(d => d.kind === "videoinput");

  // Deduplicate by label
  const unique: MediaDeviceInfo[] = [];
  const seen = new Set<string>();
  for (const cam of cams) {
    const label = cam.label || cam.deviceId;
    if (!seen.has(label)) {
      seen.add(label);
      unique.push(cam);

      // Infer facingMode from label
      const l = label.toLowerCase();
      if (l.includes("front") || l.includes("facetime") || l.includes("user")) {
        facingModeMap.set(cam.deviceId, "user");
      } else if (
        l.includes("back") || l.includes("rear") ||
        l.includes("environment") || l.includes("wide") ||
        l.includes("ultra") || l.includes("telephoto")
      ) {
        facingModeMap.set(cam.deviceId, "environment");
      } else {
        facingModeMap.set(cam.deviceId, "unknown");
      }
    }
  }
  return unique;
}

export async function startCamera(
  video: HTMLVideoElement,
  deviceId?: string
): Promise<{ width: number; height: number }> {
  // Full hard stop of previous stream
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }

  // Detach srcObject BEFORE requesting new stream — critical on iOS/iPadOS
  video.srcObject = null;
  video.load();

  // Give iOS/iPadOS time to release the hardware
  await new Promise(r => setTimeout(r, 300));

  // Try constraints in order, falling back to simpler ones on failure.
  // This is the most reliable pattern across iPhone and iPad Safari.
  const constraintCandidates: MediaStreamConstraints[] = [];

  if (!deviceId) {
    // Boot: try ideal back camera first, then bare video as last resort.
    // Never use exact here — iPads throw OverconstrainedError with exact
    // on boot before permission is even granted.
    constraintCandidates.push(
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      },
      {
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
        },
      },
      {
        audio: false,
        video: true, // bare — let browser pick any camera
      }
    );
  } else {
    const facing = facingModeMap.get(deviceId);

    if (facing === "environment" || facing === "user") {
      // On iPhone we know the facingMode — use exact for correct switching,
      // with ideal as fallback in case exact fails on this specific device.
      constraintCandidates.push(
        {
          audio: false,
          video: {
            facingMode: { exact: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        {
          audio: false,
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        {
          audio: false,
          video: { deviceId: { exact: deviceId } },
        }
      );
    } else {
      // Unknown facingMode (ultra-wide, telephoto, iPad cameras) —
      // use deviceId directly with ideal resolution fallback
      constraintCandidates.push(
        {
          audio: false,
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        },
        {
          audio: false,
          video: { deviceId: { exact: deviceId } },
        }
      );
    }
  }

  let stream: MediaStream | null = null;
  let lastErr: unknown;

  for (const constraints of constraintCandidates) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break; // success
    } catch (err) {
      lastErr = err;
      console.warn("Camera constraint failed, trying next:", constraints, err);
    }
  }

  if (!stream) throw lastErr;

  currentStream = stream;
  video.srcObject = stream;

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error("Video load error"));
    setTimeout(() => resolve(), 3000); // safety timeout
  });

  await video.play().catch(() => {}); // iOS requires explicit play()

  return {
    width: video.videoWidth,
    height: video.videoHeight,
  };
}

export function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }
}