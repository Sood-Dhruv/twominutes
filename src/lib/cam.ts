// cam.ts — deviceId-first camera management
// Always uses deviceId for switching — never facingMode for specific cameras.
// facingMode only used for initial boot before we have deviceIds.
// Returns the active deviceId so the UI can sync the dropdown.
//
// Dual-stream strategy:
//   displayStream  — full native resolution, fed to <video> for display
//   computeStream  — low-res (max 480p), fed to a hidden <video> for OpenCV
//   The caller receives both video elements; vision.ts uses the compute one.
//
// iPad fixes: see original comments — all still apply.

let currentStream: MediaStream | null = null;
let computeStream: MediaStream | null = null;
let activeDeviceId: string | null = null;

// Max dimension for the compute video (width or height, whichever is larger)
const COMPUTE_MAX_DIM = 480;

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

async function stopAllStreams(video: HTMLVideoElement, computeVideo: HTMLVideoElement) {
  currentStream?.getTracks().forEach(t => t.stop());
  computeStream?.getTracks().forEach(t => t.stop());
  currentStream = null;
  computeStream = null;
  video.srcObject = null;
  computeVideo.srcObject = null;
  await new Promise(r => setTimeout(r, 600));
}

export async function startCamera(
  video: HTMLVideoElement,
  computeVideo: HTMLVideoElement,
  deviceId?: string
): Promise<{ width: number; height: number; computeWidth: number; computeHeight: number; deviceId: string }> {

  await stopAllStreams(video, computeVideo);

  // ── Display stream: full native resolution ────────────────────────────────
  const displayCandidates: MediaStreamConstraints[] = deviceId
    ? [
        { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
        { audio: false, video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        { audio: false, video: { deviceId: { exact: deviceId } } },
      ]
    : [
        { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        { audio: false, video: { facingMode: { ideal: "environment" } } },
        { audio: false, video: true },
      ];

  let stream: MediaStream | null = null;
  let lastErr: unknown;
  for (const c of displayCandidates) {
    try { stream = await navigator.mediaDevices.getUserMedia(c); break; }
    catch (err) { lastErr = err; }
  }
  if (!stream) throw lastErr;
  currentStream = stream;

  // Read back the real deviceId from the display stream
  const track = stream.getVideoTracks()[0];
  const settings = track?.getSettings();
  activeDeviceId = settings?.deviceId ?? deviceId ?? null;

  video.srcObject = stream;
  await waitForVideo(video);

  const W = video.videoWidth;
  const H = video.videoHeight;

  // ── Compute stream: low-res, same camera ──────────────────────────────────
  // Scale down so the longer dimension is COMPUTE_MAX_DIM
  const scale = Math.min(1, COMPUTE_MAX_DIM / Math.max(W, H));
  const cW = Math.round(W * scale);
  const cH = Math.round(H * scale);

  const computeCandidates: MediaStreamConstraints[] = activeDeviceId
    ? [
        { audio: false, video: { deviceId: { exact: activeDeviceId }, width: { ideal: cW }, height: { ideal: cH } } },
        { audio: false, video: { deviceId: { exact: activeDeviceId }, width: { max: cW }, height: { max: cH } } },
        { audio: false, video: { deviceId: { exact: activeDeviceId } } },
      ]
    : [
        { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: cW }, height: { ideal: cH } } },
        { audio: false, video: { facingMode: { ideal: "environment" } } },
      ];

  let cStream: MediaStream | null = null;
  for (const c of computeCandidates) {
    try { cStream = await navigator.mediaDevices.getUserMedia(c); break; }
    catch (_) {}
  }

  // If compute stream fails entirely, fall back to reusing the display stream
  // (suboptimal for CPU but never crashes the app)
  computeStream = cStream ?? stream;
  computeVideo.srcObject = computeStream;
  await waitForVideo(computeVideo);

  return {
    width: W,
    height: H,
    computeWidth: computeVideo.videoWidth,
    computeHeight: computeVideo.videoHeight,
    deviceId: activeDeviceId ?? "",
  };
}

async function waitForVideo(video: HTMLVideoElement): Promise<void> {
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
}

export function stopCamera(video: HTMLVideoElement, computeVideo: HTMLVideoElement) {
  currentStream?.getTracks().forEach(t => t.stop());
  computeStream?.getTracks().forEach(t => t.stop());
  currentStream = null;
  computeStream = null;
  video.srcObject = null;
  computeVideo.srcObject = null;
  activeDeviceId = null;
}