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
const LK_WIN    = 21;   // larger window → more robust to fast tilt
const LK_LEVELS = 3;    // more pyramid levels → handles faster motion
const MAX_DISP  = 60;   // allow larger per-frame displacements

// How many corners we want around each anchor at all times
const TARGET_TRACK_POINTS = 12;
// Initial search radius when anchor is first placed — wide so we grab
// corners in ALL directions, not just whatever is directly under the tap
const INITIAL_LATCH_RADIUS = 120;
// Ongoing re-latch radius — slightly smaller but still omnidirectional
const RELATCH_RADIUS = 80;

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
  canvas.width  = video.videoWidth;
  canvas.height = video.videoHeight;
  setFocalLength(canvas.width);

  const temp  = document.createElement("canvas");
  temp.width  = canvas.width;
  temp.height = canvas.height;
  const tctx  = temp.getContext("2d")!;

  function loop() {
    if (currentLoopId !== myLoopId) return;
    if (video.readyState < 2 || video.videoWidth === 0) { requestAnimationFrame(loop); return; }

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

      // Detect corners — use higher maxCorners so anchors in all parts of
      // the frame have a good pool to pick from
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

      // Fuse global flow with IMU — IMU weight capped low so optical flow
      // stays the primary signal and doesn't accumulate IMU drift
      let finalDx = 0, finalDy = 0;
      if (imu && globalValid) {
        const imuW = Math.min(0.25, 0.05 + (1 - imu.confidence) * 0.20);
        finalDx = globalDx * (1 - imuW) + imu.dx * imuW;
        finalDy = globalDy * (1 - imuW) + imu.dy * imuW;
      } else if (globalValid) {
        finalDx = globalDx; finalDy = globalDy;
      } else if (imu) {
        finalDx = imu.dx * 0.5; finalDy = imu.dy * 0.5; // half-weight IMU-only
      }

      // ── Per-anchor tracking ────────────────────────────────────────────
      if (prevGray && prevGray.cols === currGray.cols) {
        const anchors = getAnchors();

        for (const a of anchors) {
          // KEY FIX: always try to top-up track points to TARGET_TRACK_POINTS.
          // Previously we only re-latched when count < 3, which meant the
          // initial direction bias persisted forever. Now we keep refreshing
          // with new corners from all directions every frame.
          if (!a.trackPoints || a.trackPoints.length < TARGET_TRACK_POINTS) {
            const radius = (!a.trackPoints || a.trackPoints.length === 0)
              ? INITIAL_LATCH_RADIUS   // first time: cast wide net
              : RELATCH_RADIUS;        // top-up: normal radius
            const fresh = pickNearbyCorners(
              newCorners,
              [{ wx: a.wx, wy: a.wy }],
              radius,
              TARGET_TRACK_POINTS
            );
            // Merge existing surviving points with fresh ones, deduplicate
            const existing = a.trackPoints ?? [];
            a.trackPoints = mergeTrackPoints(existing, fresh, TARGET_TRACK_POINTS);
          }

          const nearby = a.trackPoints;

          if (nearby.length >= 3) {
            const local = computeFlow(cv, prevGray, currGray, nearby, LK_WIN, LK_LEVELS);
            if (local && local.count >= 2) {
              // Low IMU weight — optical flow leads, IMU only steadies it
              const imuW = imu ? Math.min(0.25, 0.05 + (1 - imu.confidence) * 0.20) : 0;
              const dx = imu ? local.dx * (1 - imuW) + imu.dx * imuW : local.dx;
              const dy = imu ? local.dy * (1 - imuW) + imu.dy * imuW : local.dy;
              a.wx += dx;
              a.wy += dy;
              // Keep the surviving tracked points for next frame,
              // then top-up next iteration if count fell
              a.trackPoints = local.nextPoints;
            } else {
              // Flow failed — fall back to global
              a.wx += finalDx;
              a.wy += finalDy;
              a.trackPoints = []; // force full re-latch next frame
            }
          } else {
            // Not enough points — use global and re-latch next frame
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

/**
 * Pick corners within radius of any of the given points.
 * Does NOT expand radius on failure — caller decides whether to retry.
 */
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

/**
 * Merge existing track points with fresh ones, avoiding duplicates,
 * capped at maxCount.
 */
function mergeTrackPoints(
  existing: { x: number; y: number }[],
  fresh: { x: number; y: number }[],
  maxCount: number
): { x: number; y: number }[] {
  const merged = [...existing];
  for (const f of fresh) {
    if (merged.length >= maxCount) break;
    // Skip if too close to an existing point (dedup within 8px)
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