// cam.ts — deviceId-first camera management
// Always uses deviceId for switching — never facingMode for specific cameras.
// facingMode only used for initial boot before we have deviceIds.
// Returns the active deviceId so the UI can sync the dropdown.

let currentStream: MediaStream | null = null;
let activeDeviceId: string | null = null;

export function getActiveDeviceId(): string | null {
  return activeDeviceId;
}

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
    }
  }

  // Sort: environment/rear cameras first, front last
  // This makes Camera 1 = main rear on all devices
  unique.sort((a, b) => {
    const aFront = isFrontCamera(a.label);
    const bFront = isFrontCamera(b.label);
    if (aFront && !bFront) return 1;
    if (!aFront && bFront) return -1;
    return 0;
  });

  return unique;
}

function isFrontCamera(label: string): boolean {
  const l = label.toLowerCase();
  return l.includes("front") || l.includes("facetime") || l.includes("user") || l.includes("facing front");
}

export async function startCamera(
  video: HTMLVideoElement,
  deviceId?: string
): Promise<{ width: number; height: number; deviceId: string }> {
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

  const constraintCandidates: MediaStreamConstraints[] = [];

  if (deviceId) {
    // Specific camera requested — always use deviceId directly.
    // Never use facingMode here — it causes iOS to pick the wrong camera
    // (e.g. ultra wide gets mapped to main rear via facingMode: environment).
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
  } else {
    // Boot — no deviceId yet. Use facingMode to get rear camera,
    // then we'll read back the actual deviceId from the stream.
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
        video: { facingMode: { ideal: "environment" } },
      },
      {
        audio: false,
        video: true, // bare fallback — let browser pick
      }
    );
  }

  let stream: MediaStream | null = null;
  let lastErr: unknown;

  for (const constraints of constraintCandidates) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      break;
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
    setTimeout(() => resolve(), 3000);
  });

  await video.play().catch(() => {});

  // Read back the actual deviceId from the stream track
  // This is how we know which camera actually started (critical for boot sync)
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings();
  activeDeviceId = settings?.deviceId ?? deviceId ?? null;

  return {
    width: video.videoWidth,
    height: video.videoHeight,
    deviceId: activeDeviceId ?? "",
  };
}

export function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }
  activeDeviceId = null;
}