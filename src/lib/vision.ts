// vision.ts — stable tracking with IMU fusion + re-latching + out-of-frame hiding

import { getAnchors, applyWorldShift as shiftAnchors } from "./anchors";
import { getWires, getActiveWire, applyShiftToWire } from "./wires";
import { getIMUDelta, setFocalLength } from "./imu";

type EdgeAnchor = { x: number; y: number; life: number };
let edgeAnchors: EdgeAnchor[] = [];
let prevGray: any = null;
let currentLoopId = 0;

export function resetVisionState() {
  currentLoopId++;
  if (prevGray) { try { prevGray.delete(); } catch (_) {} prevGray = null; }
  edgeAnchors = [];
  const c = (window as any).__arCorners;
  if (c) { try { c.delete(); } catch (_) {} (window as any).__arCorners = null; }
  ;(window as any).__globalDx = 0;
  ;(window as any).__globalDy = 0;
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

    try {
      tctx.drawImage(video, 0, 0, W, H);
      const src = cv.imread(temp);
      const currGray = new cv.Mat();
      cv.cvtColor(src, currGray, cv.COLOR_RGBA2GRAY);

      // Detect corners every frame for tracking + re-latching
      const newCorners = new cv.Mat();
      cv.goodFeaturesToTrack(currGray, newCorners, 200, 0.01, 5);
      const oldCorners = (window as any).__arCorners;
      if (oldCorners) { try { oldCorners.delete(); } catch(_){} }
      ;(window as any).__arCorners = newCorners;

      // Global optical flow for fallback motion
      let globalDx = 0, globalDy = 0, globalValid = false;
      if (prevGray && prevGray.cols === currGray.cols && prevGray.rows === currGray.rows && newCorners.rows > 0) {
        const g = computeFlow(cv, prevGray, currGray, newCorners, 15, 2);
        if (g) { globalDx = g.dx; globalDy = g.dy; globalValid = true; }
      }

      // Fused motion = optical flow + IMU
      let finalDx = 0, finalDy = 0;
      if (imu && globalValid) {
        finalDx = globalDx * 0.7 + imu.dx * 0.3;
        finalDy = globalDy * 0.7 + imu.dy * 0.3;
      } else if (globalValid) {
        finalDx = globalDx; finalDy = globalDy;
      } else if (imu) {
        finalDx = imu.dx; finalDy = imu.dy;
      }

      // Per-wire tracking
      if (prevGray && prevGray.cols === currGray.cols && prevGray.rows === currGray.rows) {
        for (const wire of getWires()) {
          const visible = isAnyPointVisible(wire.points, W, H);

          if (!visible) {
            // Out of frame: extrapolate with fused motion
            applyShiftToWire(wire, finalDx, finalDy);
            wire.trackPoints = [];
            continue;
          }

          if (!wire.trackPoints || wire.trackPoints.length < 3) {
            // Re-latch to nearby corners
            wire.trackPoints = pickNearbyCorners(newCorners, wire.points, 80, 8);
            applyShiftToWire(wire, finalDx, finalDy);
            continue;
          }

          // Local optical flow for this wire
          const local = computeFlow(cv, prevGray, currGray, wire.trackPoints, 25, 4);
          if (local && local.count >= 2) {
            const dx = imu ? local.dx * 0.7 + imu.dx * 0.3 : local.dx;
            const dy = imu ? local.dy * 0.7 + imu.dy * 0.3 : local.dy;
            applyShiftToWire(wire, dx, dy);
            wire.trackPoints = local.nextPoints;
          } else {
            applyShiftToWire(wire, finalDx, finalDy);
            wire.trackPoints = [];
          }

          // Re-latch if trackPoints ran low
          if (!wire.trackPoints || wire.trackPoints.length < 3) {
            wire.trackPoints = pickNearbyCorners(newCorners, wire.points, 80, 8);
          }
        }

        // Track user anchors — per-anchor local flow
        for (const a of getAnchors()) {
          const nearby = pickNearbyCorners(newCorners, [{ wx: a.wx, wy: a.wy }], 50, 3);
          if (nearby.length >= 3) {
            const local = computeFlow(cv, prevGray, currGray, nearby, 25, 4);
            if (local && local.count >= 2) {
              const dx = imu ? local.dx * 0.7 + imu.dx * 0.3 : local.dx;
              const dy = imu ? local.dy * 0.7 + imu.dy * 0.3 : local.dy;
              shiftAnchors(dx, dy);
              continue;
            }
          }
          shiftAnchors(finalDx, finalDy);
        }
      }

      // Edge detection for visual dots
      const blur = new cv.Mat();
      cv.GaussianBlur(currGray, blur, new cv.Size(5, 5), 0);
      const edges = new cv.Mat();
      cv.Canny(blur, edges, 60, 160);
      extractEdgeAnchors(edges);
      blur.delete(); edges.delete();

      // Render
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

// ─── Optical flow — unified function for both global and local ─────────────────
function computeFlow(
  cv: any, prevGray: any, currGray: any,
  points: any[] | any, // cv.Mat or array of {x,y}
  winSize: number, levels: number
): { dx: number; dy: number; count: number; nextPoints: { x: number; y: number }[] } | null {
  let prevPts: any;
  let isMat = false;

  if (points && typeof points.rows !== "undefined") {
    // It's a cv.Mat already
    if (points.rows === 0) return null;
    prevPts = points;
    isMat = true;
  } else {
    // It's an array of {x, y}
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
      if (Math.abs(dx) > 50 || Math.abs(dy) > 50) continue;
      deltas.push({ dx, dy });
      nextPoints.push({ x: nx, y: ny });
    }

    if (deltas.length === 0) return null;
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

function isAnyPointVisible(pts: { wx: number; wy: number }[], w: number, h: number, margin = 60): boolean {
  return pts.some(p => p.wx > -margin && p.wx < w + margin && p.wy > -margin && p.wy < h + margin);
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
    if (!isAnyPointVisible([{ wx: a.wx, wy: a.wy }], w, h)) continue;
    // Large tap target ring (invisible but drawn for clarity)
    ctx.strokeStyle = "rgba(255,220,0,0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 22, 0, Math.PI * 2); ctx.stroke();
    // Outer glow
    ctx.fillStyle = "rgba(255,220,0,0.25)";
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 14, 0, Math.PI * 2); ctx.fill();
    // Inner dot
    ctx.fillStyle = "yellow";
    ctx.beginPath(); ctx.arc(a.wx, a.wy, 7, 0, Math.PI * 2); ctx.fill();
    // Label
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
    if (wire.points.length < 2 || !isAnyPointVisible(wire.points, w, h)) continue;

    ctx.strokeStyle = wire.color;
    ctx.lineWidth = 4;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = wire.color; ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(wire.points[0].wx, wire.points[0].wy);
    for (let i = 1; i < wire.points.length; i++)
      ctx.lineTo(wire.points[i].wx, wire.points[i].wy);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Wire label at midpoint
    if (wire.label) {
      const mid = wire.points[Math.floor(wire.points.length / 2)];
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(wire.label, mid.wx + 9, mid.wy - 7);
      ctx.fillStyle = wire.color;
      ctx.fillText(wire.label, mid.wx + 8, mid.wy - 8);
    }
  }
}