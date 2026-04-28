// wires.ts

import { getAnchors, getNearestAnchor } from "./anchors";

export type RelPoint = { rx: number; ry: number };

export type Wire = {
  id: string;
  ownerAnchorId: string;
  relPoints: RelPoint[];
  color: string;
  label: string;
  trackPoints: { x: number; y: number }[];
};

export type RelativeWire = {
  id: string;
  points: { rx: number; ry: number }[];
  color: string;
  label: string;
};

export type ExportedSession = {
  version: 2;
  exportedAt: string;
  label: string;
  referenceAnchorIndex: number;
  wires: RelativeWire[];
  anchors: { rx: number; ry: number; label: string }[];
};

let wires: Wire[] = [];
let activeWire: Wire | null = null;

const WIRE_COLORS = ["#FF3B30", "#FF9500", "#34C759", "#007AFF", "#AF52DE"];
let colorIndex = 0;

function makeId() { return Math.random().toString(36).slice(2, 9); }

export function startWire(wx: number, wy: number): boolean {
  const nearest = getNearestAnchor(wx, wy);
  if (!nearest) return false;

  const ownerWx = nearest.anchor.wx;
  const ownerWy = nearest.anchor.wy;

  activeWire = {
    id: makeId(),
    ownerAnchorId: nearest.anchor.id,
    relPoints: [{ rx: wx - ownerWx, ry: wy - ownerWy }],
    color: WIRE_COLORS[colorIndex % WIRE_COLORS.length],
    label: "",
    trackPoints: [],
  };
  colorIndex++;
  return true;
}

export function extendWire(wx: number, wy: number) {
  if (!activeWire) return;

  // Re-read the owner anchor's CURRENT tracked position.
  // The anchor moves every frame via vision.ts, so using a stale
  // snapshot from startWire() would bake in any drift that occurred
  // during the draw stroke.
  const owner = getAnchors().find(a => a.id === activeWire!.ownerAnchorId);
  if (!owner) return;

  const last = activeWire.relPoints[activeWire.relPoints.length - 1];
  const rx = wx - owner.wx;
  const ry = wy - owner.wy;
  if (Math.hypot(rx - last.rx, ry - last.ry) > 4)
    activeWire.relPoints.push({ rx, ry });
}

export function endWire() {
  if (!activeWire) return;
  if (activeWire.relPoints.length > 3) wires.push(activeWire);
  activeWire = null;
}

export function getWireWorldPoints(wire: Wire): { wx: number; wy: number }[] {
  const anchors = getAnchors();
  const owner = anchors.find(a => a.id === wire.ownerAnchorId);
  if (!owner) return [];
  return wire.relPoints.map(p => ({
    wx: owner.wx + p.rx,
    wy: owner.wy + p.ry,
  }));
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

export function applyShiftToWire(_wire: Wire, _dx: number, _dy: number) {}

// Add this export after applyShiftToWire:

// NEW: apply a vector transform to all relPoints in all wires.
// Vectors transform differently from points — no translation, only rotation.
// Used by vision.ts when screen orientation changes.
export function transformWireRelPoints(fn: (rx: number, ry: number) => { rx: number; ry: number }) {
  for (const wire of wires) {
    wire.relPoints = wire.relPoints.map(p => fn(p.rx, p.ry));
  }
  // Also transform any in-progress wire
  if (activeWire) {
    activeWire.relPoints = activeWire.relPoints.map(p => fn(p.rx, p.ry));
  }
}

// ─── Export ───────────────────────────────────────────────────────────────────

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
    wires: wires.map(w => {
      const worldPoints = getWireWorldPoints(w);
      return {
        id: w.id,
        color: w.color,
        label: w.label,
        points: worldPoints.map(p => ({
          rx: p.wx - ref.wx,
          ry: p.wy - ref.wy,
        })),
      };
    }),
    anchors: anchors.map(a => ({
      rx: a.wx - ref.wx,
      ry: a.wy - ref.wy,
      label: a.label,
    })),
  };

  return JSON.stringify(data, null, 2);
}

// ─── Import ───────────────────────────────────────────────────────────────────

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

export function restoreSession(
  session: ExportedSession,
  refTapX: number,
  refTapY: number
): { anchors: { wx: number; wy: number; label: string; id: string }[] } {
  const anchors = session.anchors.map(a => ({
    id: makeId(),
    wx: refTapX + a.rx,
    wy: refTapY + a.ry,
    label: a.label,
  }));

  wires = session.wires.map(w => {
    const ownerAnchor = anchors[session.referenceAnchorIndex] ?? anchors[0];
    return {
      id: w.id,
      ownerAnchorId: ownerAnchor.id,
      color: w.color,
      label: w.label,
      relPoints: w.points.map(p => ({
        rx: (refTapX + p.rx) - ownerAnchor.wx,
        ry: (refTapY + p.ry) - ownerAnchor.wy,
      })),
      trackPoints: [],
    };
  });

  colorIndex = wires.length;
  return { anchors };
}