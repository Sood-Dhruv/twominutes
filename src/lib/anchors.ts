// anchors.ts

export type UserAnchor = {
  wx: number;
  wy: number;
  label: string;
  id: string;
  trackPoints?: { x: number; y: number }[];
};

let userAnchors: UserAnchor[] = [];

function makeId() { return Math.random().toString(36).slice(2, 9); }

export function addAnchor(wx: number, wy: number, label = ""): UserAnchor {
  const a: UserAnchor = { wx, wy, label, id: makeId() };
  userAnchors.push(a);
  return a;
}

export function getAnchors(): UserAnchor[] { return userAnchors; }

export function setAnchorLabel(index: number, label: string) {
  if (userAnchors[index]) userAnchors[index].label = label;
}

export function clearAnchors() { userAnchors = []; }

export function setAnchors(anchors: UserAnchor[]) { userAnchors = anchors; }

export function applyWorldShift(dx: number, dy: number) {
  for (const a of userAnchors) { a.wx += dx; a.wy += dy; }
}

// NEW: apply an arbitrary point transform to all anchor world positions.
// Used by vision.ts when the screen orientation changes.
export function transformAnchorPositions(fn: (wx: number, wy: number) => { wx: number; wy: number }) {
  for (const a of userAnchors) {
    const t = fn(a.wx, a.wy);
    a.wx = t.wx;
    a.wy = t.wy;
    a.trackPoints = []; // force relatch after rotation — old track points are in stale coordinate space
  }
}

export function getNearestAnchor(
  wx: number, wy: number
): { anchor: UserAnchor; index: number } | null {
  if (userAnchors.length === 0) return null;
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < userAnchors.length; i++) {
    const d = Math.hypot(userAnchors[i].wx - wx, userAnchors[i].wy - wy);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return { anchor: userAnchors[best], index: best };
}