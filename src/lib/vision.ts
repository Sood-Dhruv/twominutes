// vision.ts — fast-motion resilient anchor tracking

import { getAnchors, applyWorldShift as shiftAnchors } from "./anchors";
import { getWires, getActiveWire, getWireWorldPoints } from "./wires";
import { getIMUDelta, setFocalLength } from "./imu";

type EdgeAnchor = { x: number; y: number; life: number };

// Per-anchor tracking state — lives outside the anchor objects
type AnchorTrackState = {
  anchorId: string;
  trackPoints: { x: number; y: number }[];
  badFrames: number;       // consecutive frames where flow was rejected
  frozen: boolean;         // true = stop moving, we've lost this anchor
};

let edgeAnchors: EdgeAnchor[] = [];
let prevGray: any = null;
let currentLoopId = 0;
let anchorTrackStates: Map<string, AnchorTrackState> = new Map();

// How many consecutive bad frames before we freeze an anchor
const MAX_BAD_FRAMES = 6;
// If IMU magnitude is below this (px), consider the phone stationary → re-latch
const STILL_THRESHOLD = 2.5;

export function resetVisionState() {
  currentLoopId++;
  if (prevGray) { try { prevGray.delete(); } catch (_) {} prevGray = null; }
  edgeAnchors = [];
  anchorTrackStates.clear();
  const c = (window as any).__arCorners;
  if (c) { try { c.delete(); } catch (_) {} (window as any).__arCorners = null; }
}

