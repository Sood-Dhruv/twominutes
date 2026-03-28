// src/lib/cv.ts

let cvReady: Promise<void> | null = null;

export function loadCV(): Promise<void> {
  if (cvReady) return cvReady;

  cvReady = new Promise((resolve) => {
    if ((window as any).cv?.Mat) {
      resolve();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://docs.opencv.org/4.x/opencv.js";
    script.async = true;

    script.onload = () => {
      const check = () => {
        if ((window as any).cv?.Mat) resolve();
        else setTimeout(check, 50);
      };
      check();
    };

    document.body.appendChild(script);
  });

  return cvReady;
}
