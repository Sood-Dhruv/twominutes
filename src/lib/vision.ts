// vision.ts — anchor-relative architecture
// Wires track automatically by following their owner anchor.
// This file only needs to track ANCHORS — wires follow for free.
//
// Dual-canvas update:
//   - computeVideo/computeCanvas: low-res (max 480p) — fed to OpenCV
//   - displayCanvas: full native resolution — drawn to for the AR overlay
//   - All OpenCV work (optical flow, edge detection, corner detection) runs
//     on computeCanvas at low res. Results are scaled up to display-space
//     before being applied to anchor world coordinates (which live in
//     display-space pixels).
//   - The scale factor (displayW / computeW) is recomputed whenever either
//     canvas size changes, so camera switches stay correct.

import { getAnchors, applyWorldShift as shiftAnchors } from "./anchors";
import { getWires, getActiveWire, getWireWorldPoints } from "./wires";
import { getIMUDelta, setFocalLength } from "./imu";

type EdgeAnchor = { x: number; y: number; life: number };
let edgeAnchors: EdgeAnchor[] = [];
let prevGray: any = null;
let currentLoopId = 0;
let frameCount = 0;

const IMU_FAST_THRESHOLD = 4; // tighter than before — less IMU-driven drift
const LK_WIN    = 21;
const LK_LEVELS = 3;
const MAX_DISP  = 60; // in compute-space pixels

const TARGET_TRACK_POINTS  = 12;
const INITIAL_LATCH_RADIUS = 120;
const RELATCH_RADIUS       = 80;

// Ratio of display pixels per compute pixel — updated on each frame
let displayToCompute = 1; // compute / display
let computeToDisplay = 1; // display / compute

export function resetVisionState() {
  currentLoopId++;
  if (prevGray) { try { prevGray.delete(); } catch (_) {} prevGray = null; }
  edgeAnchors = [];
  frameCount = 0;
  const c = (window as any).__arCorners;
  if (c) { try { c.delete(); } catch (_) {} (window as any).__arCorners = null; }
}

