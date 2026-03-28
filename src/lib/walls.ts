// walls.ts — groups edge anchors into wall line segments

export type WallSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

let wallSegments: WallSegment[] = [];

/**
 * Given a flat list of edge anchor points, cluster them into
 * horizontal/vertical line segments that represent walls.
 * Uses a simple row/column bucketing approach — no heavy RANSAC needed.
 */
export function updateWalls(
  anchors: { x: number; y: number }[],
  canvasWidth: number,
  canvasHeight: number
): void {
  const segments: WallSegment[] = [];

  // --- Horizontal wall detection ---
  // Bucket anchors by row (within tolerance bands)
  const BAND = 18; // px height of each band
  const hBuckets = new Map<number, number[]>(); // band -> x values

  for (const a of anchors) {
    const band = Math.floor(a.y / BAND);
    if (!hBuckets.has(band)) hBuckets.set(band, []);
    hBuckets.get(band)!.push(a.x);
  }

  for (const [band, xs] of hBuckets) {
    if (xs.length < 4) continue; // need enough points to be a real wall
    xs.sort((a, b) => a - b);
    // Find runs of x values close together
    const runs = groupRuns(xs, 40);
    for (const run of runs) {
      if (run[run.length - 1] - run[0] < 60) continue; // too short
      const y = (band + 0.5) * BAND;
      segments.push({ x1: run[0], y1: y, x2: run[run.length - 1], y2: y });
    }
  }

  // --- Vertical wall detection ---
  const vBuckets = new Map<number, number[]>(); // band -> y values

  for (const a of anchors) {
    const band = Math.floor(a.x / BAND);
    if (!vBuckets.has(band)) vBuckets.set(band, []);
    vBuckets.get(band)!.push(a.y);
  }

  for (const [band, ys] of vBuckets) {
    if (ys.length < 4) continue;
    ys.sort((a, b) => a - b);
    const runs = groupRuns(ys, 40);
    for (const run of runs) {
      if (run[run.length - 1] - run[0] < 60) continue;
      const x = (band + 0.5) * BAND;
      segments.push({ x1: x, y1: run[0], x2: x, y2: run[run.length - 1] });
    }
  }

  wallSegments = segments.slice(0, 80); // cap for performance
}

/** Group sorted values into runs where consecutive values are within gap */
function groupRuns(sorted: number[], gap: number): number[][] {
  const runs: number[][] = [];
  let current: number[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] <= gap) {
      current.push(sorted[i]);
    } else {
      runs.push(current);
      current = [sorted[i]];
    }
  }
  runs.push(current);
  return runs;
}

export function getWallSegments(): WallSegment[] {
  return wallSegments;
}

/**
 * Snap a point to the nearest wall segment within snapDist pixels.
 * Returns the snapped point, or original if nothing close.
 */
export function snapToWall(
  x: number,
  y: number,
  snapDist = 20
): { x: number; y: number } {
  let best = { x, y };
  let bestDist = snapDist;

  for (const seg of wallSegments) {
    const snapped = closestPointOnSegment(x, y, seg);
    const d = Math.hypot(snapped.x - x, snapped.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = snapped;
    }
  }

  return best;
}

function closestPointOnSegment(
  px: number,
  py: number,
  seg: WallSegment
): { x: number; y: number } {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return { x: seg.x1, y: seg.y1 };

  const t = Math.max(0, Math.min(1, ((px - seg.x1) * dx + (py - seg.y1) * dy) / lenSq));
  return { x: seg.x1 + t * dx, y: seg.y1 + t * dy };
}