export function startVision(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
  const cv = (window as any).cv;
  if (!cv) return;

  resetVisionState();
  const myLoopId = currentLoopId;
  const ctx = canvas.getContext("2d")!;
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  setFocalLength(canvas.width);

  const temp = document.createElement("canvas");
  temp.width = canvas.width;
  temp.height = canvas.height;
  const tctx = temp.getContext("2d")!;

  function loop() {
    if (currentLoopId !== myLoopId) return;
    if (video.readyState < 2 || video.videoWidth === 0) { requestAnimationFrame(loop); return; }

    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      temp.width = canvas.width;
      temp.height = canvas.height;
      setFocalLength(canvas.width);
      if (prevGray) { try { prevGray.delete(); } catch(_){} prevGray = null; }
    }

    const W = canvas.width;
    const H = canvas.height;
    const imu = getIMUDelta(W, H);
    const imuMag = imu ? Math.hypot(imu.dx, imu.dy) : 0;
    const phoneIsStill = imuMag < STILL_THRESHOLD;

    try {
      tctx.drawImage(video, 0, 0, W, H);
      const src = cv.imread(temp);
      const currGray = new cv.Mat();
      cv.cvtColor(src, currGray, cv.COLOR_RGBA2GRAY);

      // Detect corners every frame
      const newCorners = new cv.Mat();
      cv.goodFeaturesToTrack(currGray, newCorners, 300, 0.01, 5);
      const oldCorners = (window as any).__arCorners;
      if (oldCorners) { try { oldCorners.delete(); } catch(_){} }
      ;(window as any).__arCorners = newCorners;

      // Global fallback flow (used when per-anchor flow fails)
      let globalDx = 0, globalDy = 0, globalValid = false;
      if (prevGray && prevGray.cols === currGray.cols && prevGray.rows === currGray.rows && newCorners.rows > 0) {
        const g = computeFlow(cv, prevGray, currGray, newCorners, 35, 5);
        if (g && g.consistent) {
          globalDx = g.dx; globalDy = g.dy; globalValid = true;
        }
      }

      // Decide final fallback motion for this frame
      // Priority: consistent global flow + IMU > IMU only > nothing (freeze)
      let finalDx = 0, finalDy = 0;
      if (globalValid && imu) {
        finalDx = globalDx * 0.6 + imu.dx * 0.4;
        finalDy = globalDy * 0.6 + imu.dy * 0.4;
      } else if (imu) {
        // IMU only — trust it fully when optical flow is bad
        finalDx = imu.dx;
        finalDy = imu.dy;
      } else if (globalValid) {
        finalDx = globalDx;
        finalDy = globalDy;
      }
      // else finalDx/finalDy stay 0 — freeze is better than random drift

      // ── Per-anchor tracking ─────────────────────────────────────────────
      if (prevGray && prevGray.cols === currGray.cols && prevGray.rows === currGray.rows) {
        for (const a of getAnchors()) {
          // Ensure track state exists for this anchor
          if (!anchorTrackStates.has(a.id)) {
            anchorTrackStates.set(a.id, {
              anchorId: a.id,
              trackPoints: [],
              badFrames: 0,
              frozen: false,
            });
          }
          const state = anchorTrackStates.get(a.id)!;

          // Re-latch when phone is still OR track points ran dry
          if (phoneIsStill || state.trackPoints.length < 3) {
            state.trackPoints = pickNearbyCorners(newCorners, [{ wx: a.wx, wy: a.wy }], 60, 4);
            state.badFrames = 0;
            state.frozen = false;
          }

          // If frozen and phone is still moving, just use IMU to keep up
          if (state.frozen) {
            if (imu) { a.wx += imu.dx; a.wy += imu.dy; }
            continue;
          }

          if (state.trackPoints.length >= 3) {
            const local = computeFlow(cv, prevGray, currGray, state.trackPoints, 35, 5);

            if (local && local.consistent && local.count >= 2) {
              // Good flow — blend with IMU
              const dx = imu ? local.dx * 0.65 + imu.dx * 0.35 : local.dx;
              const dy = imu ? local.dy * 0.65 + imu.dy * 0.35 : local.dy;
              a.wx += dx;
              a.wy += dy;
              state.trackPoints = local.nextPoints;
              state.badFrames = 0;
            } else {
              // Bad flow frame — use fallback, increment bad counter
              a.wx += finalDx;
              a.wy += finalDy;
              state.trackPoints = [];
              state.badFrames++;

              if (state.badFrames >= MAX_BAD_FRAMES) {
                // Too many bad frames in a row — freeze until phone is still
                state.frozen = true;
              }
            }
          } else {
            // No track points at all — use fallback
            a.wx += finalDx;
            a.wy += finalDy;
          }
        }
      }

      // Unfreeze anchors whose state is no longer in getAnchors (cleanup)
      for (const [id] of anchorTrackStates) {
        if (!getAnchors().find(a => a.id === id)) anchorTrackStates.delete(id);
      }

      // Edge detection for visual dots
      const blur = new cv.Mat();
      cv.GaussianBlur(currGray, blur, new cv.Size(5, 5), 0);
      const edges = new cv.Mat();
      cv.Canny(blur, edges, 60, 160);
      extractEdgeAnchors(edges);
      blur.delete(); edges.delete();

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

// ─── Optical flow — now returns a consistency flag ────────────────────────────
// consistent = true means the tracked points broadly agreed on the same motion.
// If half the points say "moved right 10px" and half say "moved left 80px",
// something is wrong — we reject the whole result.
function computeFlow(
  cv: any, prevGray: any, currGray: any,
  points: any[] | any,
  winSize: number, levels: number
): { dx: number; dy: number; count: number; consistent: boolean; nextPoints: { x: number; y: number }[] } | null {
  let prevPts: any;
  let isMat = false;

  if (points && typeof points.rows !== "undefined") {
    if (points.rows === 0) return null;
    prevPts = points; isMat = true;
  } else {
    if (!points || points.length === 0) return null;
    const ptData: number[] = [];
    for (const p of points) ptData.push(p.x, p.y);
    prevPts = cv.matFromArray(ptData.length / 2, 1, cv.CV_32FC2, ptData);
  }

  const nextPts = new cv.Mat();
  const status = new cv.Mat();
  const err = new cv.Mat();

  try {
    cv.calcOpticalFlowPyrLK(prevGray, currGray, prevPts, nextPts, status, err,
      new cv.Size(winSize, winSize), levels);

    const deltas: { dx: number; dy: number }[] = [];
    const nextPoints: { x: number; y: number }[] = [];

    for (let i = 0; i < status.rows; i++) {
      if (status.data[i] !== 1) continue;
      const px = isMat ? prevPts.data32F[i * 2] : points[i]?.x ?? 0;
      const py = isMat ? prevPts.data32F[i * 2 + 1] : points[i]?.y ?? 0;
      const nx = nextPts.data32F[i * 2];
      const ny = nextPts.data32F[i * 2 + 1];
      const dx = nx - px;
      const dy = ny - py;
      // Reject obviously wild points (> 120px jump between frames)
      if (Math.abs(dx) > 120 || Math.abs(dy) > 120) continue;
      deltas.push({ dx, dy });
      nextPoints.push({ x: nx, y: ny });
    }

    if (deltas.length === 0) return null;

    const mdx = median(deltas.map(d => d.dx));
    const mdy = median(deltas.map(d => d.dy));

    // Consistency check: compute MAD (median absolute deviation) of deltas.
    // High MAD means points disagree wildly — reject the result.
    const madX = median(deltas.map(d => Math.abs(d.dx - mdx)));
    const madY = median(deltas.map(d => Math.abs(d.dy - mdy)));
    const consistent = madX < 12 && madY < 12;

    return {
      dx: mdx,
      dy: mdy,
      count: deltas.length,
      consistent,
      nextPoints,
    };
  } finally {
    if (!isMat) prevPts.delete();
    nextPts.delete(); status.delete(); err.delete();
  }
}

function pickNearbyCorners(
  corners: any, pts: { wx: number; wy: number }[], radius: number, minCount: number
): { x: number; y: number }[] {
  if (!corners || corners.rows === 0) return [];
  const result: { x: number; y: number }[] = [];
  const r2 = radius * radius;
  for (let i = 0; i < corners.rows; i++) {
    const cx = corners.data32F[i * 2];
    const cy = corners.data32F[i * 2 + 1];
    for (const p of pts) {
      const dx = cx - p.wx; const dy = cy - p.wy;
      if (dx * dx + dy * dy < r2) { result.push({ x: cx, y: cy }); break; }
    }
  }
  if (result.length < minCount && radius < 300)
    return pickNearbyCorners(corners, pts, radius * 1.5, minCount);
  return result;
}

function median(arr: number[]): number {
  if (arr.length === 0) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1] + s[mid]) / 2 : s[mid];
}

