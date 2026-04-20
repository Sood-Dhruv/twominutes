// vision.ts — anchor-relative architecture
// Wires track automatically by following their owner anchor.
// This file only needs to track ANCHORS — wires follow for free.

import { getAnchors, applyWorldShift as shiftAnchors } from "./anchors";
import { getWires, getActiveWire, getWireWorldPoints } from "./wires";
import { getIMUDelta, setFocalLength } from "./imu";

type EdgeAnchor = { x: number; y: number; life: number };
let edgeAnchors: EdgeAnchor[] = [];
let prevGray: any = null;
let currentLoopId = 0;
let frameCount = 0;

const IMU_FAST_THRESHOLD = 6;
const LK_WIN    = 21;
const LK_LEVELS = 3;
const MAX_DISP  = 60;

const TARGET_TRACK_POINTS  = 12;
const INITIAL_LATCH_RADIUS = 120;
const RELATCH_RADIUS       = 80;

export function resetVisionState() {
  currentLoopId++;
  if (prevGray) { try { prevGray.delete(); } catch (_) {} prevGray = null; }
  edgeAnchors = [];
  frameCount = 0;
  const c = (window as any).__arCorners;
  if (c) { try { c.delete(); } catch (_) {} (window as any).__arCorners = null; }
}

export function startVision(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const cv = (window as any).cv;
  if (!cv) return;

  resetVisionState();
  const myLoopId = currentLoopId;

  const ctx = canvas.getContext("2d")!;

  // iPad fix: video.videoWidth may still be 0 when startVision is called.
  // We defer canvas sizing into the loop so the first valid frame sets it.
  // Initialize to 1x1 to avoid zero-size canvas errors in the meantime.
  canvas.width  = video.videoWidth  || 1;
  canvas.height = video.videoHeight || 1;
  if (video.videoWidth > 0) setFocalLength(canvas.width);

  const temp  = document.createElement("canvas");
  temp.width  = canvas.width;
  temp.height = canvas.height;
  const tctx  = temp.getContext("2d")!;

  function loop() {
    if (currentLoopId !== myLoopId) return;

    // Wait until video is truly delivering frames with valid dimensions.
    // On iPad this can take a couple of extra animation frames after
    // startCamera() resolves.
    if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      requestAnimationFrame(loop);
      return;
    }

    // Sync canvas size to video whenever it changes (rotation, camera switch)
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width  = video.videoWidth;
      canvas.height = video.videoHeight;
      temp.width    = canvas.width;
      temp.height   = canvas.height;
      setFocalLength(canvas.width);
      if (prevGray) { try { prevGray.delete(); } catch(_){} prevGray = null; }
    }

    const W   = canvas.width;
    const H   = canvas.height;
    const imu = getIMUDelta(W, H);

    // ── Fast-motion shortcut ───────────────────────────────────────────────
    const imuMag = imu ? Math.hypot(imu.dx, imu.dy) : 0;
    const isFast = imuMag > IMU_FAST_THRESHOLD;

    if (isFast && imu) {
      const maxFastShift = Math.min(W, H) * 0.08;
      const safeDx = Math.max(-maxFastShift, Math.min(maxFastShift, imu.dx));
      const safeDy = Math.max(-maxFastShift, Math.min(maxFastShift, imu.dy));
      shiftAnchors(safeDx, safeDy);
      ctx.clearRect(0, 0, W, H);
      drawEdgeAnchors(ctx);
      drawWires(ctx, W, H);
      drawUserAnchors(ctx, W, H);
      requestAnimationFrame(loop);
      return;
    }

    frameCount++;

    try {
      tctx.drawImage(video, 0, 0, W, H);
      const src      = cv.imread(temp);
      const currGray = new cv.Mat();
      cv.cvtColor(src, currGray, cv.COLOR_RGBA2GRAY);

      // Detect corners — higher maxCorners so all anchors have a good pool
      const newCorners = new cv.Mat();
      cv.goodFeaturesToTrack(currGray, newCorners, 300, 0.005, 5);
      const oldCorners = (window as any).__arCorners;
      if (oldCorners) { try { oldCorners.delete(); } catch(_){} }
      ;(window as any).__arCorners = newCorners;

      // ── Global optical flow (fallback) ────────────────────────────────
      let globalDx = 0, globalDy = 0, globalValid = false;
      if (prevGray && prevGray.cols === currGray.cols && newCorners.rows > 0) {
        const g = computeFlow(cv, prevGray, currGray, newCorners, LK_WIN, LK_LEVELS);
        if (g) { globalDx = g.dx; globalDy = g.dy; globalValid = true; }
      }

      // Fuse global flow with IMU — low IMU weight, optical flow leads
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
      if (prevGray && prevGray.cols === currGray.cols) {
        for (const a of getAnchors()) {
          // Top up track points every frame so direction bias never builds up.
          // Use a wide initial radius on first placement to grab corners in
          // all directions, then a normal radius for ongoing top-ups.
          if (!a.trackPoints || a.trackPoints.length < TARGET_TRACK_POINTS) {
            const radius = (!a.trackPoints || a.trackPoints.length === 0)
              ? INITIAL_LATCH_RADIUS
              : RELATCH_RADIUS;
            const fresh = pickNearbyCorners(
              newCorners, [{ wx: a.wx, wy: a.wy }], radius, TARGET_TRACK_POINTS
            );
            a.trackPoints = mergeTrackPoints(a.trackPoints ?? [], fresh, TARGET_TRACK_POINTS);
          }

          if (a.trackPoints.length >= 3) {
            const local = computeFlow(cv, prevGray, currGray, a.trackPoints, LK_WIN, LK_LEVELS);
            if (local && local.count >= 2) {
              const imuW = imu ? Math.min(0.25, 0.05 + (1 - imu.confidence) * 0.20) : 0;
              const dx = imu ? local.dx * (1 - imuW) + imu.dx * imuW : local.dx;
              const dy = imu ? local.dy * (1 - imuW) + imu.dy * imuW : local.dy;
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

      // Edge detection every 4th frame
      if (frameCount % 4 === 0) {
        const blur  = new cv.Mat();
        cv.GaussianBlur(currGray, blur, new cv.Size(5, 5), 0);
        const edges = new cv.Mat();
        cv.Canny(blur, edges, 60, 160);
        extractEdgeAnchors(edges);
        blur.delete(); edges.delete();
      }

      ctx.clearRect(0, 0, W, H);
      drawEdgeAnchors(ctx);
      drawWires(ctx, W, H);
      drawUserAnchors(ctx, W, H);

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

function drawEdgeAnchors(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(0,255,255,0.4)";
  for (const a of edgeAnchors) {
    ctx.beginPath(); ctx.arc(a.x, a.y, 2, 0, Math.PI * 2); ctx.fill();
  }
}

function drawUserAnchors(ctx: CanvasRenderingContext2D, w: number, h: number) {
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