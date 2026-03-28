// wires.ts — Checkpoint E+F: labels + anchor-relative export/import

export type WirePoint = { wx: number; wy: number };

export type Wire = {
  id: string;
  points: WirePoint[];
  color: string;
  label: string;
  trackPoints: { x: number; y: number }[];
};

// Relative wire for export (points stored as offsets from reference anchor)
export type RelativeWire = {
  id: string;
  points: { rx: number; ry: number }[]; // relative to reference anchor
  color: string;
  label: string;
};

export type ExportedSession = {
  version: 2;
  exportedAt: string;
  label: string; // user-given name e.g. "Living Room AC Wall"
  referenceAnchorIndex: number; // which anchor was chosen as origin
  wires: RelativeWire[];
  anchors: { rx: number; ry: number; label: string }[]; // also relative
};

let wires: Wire[] = [];
let activeWire: Wire | null = null;
const WIRE_COLORS = ["#FF3B30", "#FF9500", "#34C759", "#007AFF", "#AF52DE"];
let colorIndex = 0;

function makeId() { return Math.random().toString(36).slice(2, 9); }

export function startWire(wx: number, wy: number) {
  activeWire = {
    id: makeId(),
    points: [{ wx, wy }],
    color: WIRE_COLORS[colorIndex % WIRE_COLORS.length],
    label: "",
    trackPoints: [],
  };
  colorIndex++;
}

export function extendWire(wx: number, wy: number) {
  if (!activeWire) return;
  const last = activeWire.points[activeWire.points.length - 1];
  if (Math.hypot(wx - last.wx, wy - last.wy) > 4)
    activeWire.points.push({ wx, wy });
}

export function endWire() {
  if (!activeWire) return;
  if (activeWire.points.length > 3) {
    activeWire.trackPoints = pickNearbyCornersFromMat(activeWire.points, 80, 8);
    wires.push(activeWire);
  }
  activeWire = null;
}

export function getWires(): Wire[] { return wires; }
export function getActiveWire(): Wire | null { return activeWire; }
export function clearWires() { wires = []; activeWire = null; colorIndex = 0; }
export function undoLastWire() { wires.pop(); }
export function setWireLabel(id: string, label: string) {
  const w = wires.find(w => w.id === id);
  if (w) w.label = label;
}
export function setWireColor(id: string, color: string) {
  const w = wires.find(w => w.id === id);
  if (w) w.color = color;
}
export function applyShiftToWire(wire: Wire, dx: number, dy: number) {
  for (const pt of wire.points) { pt.wx += dx; pt.wy += dy; }
}

// ─── Export ───────────────────────────────────────────────────────────────────

/**
 * Export session relative to a chosen reference anchor (e.g. the AC plug).
 * All wire/anchor positions stored as offsets from that anchor.
 * On import, user re-taps the same physical point to restore everything.
 */
export function exportSession(
  anchors: { wx: number; wy: number; label: string }[],
  referenceAnchorIndex: number,
  sessionLabel: string
): string {
  const ref = anchors[referenceAnchorIndex];
  if (!ref) throw new Error("Invalid reference anchor index");

  const data: ExportedSession = {
    version: 2,
    exportedAt: new Date().toISOString(),
    label: sessionLabel,
    referenceAnchorIndex,
    wires: wires.map(w => ({
      id: w.id,
      color: w.color,
      label: w.label,
      points: w.points.map(p => ({
        rx: p.wx - ref.wx,
        ry: p.wy - ref.wy,
      })),
    })),
    anchors: anchors.map(a => ({
      rx: a.wx - ref.wx,
      ry: a.wy - ref.wy,
      label: a.label,
    })),
  };

  return JSON.stringify(data, null, 2);
}

// ─── Import ───────────────────────────────────────────────────────────────────

/**
 * Import a session. Returns relative data — caller must call restoreSession()
 * once the user taps the reference anchor point on screen.
 */
export function parseImportedSession(json: string): ExportedSession | null {
  try {
    const data = JSON.parse(json);
    if (data.version !== 2) throw new Error("Unknown version");
    return data as ExportedSession;
  } catch (e) {
    console.error("Import parse failed:", e);
    return null;
  }
}

/**
 * Restore session given the screen position where the user tapped
 * the reference anchor (e.g. the AC plug).
 * This is the "re-localization tap".
 */
export function restoreSession(
  session: ExportedSession,
  refTapX: number, // screen x where user tapped the reference point
  refTapY: number  // screen y where user tapped the reference point
): { anchors: { wx: number; wy: number; label: string }[] } {
  // Restore wires: absolute position = ref tap + relative offset
  wires = session.wires.map(w => ({
    id: w.id,
    color: w.color,
    label: w.label,
    points: w.points.map(p => ({
      wx: refTapX + p.rx,
      wy: refTapY + p.ry,
    })),
    trackPoints: [], // vision loop re-latches automatically
  }));

  colorIndex = wires.length;

  // Restore anchors the same way
  const anchors = session.anchors.map(a => ({
    wx: refTapX + a.rx,
    wy: refTapY + a.ry,
    label: a.label,
  }));

  return { anchors };
}

// ─── Corner picking ───────────────────────────────────────────────────────────
function pickNearbyCornersFromMat(
  pts: WirePoint[], radius: number, minCount: number
): { x: number; y: number }[] {
  const corners = (window as any).__arCorners;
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
    return pickNearbyCornersFromMat(pts, radius * 1.5, minCount);
  return result;
}