export function startVision(
  displayVideo: HTMLVideoElement,
  displayCanvas: HTMLCanvasElement,
  computeVideo: HTMLVideoElement,
) {
  const cv = (window as any).cv;
  if (!cv) return;

  resetVisionState();
  const myLoopId = currentLoopId;

  const displayCtx = displayCanvas.getContext("2d")!;

  // Offscreen canvas for OpenCV — sized to compute video
  const computeCanvas = document.createElement("canvas");
  computeCanvas.width  = computeVideo.videoWidth  || 1;
  computeCanvas.height = computeVideo.videoHeight || 1;
  const computeCtx = computeCanvas.getContext("2d")!;

  // Display canvas sized to display video
  displayCanvas.width  = displayVideo.videoWidth  || 1;
  displayCanvas.height = displayVideo.videoHeight || 1;
  if (displayVideo.videoWidth > 0) setFocalLength(displayCanvas.width);

  function updateScaleFactors() {
    const dW = displayCanvas.width;
    const cW = computeCanvas.width;
    computeToDisplay = cW > 0 ? dW / cW : 1;
    displayToCompute = dW > 0 ? cW / dW : 1;
  }
  updateScaleFactors();

  function loop() {
    if (currentLoopId !== myLoopId) return;

    // Wait until both videos are delivering valid frames
    if (
      displayVideo.readyState < 2 || displayVideo.videoWidth === 0 ||
      computeVideo.readyState < 2 || computeVideo.videoWidth === 0
    ) {
      requestAnimationFrame(loop);
      return;
    }

    // Sync canvas sizes to video if they change (rotation, camera switch)
    if (
      displayCanvas.width  !== displayVideo.videoWidth ||
      displayCanvas.height !== displayVideo.videoHeight
    ) {
      displayCanvas.width  = displayVideo.videoWidth;
      displayCanvas.height = displayVideo.videoHeight;
      setFocalLength(displayCanvas.width);
    }
    if (
      computeCanvas.width  !== computeVideo.videoWidth ||
      computeCanvas.height !== computeVideo.videoHeight
    ) {
      computeCanvas.width  = computeVideo.videoWidth;
      computeCanvas.height = computeVideo.videoHeight;
      if (prevGray) { try { prevGray.delete(); } catch(_){} prevGray = null; }
    }
    updateScaleFactors();

    const DW  = displayCanvas.width;
    const DH  = displayCanvas.height;
    const CW  = computeCanvas.width;
    const CH  = computeCanvas.height;

    // IMU delta is in display-space pixels (uses focal length from displayCanvas)
    const imu = getIMUDelta(DW, DH);

    // ── Fast-motion shortcut (IMU only, no OpenCV) ─────────────────────────
    const imuMag = imu ? Math.hypot(imu.dx, imu.dy) : 0;
    const isFast = imuMag > IMU_FAST_THRESHOLD;

    if (isFast && imu) {
      // imu.dx/dy are already capped inside getIMUDelta — apply directly
      shiftAnchors(imu.dx, imu.dy);
      displayCtx.clearRect(0, 0, DW, DH);
      drawEdgeAnchors(displayCtx, computeToDisplay);
      drawWires(displayCtx, DW, DH);
      drawUserAnchors(displayCtx, DW, DH);
      requestAnimationFrame(loop);
      return;
    }

    frameCount++;

    try {
      // Draw compute video into compute canvas (low-res)
      computeCtx.drawImage(computeVideo, 0, 0, CW, CH);
      const src      = cv.imread(computeCanvas);
      const currGray = new cv.Mat();
      cv.cvtColor(src, currGray, cv.COLOR_RGBA2GRAY);

      // Detect corners in compute-space
      const newCorners = new cv.Mat();
      cv.goodFeaturesToTrack(currGray, newCorners, 300, 0.005, 5);
      const oldCorners = (window as any).__arCorners;
      if (oldCorners) { try { oldCorners.delete(); } catch(_){} }
      ;(window as any).__arCorners = newCorners;

      // ── Global optical flow in compute-space ──────────────────────────
      let globalDx = 0, globalDy = 0, globalValid = false;
      if (prevGray && prevGray.cols === currGray.cols && newCorners.rows > 0) {
        const g = computeFlow(cv, prevGray, currGray, newCorners, LK_WIN, LK_LEVELS);
        if (g) {
          // Scale flow from compute-space to display-space
          globalDx = g.dx * computeToDisplay;
          globalDy = g.dy * computeToDisplay;
          globalValid = true;
        }
      }

      // Fuse with IMU (both now in display-space)
      let finalDx = 0, finalDy = 0;
      if (imu && globalValid) {
        const imuW = Math.min(0.25, 0.05 + (1 - imu.confidence) * 0.20);
        finalDx = globalDx * (1 - imuW) + imu.dx * imuW;
        finalDy = globalDy * (1 - imuW) + imu.dy * imuW;
      } else if (globalValid) {
        finalDx = globalDx; finalDy = globalDy;
      } else if (imu) {
        finalDx = imu.dx * 0.5; finalDy = imu.dy * 0.5;
      }

      // ── Per-anchor tracking ────────────────────────────────────────────
      // Anchor world coords are in display-space; track points are in
      // compute-space. We convert when latching and when applying deltas.
      if (prevGray && prevGray.cols === currGray.cols) {
        for (const a of getAnchors()) {
          // Convert anchor display-space coords to compute-space for latching
          const aComputeX = a.wx * displayToCompute;
          const aComputeY = a.wy * displayToCompute;

          if (!a.trackPoints || a.trackPoints.length < TARGET_TRACK_POINTS) {
            const radius = (!a.trackPoints || a.trackPoints.length === 0)
              ? INITIAL_LATCH_RADIUS * displayToCompute
              : RELATCH_RADIUS * displayToCompute;
            const fresh = pickNearbyCorners(
              newCorners,
              [{ wx: aComputeX, wy: aComputeY }],
              radius,
              TARGET_TRACK_POINTS
            );
            a.trackPoints = mergeTrackPoints(a.trackPoints ?? [], fresh, TARGET_TRACK_POINTS);
          }

          if (a.trackPoints.length >= 3) {
            const local = computeFlow(cv, prevGray, currGray, a.trackPoints, LK_WIN, LK_LEVELS);
            if (local && local.count >= 2) {
              // Scale local flow from compute-space to display-space
              const ldx = local.dx * computeToDisplay;
              const ldy = local.dy * computeToDisplay;
              const imuW = imu ? Math.min(0.25, 0.05 + (1 - imu.confidence) * 0.20) : 0;
              const dx = imu ? ldx * (1 - imuW) + imu.dx * imuW : ldx;
              const dy = imu ? ldy * (1 - imuW) + imu.dy * imuW : ldy;
              a.wx += dx;
              a.wy += dy;
              a.trackPoints = local.nextPoints;
            } else {
              a.wx += finalDx;
              a.wy += finalDy;
              a.trackPoints = [];
            }
          } else {
            a.wx += finalDx;
            a.wy += finalDy;
            a.trackPoints = [];
          }
        }
      }

      // Edge detection every 4th frame — in compute-space, drawn scaled up
      if (frameCount % 4 === 0) {
        const blur  = new cv.Mat();
        cv.GaussianBlur(currGray, blur, new cv.Size(5, 5), 0);
        const edges = new cv.Mat();
        cv.Canny(blur, edges, 60, 160);
        extractEdgeAnchors(edges);
        blur.delete(); edges.delete();
      }

      displayCtx.clearRect(0, 0, DW, DH);
      drawEdgeAnchors(displayCtx, computeToDisplay);
      drawWires(displayCtx, DW, DH);
      drawUserAnchors(displayCtx, DW, DH);

      if (prevGray) { try { prevGray.delete(); } catch(_){} }
      prevGray = currGray;
      src.delete();

    } catch (err) {
      console.warn("Vision loop error:", err);
      if (prevGray) { try { prevGray.delete(); } catch(_){} prevGray = null; }
    }

    requestAnimationFrame(loop);
  }

  loop();
}

