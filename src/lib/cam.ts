// cam.ts — deviceId-first camera management
// Single stream at full native resolution. vision.ts handles downscaling
// for OpenCV internally via drawImage into an offscreen canvas.

let currentStream: MediaStream | null = null;
let activeDeviceId: string | null = null;

export function getActiveDeviceId(): string | null {
  return activeDeviceId;
}

export async function getCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter(d => d.kind === "videoinput");

  const unique: MediaDeviceInfo[] = [];
  const seen = new Set<string>();
  for (const cam of cams) {
    const label = cam.label || cam.deviceId;
    if (!seen.has(label)) {
      seen.add(label);
      unique.push(cam);
    }
  }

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
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }

  video.srcObject = null;
  await new Promise(r => setTimeout(r, 600));

  const constraintCandidates: MediaStreamConstraints[] = [];

  if (deviceId) {
    constraintCandidates.push(
      { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 } } },
      { audio: false, video: { deviceId: { exact: deviceId } } }
    );
  } else {
    constraintCandidates.push(
      { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 640 }, height: { ideal: 480 } } },
      { audio: false, video: { facingMode: { ideal: "environment" } } },
      { audio: false, video: true }
    );
  }

  let stream: MediaStream | null = null;
  let lastErr: unknown;
  for (const constraints of constraintCandidates) {
    try { stream = await navigator.mediaDevices.getUserMedia(constraints); break; }
    catch (err) { lastErr = err; }
  }
  if (!stream) throw lastErr;

  currentStream = stream;
  video.srcObject = stream;

  await new Promise<void>((resolve) => {
    const onMeta = () => { video.removeEventListener("loadedmetadata", onMeta); resolve(); };
    video.addEventListener("loadedmetadata", onMeta);
    setTimeout(resolve, 5000);
  });

  if (video.videoWidth === 0) {
    await new Promise<void>((resolve) => {
      let attempts = 0;
      const poll = setInterval(() => {
        attempts++;
        if (video.videoWidth > 0 || attempts >= 30) { clearInterval(poll); resolve(); }
      }, 100);
    });
  }

  await video.play().catch(() => {});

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