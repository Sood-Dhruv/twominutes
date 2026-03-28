// anchors.ts — now supports labels for use as reference points

export type UserAnchor = {
  wx: number;
  wy: number;
  label: string;
};

let userAnchors: UserAnchor[] = [];

export function addAnchor(wx: number, wy: number, label = "") {
  userAnchors.push({ wx, wy, label });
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