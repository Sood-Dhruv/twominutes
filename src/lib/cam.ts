// cam.ts — deviceId-first camera management
// Always uses deviceId for switching — never facingMode for specific cameras.
// facingMode only used for initial boot before we have deviceIds.
// Returns the active deviceId so the UI can sync the dropdown.
//
// iPad fixes:
//  - Extended hardware release delay (600ms vs 300ms) — iPadOS holds the
//    camera hardware longer before releasing it to a new stream request.
//  - Robust videoWidth polling — iPad often reports videoWidth=0 for longer
//    than iPhone; we poll up to 5s instead of timing out at 3s.
//  - Removed video.load() call — on iPadOS this causes a second pipeline
//    flush that can deadlock the camera on some models.
//  - Added explicit width/height constraints to force iPadOS out of its
//    default low-res "compatibility" mode.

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

  // Detach srcObject BEFORE requesting new stream.
  // NOTE: do NOT call video.load() here — on iPadOS it triggers a second
  // media pipeline flush that can permanently lock the camera hardware
  // until the page is reloaded.
  video.srcObject = null;

  // Give iPadOS/iOS time to fully release camera hardware.
  // iPad needs 600ms; iPhone is fine with 300ms. Using 600ms for both is safe.
  await new Promise(r => setTimeout(r, 600));

  const constraintCandidates: MediaStreamConstraints[] = [];

  if (deviceId) {
    // Specific camera requested — always use deviceId: exact.
    // Include explicit resolution hints so iPadOS doesn't default to
    // a tiny 192×144 "compatibility" stream on older iPad models.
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
        video: {
          deviceId: { exact: deviceId },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      },
      {
        audio: false,
        video: { deviceId: { exact: deviceId } },
      }
    );
  } else {
    // Boot — no deviceId yet. Use facingMode to get rear camera,
    // then read back the actual deviceId from the stream.
    // On iPad the rear camera is "environment" just like iPhone.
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
          width: { ideal: 640 },
          height: { ideal: 480 },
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

  // Wait for metadata — iPad can take much longer than iPhone.
  // We use a polling approach instead of just onloadedmetadata + timeout,
  // because on some iPad models the event fires before videoWidth is set.
  await new Promise<void>((resolve) => {
    const onMeta = () => {
      video.removeEventListener("loadedmetadata", onMeta);
      resolve();
    };
    video.addEventListener("loadedmetadata", onMeta);
    // Hard timeout fallback at 5s (iPad on cold boot can be slow)
    setTimeout(resolve, 5000);
  });

  // Extra poll for videoWidth — iPad sometimes reports 0 even after
  // loadedmetadata fires. Poll every 100ms for up to 3s.
  if (video.videoWidth === 0) {
    await new Promise<void>((resolve) => {
      let attempts = 0;
      const poll = setInterval(() => {
        attempts++;
        if (video.videoWidth > 0 || attempts >= 30) {
          clearInterval(poll);
          resolve();
        }
      }, 100);
    });
  }

  await video.play().catch(() => {});

  // Read back the actual deviceId from the stream track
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