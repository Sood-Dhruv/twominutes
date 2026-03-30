// wires.ts

import { getAnchors, getNearestAnchor } from "./anchors";

export type RelPoint = { rx: number; ry: number };

export type Wire = {
  id: string;
  ownerAnchorId: string;
  relPoints: RelPoint[];       // offsets from owner anchor, set at draw time
  color: string;
  label: string;
  trackPoints: { x: number; y: number }[]; // kept for type compat, unused now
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
let activeOwnerWx = 0;
let activeOwnerWy = 0;

const WIRE_COLORS = ["#FF3B30", "#FF9500", "#34C759", "#007AFF", "#AF52DE"];
let colorIndex = 0;

function makeId() { return Math.random().toString(36).slice(2, 9); }

/**
 * Start drawing a wire. Returns false if no anchor exists yet.
 */
export function startWire(wx: number, wy: number): boolean {
  const nearest = getNearestAnchor(wx, wy);
  if (!nearest) return false;  // block draw — caller shows hint

  activeOwnerWx = nearest.anchor.wx;
  activeOwnerWy = nearest.anchor.wy;

  activeWire = {
    id: makeId(),
    ownerAnchorId: nearest.anchor.id,
    relPoints: [{ rx: wx - activeOwnerWx, ry: wy - activeOwnerWy }],
    color: WIRE_COLORS[colorIndex % WIRE_COLORS.length],
    label: "",
    trackPoints: [],
  };
  colorIndex++;
  return true;
}

export function extendWire(wx: number, wy: number) {
  if (!activeWire) return;
  const last = activeWire.relPoints[activeWire.relPoints.length - 1];
  const rx = wx - activeOwnerWx;
  const ry = wy - activeOwnerWy;
  if (Math.hypot(rx - last.rx, ry - last.ry) > 4)
    activeWire.relPoints.push({ rx, ry });
}

export function endWire() {
  if (!activeWire) return;
  if (activeWire.relPoints.length > 3) wires.push(activeWire);
  activeWire = null;
}

/**
 * Compute the current world-space points for a wire by adding
 * the owner anchor's current position to each stored offset.
 * This is the ONLY place where wire positions are calculated.
 */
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

// applyShiftToWire is now a no-op — wires track their owner automatically
export function applyShiftToWire(_wire: Wire, _dx: number, _dy: number) {}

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

  // Rebuild wires: find owner anchor by index, store relative offsets
  wires = session.wires.map((w, i) => {
    // Use referenceAnchorIndex-relative anchor as owner — fall back to anchor 0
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