// ─── Optical flow ─────────────────────────────────────────────────────────────
function computeFlow(
  cv: any, prevGray: any, currGray: any,
  points: any[] | any,
  winSize: number, levels: number
): { dx: number; dy: number; count: number; nextPoints: { x: number; y: number }[] } | null {
  let prevPts: any;
  let isMat = false;

  if (points && typeof points.rows !== "undefined") {
    if (points.rows === 0) return null;
    prevPts = points; isMat = true;
  } else {
    if (!points?.length) return null;
    const d: number[] = [];
    for (const p of points) d.push(p.x, p.y);
    prevPts = cv.matFromArray(d.length / 2, 1, cv.CV_32FC2, d);
  }

  const nextPts = new cv.Mat();
  const status  = new cv.Mat();
  const err     = new cv.Mat();

  try {
    cv.calcOpticalFlowPyrLK(prevGray, currGray, prevPts, nextPts, status, err,
      new cv.Size(winSize, winSize), levels);

    const deltas: { dx: number; dy: number }[] = [];
    const nextPoints: { x: number; y: number }[] = [];

    for (let i = 0; i < status.rows; i++) {
      if (status.data[i] !== 1) continue;
      const px = isMat ? prevPts.data32F[i * 2]     : (points as any[])[i].x;
      const py = isMat ? prevPts.data32F[i * 2 + 1] : (points as any[])[i].y;
      const nx = nextPts.data32F[i * 2];
      const ny = nextPts.data32F[i * 2 + 1];
      const dx = nx - px, dy = ny - py;
      if (Math.abs(dx) > MAX_DISP || Math.abs(dy) > MAX_DISP) continue;
      deltas.push({ dx, dy });
      nextPoints.push({ x: nx, y: ny });
    }

    if (!deltas.length) return null;
    return {
      dx: median(deltas.map(d => d.dx)),
      dy: median(deltas.map(d => d.dy)),
      count: deltas.length,
      nextPoints,
    };
  } finally {
    if (!isMat) prevPts.delete();
    nextPts.delete(); status.delete(); err.delete();
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function pickNearbyCorners(
  corners: any,
  pts: { wx: number; wy: number }[],
  radius: number,
  maxCount: number
): { x: number; y: number }[] {
  if (!corners || corners.rows === 0) return [];
  const result: { x: number; y: number }[] = [];
  const r2 = radius * radius;
  for (let i = 0; i < corners.rows && result.length < maxCount; i++) {
    const cx = corners.data32F[i * 2];
    const cy = corners.data32F[i * 2 + 1];
    for (const p of pts) {
      const dx = cx - p.wx, dy = cy - p.wy;
      if (dx * dx + dy * dy < r2) { result.push({ x: cx, y: cy }); break; }
    }
  }
  return result;
}

function mergeTrackPoints(
  existing: { x: number; y: number }[],
  fresh: { x: number; y: number }[],
  maxCount: number
): { x: number; y: number }[] {
  const merged = [...existing];
  for (const f of fresh) {
    if (merged.length >= maxCount) break;
    const tooClose = merged.some(e => Math.hypot(e.x - f.x, e.y - f.y) < 8);
    if (!tooClose) merged.push(f);
  }
  return merged;
}

function median(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function isAnyPointVisible(pts: { wx: number; wy: number }[], w: number, h: number, margin = 60): boolean {
  return pts.some(p => p.wx > -margin && p.wx < w + margin && p.wy > -margin && p.wy < h + margin);
}

function extractEdgeAnchors(edges: any) {
  // edge anchors are in compute-space — stored as-is, scaled when drawing
  const w = edges.cols, h = edges.rows, e = edges.data, step = 14;
  const newAnchors: EdgeAnchor[] = [];
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step)
      if (e[y * w + x] !== 0) newAnchors.push({ x, y, life: 8 });
  edgeAnchors = mergeEdgeAnchors(edgeAnchors, newAnchors);
}

function mergeEdgeAnchors(oldA: EdgeAnchor[], newA: EdgeAnchor[]): EdgeAnchor[] {
  const merged: EdgeAnchor[] = [];
  for (const n of newA) {
    let best: EdgeAnchor | null = null, bestDist = 22;
    for (const o of oldA) {
      const d = Math.hypot(o.x - n.x, o.y - n.y);
      if (d < bestDist) { bestDist = d; best = o; }
    }
    merged.push(best
      ? { x: best.x * 0.75 + n.x * 0.25, y: best.y * 0.75 + n.y * 0.25, life: 12 }
      : n);
  }
  for (const o of oldA) { o.life--; if (o.life > 0) merged.push(o); }
  return merged.slice(0, 300);
}

// scale: computeToDisplay — edge anchors are in compute-space
function drawEdgeAnchors(ctx: CanvasRenderingContext2D, scale: number) {
  ctx.fillStyle = "rgba(0,255,255,0.4)";
  for (const a of edgeAnchors) {
    ctx.beginPath();
    ctx.arc(a.x * scale, a.y * scale, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawUserAnchors(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // anchor coords are in display-space — no scaling needed
  for (const a of getAnchors()) {
    if (!isAnyPointVisible([{ wx: a.wx, wy: a.wy }], w, h)) continue;
    ctx.strokeStyle = "rgba(255,220,0,0.2)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 22, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(255,220,0,0.25)";
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "yellow";
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 7, 0, Math.PI * 2); ctx.fill();
    if (a.label) {
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillText(a.label, a.wx + 17, a.wy + 5);
      ctx.fillStyle = "yellow";
      ctx.fillText(a.label, a.wx + 16, a.wy + 4);
    }
  }
}

function drawWires(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const allWires = [...getWires()];
  const active   = getActiveWire();
  if (active) allWires.push(active);

  for (const wire of allWires) {
    const pts = getWireWorldPoints(wire);
    if (pts.length < 2 || !isAnyPointVisible(pts, w, h)) continue;

    ctx.strokeStyle = wire.color;
    ctx.lineWidth   = 4;
    ctx.lineCap     = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = wire.color; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(pts[0].wx, pts[0].wy);
    for (let i = 1; i < pts.length; i++)
      ctx.lineTo(pts[i].wx, pts[i].wy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (wire.label) {
      const mid = pts[Math.floor(pts.length / 2)];
      ctx.font      = "bold 13px system-ui, sans-serif";
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(wire.label, mid.wx + 9, mid.wy - 7);
      ctx.fillStyle = wire.color;
      ctx.fillText(wire.label, mid.wx + 8, mid.wy - 8);
    }
  }
}