function extractEdgeAnchors(edges: any) {
  const w = edges.cols; const h = edges.rows; const e = edges.data; const step = 14;
  const newAnchors: EdgeAnchor[] = [];
  for (let y = 0; y < h; y += step)
    for (let x = 0; x < w; x += step)
      if (e[y * w + x] !== 0) newAnchors.push({ x, y, life: 8 });
  edgeAnchors = mergeEdgeAnchors(edgeAnchors, newAnchors);
}

function mergeEdgeAnchors(oldA: EdgeAnchor[], newA: EdgeAnchor[]): EdgeAnchor[] {
  const merged: EdgeAnchor[] = [];
  for (const n of newA) {
    let best: EdgeAnchor | null = null; let bestDist = 22;
    for (const o of oldA) { const d = Math.hypot(o.x - n.x, o.y - n.y); if (d < bestDist) { bestDist = d; best = o; } }
    merged.push(best ? { x: best.x * 0.75 + n.x * 0.25, y: best.y * 0.75 + n.y * 0.25, life: 12 } : n);
  }
  for (const o of oldA) { o.life--; if (o.life > 0) merged.push(o); }
  return merged.slice(0, 300);
}

function drawEdgeAnchors(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "rgba(0,255,255,0.4)";
  for (const a of edgeAnchors) { ctx.beginPath(); ctx.arc(a.x, a.y, 2, 0, Math.PI * 2); ctx.fill(); }
}

function drawUserAnchors(ctx: CanvasRenderingContext2D, w: number, h: number) {
  for (const a of getAnchors()) {
    if (a.wx < -60 || a.wx > w + 60 || a.wy < -60 || a.wy > h + 60) continue;
    ctx.strokeStyle = "rgba(255,220,0,0.2)";
    ctx.lineWidth = 1;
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
  const active = getActiveWire();
  if (active) allWires.push(active);

  for (const wire of allWires) {
    const pts = getWireWorldPoints(wire);
    if (pts.length < 2) continue;
    if (!pts.some(p => p.wx > -60 && p.wx < w + 60 && p.wy > -60 && p.wy < h + 60)) continue;

    ctx.strokeStyle = wire.color;
    ctx.lineWidth = 4;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = wire.color; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(pts[0].wx, pts[0].wy);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].wx, pts[i].wy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    if (wire.label) {
      const mid = pts[Math.floor(pts.length / 2)];
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(wire.label, mid.wx + 9, mid.wy - 7);
      ctx.fillStyle = wire.color;
      ctx.fillText(wire.label, mid.wx + 8, mid.wy - 8);
    }
  }
}