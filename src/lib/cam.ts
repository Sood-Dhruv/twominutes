// cam.ts — safe camera switching with deduplication and iPhone fix

let currentStream: MediaStream | null = null;

export async function getCameras(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices.filter(d => d.kind === "videoinput");

  // Deduplicate by label (removes virtual/duplicate cameras)
  const unique: MediaDeviceInfo[] = [];
  const seen = new Set<string>();
  for (const cam of cams) {
    const label = cam.label || cam.deviceId;
    if (!seen.has(label)) {
      seen.add(label);
      unique.push(cam);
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

  // Detach srcObject BEFORE requesting new stream
  // This is critical on iOS — avoids ghost stream / wrong camera
  video.srcObject = null;
  video.load(); // force iOS to release the old stream

  // Small delay on camera switch — gives iOS time to release hardware
  await new Promise(r => setTimeout(r, 300));

  const constraints: MediaStreamConstraints = {
    audio: false,
    video: deviceId
      ? { deviceId: { exact: deviceId } }
      : {
          // Default: prefer back camera
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
  };

  const stream = await navigator.mediaDevices.getUserMedia(constraints);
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