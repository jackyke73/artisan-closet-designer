// The design: room, walls, modules, corners. Pure data and math, no DOM.
import { T, DEPTHS, HEIGHT, styleById, cornerByCode, cornerParts, cornerCode, CORNER_INTERIORS, FILLER_MAX, FILLER_MIN, clampFiller, customLook, customParts, customCode, customName, normalizeCustom, customFromLook, STYLES, CROWNS, CROWN_STICK, WIDTHS } from "./catalog.js";
import { priceOf } from "./pricing.js";
import { fmtIn } from "./units.js";

// A reach-in has cabinets on its back wall only. A walk-in can have cabinets
// on any mix of its left, back and right walls; the front wall has the entry.
export const SIDES = ["left", "back", "right"];
export const PRESETS = {
  reach: { name: "Reach-in", type: "reach", cab: ["back"] },
  Lleft: { name: "Walk-in, L left", type: "walk", cab: ["left", "back"] },
  Lright: { name: "Walk-in, L right", type: "walk", cab: ["back", "right"] },
  U: { name: "Walk-in, U-shape", type: "walk", cab: ["left", "back", "right"] },
  galley: { name: "Walk-in, two sides", type: "walk", cab: ["left", "right"] },
  single: { name: "Walk-in, back only", type: "walk", cab: ["back"] },
};
// Walls of a custom room are "w1", "w2"…, named "Wall 1", "Wall 2"….
const BASE_NAMES = { left: "Left wall", back: "Back wall", right: "Right wall", front: "Front wall" };
const isShapeWall = (k) => typeof k === "string" && /^w\d+$/.test(k);
export const WALL_NAMES = new Proxy(BASE_NAMES, {
  get: (o, k) => (k in o ? o[k] : isShapeWall(k) ? `Wall ${k.slice(1)}` : undefined),
  has: (o, k) => k in o || isShapeWall(k),
});
export const REACH_DEPTH = 30;   // depth of a reach-in closet, inches
export const CEILING = { min: 72, max: 144, def: 96 };
export const OPENING_DEFAULTS = {
  window: { w: 36, h: 48, sill: 36 },
  door: { w: 32, h: 80, sill: 0, swing: "in" },
};
export const OBSTACLE_DEFAULTS = {
  column: { w: 12, d: 12 },
  soffit: { w: 48, d: 24, bottom: 84 },
};

// Room look: colors only change the pictures, not the order.
export const ROOM_WALLS = {
  white: { name: "Warm white", color: "#f3efe8" },
  greige: { name: "Greige", color: "#d9d0c2" },
  sage: { name: "Sage", color: "#c3cbb8" },
  charcoal: { name: "Charcoal", color: "#4b4b4d" },
};
export const ROOM_FLOORS = {
  oak: { name: "Light oak", color: "#b9a68c", grain: true },
  walnut: { name: "Walnut", color: "#6f5442", grain: true },
  grey: { name: "Grey wash", color: "#a19d96", grain: true },
  carpet: { name: "Carpet", color: "#cdc4b6", grain: false },
};
const defaultRoom = () => ({ wall: "white", floor: "oak", decor: true });
export const WALL_T = { min: 2, max: 12, def: 4.5 }; // room wall thickness, inches (2x4 studs + drywall)

export function defaultDesign() {
  return {
    type: "reach",
    cab: { left: false, back: true, right: false },
    walls: {
      back: { width: 96, modules: [
        { style: "3gdr", w: 24, depth: "S", hinge: "L" },
        { style: "2hr", w: 36, depth: "S", hinge: "L" },
        { style: "5s", w: 36, depth: "S", hinge: "L" },
      ] },
      left: { width: 72, modules: [] },
      right: { width: 72, modules: [] },
    },
    corners: { left: null, right: null }, // { code, interior }
    room: defaultRoom(),
    crown: null,       // crown moulding profile (a key of CROWNS), or none
    wallT: WALL_T.def,
    ceiling: CEILING.def,
    slope: null,       // { wall: "left" | "back" | "right", knee, run }: an attic ceiling coming down to that wall
    openings: [],      // { wall, kind: "window" | "door", at, w, h, sill, swing }
    obstacles: [],     // { kind: "column" | "soffit", x, z, w, d, bottom }
  };
}

export function layoutName(design) {
  if (isCustom(design)) return "Custom room";
  const cab = activeWalls(design).join();
  const p = Object.values(PRESETS).find((v) => v.type === design.type && v.cab.join() === cab);
  return p ? p.name : "Walk-in";
}
export function presetKey(design) {
  if (isCustom(design)) return "custom";
  const cab = activeWalls(design).join();
  return Object.keys(PRESETS).find((k) => PRESETS[k].type === design.type && PRESETS[k].cab.join() === cab) || null;
}
export function applyPreset(design, key) {
  const p = PRESETS[key];
  if (isCustom(design)) {
    // back to a box room: drop the custom walls' cabinets and openings
    for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
    for (const k of Object.keys(design.cab)) if (isShapeWall(k)) delete design.cab[k];
    design.openings = design.openings.filter((o) => !isShapeWall(o.wall));
    delete design.shape;
  }
  design.type = p.type;
  for (const k of SIDES) design.cab[k] = p.cab.includes(k);
  if (p.type === "reach") design.openings = design.openings.filter((o) => o.wall === "back");
  if (p.type === "walk" && !design.openings.some((o) => o.wall === "front")) {
    const W = design.walls.back.width;
    design.openings.push({ wall: "front", kind: "door", ...OPENING_DEFAULTS.door, at: +Math.max(0, (W - 32) / 2).toFixed(2) });
  }
}

// Inside depth of the room, from the back wall to the front wall or closet opening.
export const roomDepth = (design) => (design.type === "reach" ? REACH_DEPTH : isCustom(design) ? shapeBox(design).D : design.walls.left.width);
export const isWalk = (design) => design.type === "walk";
export const isCustom = (design) => design.type === "custom";

// --- custom rooms ----------------------------------------------------------------
// A custom room is a floor outline with square corners. Its points run clockwise on the
// floor plan (x right, z down), so each wall runs left to right as seen from inside the
// room, and the room is on the wall's `n` side. Wall i runs from point i to point i + 1.
export const ROOM_SHAPES = {
  rect: { name: "Rectangle", pts: [[0, 0], [120, 0], [120, 96], [0, 96]], door: 2, cab: 0 },
  L: { name: "L-shape", pts: [[0, 0], [144, 0], [144, 120], [72, 120], [72, 60], [0, 60]], door: 3, cab: 0 },
  notch: { name: "Notched corner", pts: [[0, 48], [48, 48], [48, 0], [144, 0], [144, 108], [0, 108]], door: 4, cab: 2 },
};
export const SHAPE_ICONS = {
  rect: "M6 6h36v32H6z",
  L: "M6 6h36v32H24V22H6z",
  notch: "M6 18h12V6h24v32H6z",
};
export const MIN_WALL = 6; // shortest wall of a custom room, inches

// Every wall of a custom room: start A, end B, direction u, room side n, length.
export function shapeWalls(design) {
  const { pts, ids } = design.shape;
  const N = pts.length;
  return ids.map((k, i) => {
    const A = pts[i], B = pts[(i + 1) % N];
    const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const u = len ? [(B[0] - A[0]) / len, (B[1] - A[1]) / len] : [1, 0];
    return { k, i, A, B, u, n: [-u[1], u[0]], len: +len.toFixed(3), rev: false };
  });
}
// Is the corner at the start of wall i an inside corner (the room's own corner, 90 degrees)?
export function insideCornerAt(walls, i) {
  const p = walls[(i - 1 + walls.length) % walls.length].u, q = walls[i].u;
  return p[0] * q[1] - p[1] * q[0] > 0;
}
export function shapeBox(design) {
  const xs = design.shape.pts.map((p) => p[0]), zs = design.shape.pts.map((p) => p[1]);
  return { x0: Math.min(...xs), z0: Math.min(...zs), W: Math.max(...xs) - Math.min(...xs), D: Math.max(...zs) - Math.min(...zs) };
}
// Point inside the outline (ray casting).
export function insideShape(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
// A floor box is inside the room if its middle is inside and no wall cuts through it.
export function boxInShape(pts, b, tol = 0.05) {
  if (!insideShape(pts, (b.x[0] + b.x[1]) / 2, (b.z[0] + b.z[1]) / 2)) return false;
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    if (Math.abs(az - bz) < 1e-6) {
      if (az > b.z[0] + tol && az < b.z[1] - tol && Math.min(ax, bx) < b.x[1] - tol && Math.max(ax, bx) > b.x[0] + tol) return false;
    } else if (ax > b.x[0] + tol && ax < b.x[1] - tol && Math.min(az, bz) < b.z[1] - tol && Math.max(az, bz) > b.z[0] + tol) return false;
  }
  return true;
}
// Outline is usable: square corners, clockwise, walls long enough, no wall crossing another.
export function shapeOk(pts) {
  const N = pts.length;
  if (N < 4) return false;
  let area = 0;
  for (let i = 0; i < N; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % N];
    const dx = bx - ax, dz = bz - az;
    if ((Math.abs(dx) > 1e-6) === (Math.abs(dz) > 1e-6)) return false; // not square, or no length
    if (Math.hypot(dx, dz) < MIN_WALL - 1e-6) return false;
    area += ax * bz - bx * az;
  }
  if (area <= 0) return false;
  const seg = (i) => { const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % N]; return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) }; };
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      if (j === i + 1 || (i === 0 && j === N - 1)) continue;
      const a = seg(i), b = seg(j);
      if (a.x0 <= b.x1 + 1e-6 && b.x0 <= a.x1 + 1e-6 && a.z0 <= b.z1 + 1e-6 && b.z0 <= a.z1 + 1e-6) return false;
    }
  }
  return true;
}
// Shift the outline so its top-left is at 0,0 (cabinet and room positions shift with it).
function normalizeShape(design) {
  const { x0, z0 } = shapeBox(design);
  if (!x0 && !z0) return;
  design.shape.pts = design.shape.pts.map(([x, z]) => [+(x - x0).toFixed(3), +(z - z0).toFixed(3)]);
  for (const b of design.obstacles) { b.x = +(b.x - x0).toFixed(3); b.z = +(b.z - z0).toFixed(3); }
}
// Keep each wall's stored length in step with the outline.
function syncShapeWalls(design) {
  for (const w of shapeWalls(design)) {
    design.walls[w.k] = design.walls[w.k] || { width: w.len, modules: [] };
    design.walls[w.k].width = w.len;
    if (!(w.k in design.cab)) design.cab[w.k] = false;
  }
  for (const o of design.openings) {
    const L = design.walls[o.wall]?.width;
    if (L != null) o.at = +Math.max(0, Math.min(o.at, L - o.w)).toFixed(2);
  }
}
// Move wall i out of (negative) or into (positive) the room. The walls on either side
// stretch or shrink. Returns false and changes nothing if the outline would break.
export function moveShapeWall(design, i, delta) {
  const pts = design.shape.pts.map((p) => [...p]);
  const w = shapeWalls(design)[i];
  const N = pts.length;
  for (const j of [i, (i + 1) % N]) pts[j] = [+(pts[j][0] + w.n[0] * delta).toFixed(3), +(pts[j][1] + w.n[1] * delta).toFixed(3)];
  if (!shapeOk(pts)) return false;
  design.shape.pts = pts;
  normalizeShape(design);
  syncShapeWalls(design);
  return true;
}
// Make wall i a given length by moving the wall after it.
export function setShapeWallLength(design, i, len) {
  const walls = shapeWalls(design);
  const w = walls[i], next = walls[(i + 1) % walls.length];
  const s = next.n[0] * w.u[0] + next.n[1] * w.u[1]; // +1: moving the next wall in makes this one longer
  return moveShapeWall(design, next.i, (len - w.len) / s);
}
// Split wall i in the middle and set the second half back by `step` inches (a jog).
export function splitShapeWall(design, i, step = 12) {
  const w = shapeWalls(design)[i];
  if (w.len < 2 * MIN_WALL) return false;
  const mid = Math.round((w.len / 2) * 2) / 2;
  const M = [+(w.A[0] + w.u[0] * mid).toFixed(3), +(w.A[1] + w.u[1] * mid).toFixed(3)];
  const trial = JSON.parse(JSON.stringify(design));
  const sh = trial.shape;
  const a = `w${sh.next++}`, b = `w${sh.next++}`;
  // wall i keeps the first half; a zero-length wall `a` and the second half `b` follow
  sh.pts.splice(i + 1, 0, [...M], [...M]);
  sh.ids.splice(i + 1, 0, a, b);
  // modules past the middle move to the second half
  const mods = trial.walls[w.k].modules;
  const geoStart = wallGeometry(trial)[w.k]?.start || 0;
  let s = geoStart, cut = mods.length;
  for (let j = 0; j < mods.length; j++) { if (s + mods[j].w > mid + 0.01) { cut = j; break; } s += mods[j].w; }
  trial.walls[b] = { width: w.len - mid, modules: mods.splice(cut) };
  trial.walls[a] = { width: 0, modules: [] };
  trial.cab[b] = !!trial.cab[w.k]; trial.cab[a] = false;
  for (const o of trial.openings) if (o.wall === w.k && o.at >= mid) { o.wall = b; o.at = +(o.at - mid).toFixed(2); }
  // push the second half (wall b, now index i + 2) into the room, or out of it if going in
  // would cut into cabinets or can't be done
  const pts = sh.pts.map((p) => [...p]);
  const before = collisions(design).length;
  let fallback = null;
  for (const dir of [1, -1]) {
    const t = JSON.parse(JSON.stringify(trial));
    for (const j of [i + 2, (i + 3) % t.shape.pts.length]) t.shape.pts[j] = [+(pts[j][0] + w.n[0] * step * dir).toFixed(3), +(pts[j][1] + w.n[1] * step * dir).toFixed(3)];
    if (!shapeOk(t.shape.pts)) continue;
    normalizeShape(t);
    syncShapeWalls(t);
    if (collisions(t).length <= before) { Object.assign(design, renumberShape(t)); return true; }
    fallback = fallback || t;
  }
  if (fallback) { Object.assign(design, renumberShape(fallback)); return true; }
  return false;
}
// Name the walls 1, 2, 3… clockwise again (after a jog adds walls in the middle).
function renumberShape(design) {
  const map = Object.fromEntries(design.shape.ids.map((k, i) => [k, `w${i + 1}`]));
  const walls = {}, cab = {};
  for (const [k, v] of Object.entries(design.walls)) if (!isShapeWall(k)) walls[k] = v;
  for (const [k, v] of Object.entries(design.cab)) if (!isShapeWall(k)) cab[k] = v;
  for (const [a, b] of Object.entries(map)) { walls[b] = design.walls[a]; cab[b] = !!design.cab[a]; }
  design.walls = walls;
  design.cab = cab;
  design.openings = design.openings.map((o) => (map[o.wall] ? { ...o, wall: map[o.wall] } : o));
  design.shape.lead = (design.shape.lead || []).map((k) => map[k]).filter(Boolean);
  design.shape.ids = design.shape.ids.map((k) => map[k]);
  design.shape.next = design.shape.ids.length + 1;
  return design;
}

// Start a custom room from one of ROOM_SHAPES. Cabinets are cleared; windows and doors too,
// except an entry door.
export function applyShape(design, key) {
  const t = ROOM_SHAPES[key];
  startShape(design, t.pts, t.cab, t.door);
}
// Make `pts` the room: wall `cab` gets cabinets, wall `door` (if any) gets the entry door.
function startShape(design, pts, cab, door) {
  const ids = pts.map((_, i) => `w${i + 1}`);
  design.type = "custom";
  design.shape = { pts: pts.map((p) => [...p]), ids, next: ids.length + 1 };
  design.cab = Object.fromEntries(SIDES.map((k) => [k, !!design.cab?.[k]]));
  for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
  design.corners = design.corners || { left: null, right: null };
  design.slope = null;
  design.obstacles = [];
  normalizeShape(design);
  syncShapeWalls(design);
  design.cab[ids[cab]] = true;
  const dw = door == null ? null : shapeWalls(design)[door];
  design.openings = dw ? [{ wall: dw.k, kind: "door", ...OPENING_DEFAULTS.door, at: +Math.max(0, (dw.len - OPENING_DEFAULTS.door.w) / 2).toFixed(2) }] : [];
}

// ---- a room drawn by hand ----------------------------------------------------------------
// The customer clicks corner after corner; every wall is square to the one before it.
export const DRAW_STEP = 0.25; // drawn corners land on quarter inches

// Would a new wall from the last corner to `p` cross or lie along a wall already drawn?
export function wallCrosses(points, p) {
  const n = points.length;
  if (n < 2) return false;
  const a = points[n - 1];
  const box = (q, r) => ({ x0: Math.min(q[0], r[0]), x1: Math.max(q[0], r[0]), z0: Math.min(q[1], r[1]), z1: Math.max(q[1], r[1]) });
  const s = box(a, p);
  for (let i = 0; i < n - 2; i++) { // the wall just before shares the corner, so it is skipped
    const t = box(points[i], points[i + 1]);
    if (s.x0 <= t.x1 + 1e-6 && t.x0 <= s.x1 + 1e-6 && s.z0 <= t.z1 + 1e-6 && t.z0 <= s.z1 + 1e-6) return true;
  }
  return false;
}
// Tidy an outline: quarter inches, no repeated corners, no corner in the middle of a straight
// wall, clockwise, and starting at the top-left so "Wall 1" is the wall along the top.
export function cleanOutline(points) {
  let pts = points.map(([x, z]) => [Math.round(x / DRAW_STEP) * DRAW_STEP, Math.round(z / DRAW_STEP) * DRAW_STEP]);
  for (let again = true; again && pts.length > 2; ) {
    again = false;
    for (let i = 0; i < pts.length && pts.length > 2; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      const same = a[0] === b[0] && a[1] === b[1];
      const straight = (a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1]);
      if (same || straight) { pts.splice(i, 1); again = true; i--; }
    }
  }
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
  if (area < 0) pts.reverse();
  let first = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[first][1] || (pts[i][1] === pts[first][1] && pts[i][0] < pts[first][0])) first = i;
  return [...pts.slice(first), ...pts.slice(0, first)];
}
// Close a run of drawn corners into a room. If the last corner doesn't line up with the first,
// one more corner squares it off. Returns the finished outline, or null if no room comes of it.
export function closeOutline(points) {
  if (points.length < 3) return null;
  const a = points[0], z = points[points.length - 1];
  const tries = a[0] === z[0] || a[1] === z[1] ? [points] : [[...points, [a[0], z[1]]], [...points, [z[0], a[1]]]];
  for (const t of tries) {
    const pts = cleanOutline(t);
    if (outlineProblem(pts) === null) return pts;
  }
  return null;
}
// What is wrong with a finished outline, in words, or null when it can be a room.
export function outlineProblem(pts) {
  if (pts.length < 4) return "A room needs at least four walls.";
  if (pts.length > LIMITS.shapeWalls) return `That is more than ${LIMITS.shapeWalls} walls. Draw a simpler outline.`;
  const lens = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  if (lens.some((l) => l < MIN_WALL - 1e-6)) return `Every wall has to be at least ${MIN_WALL}" long.`;
  if (lens.some((l) => l > LIMITS.wall[1])) return `A wall can be ${LIMITS.wall[1]}" at most.`;
  if (!shapeOk(pts)) return "Those walls cross each other.";
  return null;
}
// Make a drawn outline the room. Cabinets start on the longest wall and the entry door goes
// on the wall farthest from it. Returns false, changing nothing, if the outline can't be a room.
export function applyOutline(design, points) {
  const pts = cleanOutline(points);
  if (outlineProblem(pts) !== null) return false;
  const N = pts.length;
  const mid = (i) => { const a = pts[i], b = pts[(i + 1) % N]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const len = (i) => { const a = pts[i], b = pts[(i + 1) % N]; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  let cab = 0;
  for (let i = 1; i < N; i++) if (len(i) > len(cab) + 1e-6) cab = i;
  let door = null, far = -1;
  for (let i = 0; i < N; i++) {
    if (i === cab || len(i) < OPENING_DEFAULTS.door.w + 2 * MIN_WALL) continue;
    const d = Math.hypot(mid(i)[0] - mid(cab)[0], mid(i)[1] - mid(cab)[1]);
    if (d > far + 1e-6) { far = d; door = i; }
  }
  startShape(design, pts, cab, door);
  return true;
}

// Turn the current preset room into a custom rectangle, keeping its cabinets, windows and doors.
export function toCustom(design) {
  if (isCustom(design)) return;
  const walk = isWalk(design);
  const W = design.walls.back.width, RD = walk ? roomDepth(design) : 96; // a reach-in becomes a small room
  const old = JSON.parse(JSON.stringify(design));
  const keys = ["back", "right", "front", "left"];
  const ids = ["w1", "w2", "w3", "w4"];
  for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
  design.type = "custom";
  // the back wall goes into both corners, as in the box rooms; the left wall's cabinets stay at the back
  design.shape = { pts: [[0, 0], [W, 0], [W, RD], [0, RD]], ids, next: 5, lead: ["w1"] };
  syncShapeWalls(design);
  const was = walk ? activeWalls(old) : ["back"];
  keys.forEach((k, i) => {
    const id = ids[i];
    const mods = was.includes(k) ? old.walls[k].modules : [];
    // the left wall's run was measured from the back; custom walls run the other way
    const copy = JSON.parse(JSON.stringify(mods)); // the box room keeps its own copy for going back
    design.walls[id].modules = k === "left" ? copy.reverse() : copy;
    if (k === "left") design.walls[id].align = "end";
    if (old.walls[k]?.depth) design.walls[id].depth = old.walls[k].depth;
    design.cab[id] = was.includes(k);
  });
  const L = { back: W, front: W, left: RD, right: RD };
  design.openings = (walk ? old.openings : old.openings.filter((o) => o.wall === "back")).map((o) => {
    const i = keys.indexOf(o.wall);
    const flip = o.wall === "front" || o.wall === "left";
    return { ...o, wall: ids[i], at: flip ? +(L[o.wall] - o.at - o.w).toFixed(2) : o.at };
  });
  if (!walk) design.openings.push({ wall: "w3", kind: "door", ...OPENING_DEFAULTS.door, at: +Math.max(0, (W - 32) / 2).toFixed(2) });
  design.slope = null;
}
export const cornerOn = (design, side) => isWalk(design) && design.cab.back && design.cab[side] && design.corners[side] ? design.corners[side] : null;

// Crown moulding on top of the cabinets, if any, and the height to the top of it.
const RETIRED_CROWNS = ["cove", "classic"];
export const crownOf = (design) => CROWNS[design.crown] || null;
export const cabinetTop = (design) => HEIGHT + (crownOf(design)?.h || 0);
const topLabel = (design) => (crownOf(design) ? `${cabinetTop(design)}" cabinets with crown moulding` : `${HEIGHT}" cabinets`);

// Ceiling height at a floor point (x across, z out from the back wall).
export function ceilingAt(design, x, z) {
  const c = design.ceiling || CEILING.def;
  const s = design.slope;
  if (!s) return c;
  const W = design.walls.back.width;
  const dist = s.wall === "back" ? z : s.wall === "left" ? x : W - x;
  if (dist >= s.run) return c;
  return +(s.knee + ((c - s.knee) * Math.max(0, dist)) / s.run).toFixed(2);
}
const lowestCeiling = (design, b) => Math.min(...[b.x[0], b.x[1]].flatMap((x) => [b.z[0], b.z[1]].map((z) => ceilingAt(design, x, z))));

// Openings as floor boxes: a window or door in a wall, plus a door's swing.
export function openingBox(design, o) {
  if (isCustom(design)) {
    const f = wallFrame(design, o.wall);
    return f ? wallBox(f, o.at, o.w, o.kind === "door" && o.swing !== "out" ? o.w : 1) : { x: [0, 0], z: [0, 0] };
  }
  const W = design.walls.back.width, RD = roomDepth(design);
  const reach = o.kind === "door" && o.swing !== "out" ? o.w : 1; // the leaf sweeps its own width into the room
  const a = [o.at, o.at + o.w];
  if (o.wall === "back") return { x: a, z: [0, reach] };
  if (o.wall === "left") return { x: [0, reach], z: a };
  if (o.wall === "right") return { x: [W - reach, W], z: a };
  return { x: a, z: [RD - reach, RD] };
}
// "the back wall", or "wall 3" in a custom room
export const wallRef = (k) => (isShapeWall(k) ? WALL_NAMES[k].toLowerCase() : `the ${WALL_NAMES[k].toLowerCase()}`);
export const openingLabel = (o) => `the ${o.kind} on ${wallRef(o.wall)}`;
export const wallLength = (design, k) => (isCustom(design) ? design.walls[k]?.width ?? 0 : k === "back" || k === "front" ? design.walls.back.width : roomDepth(design));

// Where a wall is on the floor: start A, direction u (left to right seen from the room),
// room side n, length. `rev`: a position along the wall's run counts from its far end.
export function wallFrame(design, k) {
  if (isCustom(design)) return shapeWalls(design).find((w) => w.k === k);
  const W = design.walls.back.width, RD = roomDepth(design);
  const f = {
    back: { A: [0, 0], u: [1, 0], len: W, rev: false },
    right: { A: [W, 0], u: [0, 1], len: RD, rev: false },
    front: { A: [W, RD], u: [-1, 0], len: W, rev: true },
    left: { A: [0, RD], u: [0, -1], len: RD, rev: true },
  }[k];
  return f && { ...f, k, n: [-f.u[1], f.u[0]] };
}
// Floor point of a spot on wall frame f: `at` along the run (for something `w` wide),
// `along` across that thing, `out` into the room.
export function onWall(f, at, w, along = 0, out = 0) {
  const t = (f.rev ? f.len - at - w : at) + along;
  return [f.A[0] + f.u[0] * t + f.n[0] * out, f.A[1] + f.u[1] * t + f.n[1] * out];
}
// Axis-aligned floor box of a rectangle on a wall: `at`..`at + w` along it, 0..`d` out from it.
export function wallBox(f, at, w, d) {
  const ps = [onWall(f, at, w, 0, 0), onWall(f, at, w, w, d)];
  return { x: [Math.min(ps[0][0], ps[1][0]), Math.max(ps[0][0], ps[1][0])], z: [Math.min(ps[0][1], ps[1][1]), Math.max(ps[0][1], ps[1][1])] };
}

const depthOf = (m) => DEPTHS[m.depth].inches;
const maxDepth = (mods) => mods.reduce((a, m) => Math.max(a, depthOf(m)), 0);

export function activeWalls(design) {
  if (isCustom(design)) return design.shape.ids.filter((k) => design.cab[k]);
  return design.type === "reach" ? ["back"] : SIDES.filter((k) => design.cab[k]);
}

// Where each wall's run starts and how much room it has.
// Corners take their size from both walls they touch. Without a corner,
// the back wall runs into the corner and the side run starts in front of it.
// A wall's cabinets stand in one run. The run can be slid along the wall: `offset` inches
// from where it would start, or `align: "end"` to keep it hard against the far end. `lead`
// is how far it is slid right now, never more than the room the wall has to spare.
const leadOf = (wall, free) => (free <= 0 ? 0 : wall.align === "end" ? free : Math.min(Math.max(0, +wall.offset || 0), free));
// The open stretches of a run, as [from, length]: before the cabinets and after them.
const opensOf = (runStart, lead, used, free) => [[runStart, lead], [runStart + lead + used, free - lead]]
  .filter(([, len]) => len > 0.01).map(([a, len]) => [+a.toFixed(2), +len.toFixed(2)]);

export function wallGeometry(design) {
  if (isCustom(design)) return customGeometry(design);
  const walls = activeWalls(design);
  const back = design.walls.back;
  const geo = {};
  const cornerSize = (side) => (cornerOn(design, side) ? cornerByCode[design.corners[side].code].size : 0);
  const lc = cornerSize("left"), rc = cornerSize("right");
  if (walls.includes("back")) geo.back = { start: lc, end: back.width - rc };
  for (const side of ["left", "right"]) {
    if (!walls.includes(side)) continue;
    const c = side === "left" ? lc : rc;
    const start = c || (walls.includes("back") ? maxDepth(back.modules) : 0);
    geo[side] = { start, end: design.walls[side].width };
  }
  for (const k of Object.keys(geo)) {
    const g = geo[k];
    g.space = g.end - g.start;
    g.used = design.walls[k].modules.reduce((a, m) => a + m.w, 0);
    g.free = +(g.space - g.used).toFixed(2);
    g.runStart = g.start;
    g.lead = leadOf(design.walls[k], g.free);
    g.start = g.runStart + g.lead;
    g.opens = opensOf(g.runStart, g.lead, g.used, g.free);
  }
  return geo;
}

// Custom rooms: where two cabinet walls meet in an inside corner, the earlier wall's run
// goes into the corner and the later one starts in front of it, unless the later wall is
// listed in shape.lead (it then goes into the corner instead). A wall with align "end"
// packs its cabinets against its far end. `start` is where the cabinets begin, `runStart`
// where the run begins, `lead` the gap between the two, `opens` the open stretches.
function customGeometry(design) {
  const ws = shapeWalls(design);
  const lead = design.shape.lead || [];
  const geo = {};
  ws.forEach((w, i) => {
    if (!design.cab[w.k]) return;
    const prev = ws[(i - 1 + ws.length) % ws.length], next = ws[(i + 1) % ws.length];
    const runStart = insideCornerAt(ws, i) && design.cab[prev.k] && !lead.includes(w.k) ? maxDepth(design.walls[prev.k].modules) : 0;
    const end = w.len - (insideCornerAt(ws, next.i) && design.cab[next.k] && lead.includes(next.k) ? maxDepth(design.walls[next.k].modules) : 0);
    const used = design.walls[w.k].modules.reduce((a, m) => a + m.w, 0);
    const space = end - runStart;
    const free = +(space - used).toFixed(2);
    const slid = leadOf(design.walls[w.k], free);
    geo[w.k] = { start: runStart + slid, runStart, lead: slid, opens: opensOf(runStart, slid, used, free), end, space, used, free };
  });
  return geo;
}

// --- depth -------------------------------------------------------------------
// Styles that only come in one depth swap to their nearest match.
const DEPTH_SWAP = { door2hr: "door", glasshr: "glass", "3gdrhr": "3gdr", shoe: "5s" };

// Change one module's depth. Returns the old style name if the style had to change.
export function setModuleDepth(m, depth) {
  if (m.depth === depth) return null;
  if (m.custom) {
    m.depth = depth;
    if (depth === "S" && m.custom.doors && m.custom.rods.length) { m.custom.doors = null; return "Custom doors over hanging"; }
    return null;
  }
  let s = styleById[m.style];
  let swapped = null;
  if (!s.depths.includes(depth)) {
    const alt = styleById[DEPTH_SWAP[m.style]] || styleById["5s"];
    swapped = s.name;
    m.style = alt.id;
    s = alt;
  }
  m.depth = depth;
  if (!s.filler && !s.widths.includes(m.w)) m.w = s.widths.reduce((a, w) => (Math.abs(w - m.w) < Math.abs(a - m.w) ? w : a));
  return swapped;
}

// "S", "D" or "mixed" for the modules on a wall.
export function wallDepth(design, k) {
  const wall = design.walls[k];
  const set = new Set(wall.modules.map((m) => m.depth));
  if (set.size > 1) return "mixed";
  return [...set][0] || wall.depth || "S";
}

export function setWallDepth(design, k, depth) {
  const wall = design.walls[k];
  wall.depth = depth;
  return wall.modules.map((m) => setModuleDepth(m, depth)).filter(Boolean);
}

// Where a dragged module would land, from a point on the floor plan (x across, z out from the back wall).
// Where along wall k a cabinet dropped at `t` goes: after every other cabinet whose middle
// is before `t`. On its own wall the others are measured where they stand now, so a cabinet
// only changes places once it has been carried past its neighbour's middle.
function dropIndex(design, k, from, t) {
  let s = wallGeometry(design)[k].start, index = 0;
  design.walls[k].modules.forEach((m, i) => {
    const own = k === from.wall && i === from.index;
    if (!own && t > s + m.w / 2) index++;
    s += m.w;
  });
  return index;
}
// A back corner can hold a corner unit when the back wall and that side wall both have cabinets.
export const cornerFree = (design, side) => isWalk(design) && !!design.cab.back && !!design.cab[side];
// Move the corner unit from one back corner to the other (two units swap). False if it can't go there.
export function moveCorner(design, from, to) {
  if (from === to || !design.corners[from] || !cornerFree(design, to)) return false;
  [design.corners[from], design.corners[to]] = [design.corners[to] || null, design.corners[from]];
  return true;
}
// The square where the back wall meets a side wall: the corner unit's size, or else the deeper
// of the two runs that meet there.
function cornerSquare(design, side) {
  if (cornerOn(design, side)) return cornerByCode[design.corners[side].code].size;
  return Math.max(maxDepth(design.walls.back.modules), maxDepth(design.walls[side].modules));
}
export function dropTarget(design, from, x, z) {
  if (isCustom(design)) {
    const ws = shapeWalls(design).filter((w) => design.cab[w.k]);
    if (!ws.length) return from;
    const dist = (w) => {
      const t = Math.max(0, Math.min(w.len, (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1]));
      return Math.hypot(x - (w.A[0] + w.u[0] * t), z - (w.A[1] + w.u[1] * t));
    };
    const w = ws.reduce((a, b) => (dist(b) < dist(a) ? b : a));
    const t = (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1];
    return { wall: w.k, index: dropIndex(design, w.k, from, t) };
  }
  const walls = activeWalls(design);
  const W = design.walls.back.width;
  const dist = { back: z, left: x, right: W - x };
  if (!walls.length) return from;
  let wall = walls.reduce((a, k) => (dist[k] < dist[a] ? k : a), walls[0]);
  // In a back corner both walls are close, so the nearer one flips with every small move.
  // A cabinet dragged into the corner square stays on its own wall and goes to that wall's
  // corner end; it only changes walls once the pointer is past the corner.
  const side = wall === "back" ? from.wall : wall;
  if (wall !== from.wall && from.wall !== undefined && (side === "left" || side === "right") && walls.includes("back") && walls.includes(side)) {
    const S = cornerSquare(design, side);
    const across = side === "left" ? x : W - x;
    if (across < S && z < S) wall = from.wall;
  }
  return { wall, index: dropIndex(design, wall, from, wall === "back" ? x : z) };
}

// Fillers that close the gap left on a wall: one at the end, or one at each end if the gap is over 6".
// Returns the fillers' widths, or null if the gap is too big for fillers.
export function fillerPlan(free) {
  const f = Math.floor(free * 4) / 4;
  if (f < FILLER_MIN) return [];
  if (f <= FILLER_MAX) return [f];
  if (f <= 2 * FILLER_MAX) { const a = Math.floor((f / 2) * 4) / 4; return [a, +(f - a).toFixed(2)]; }
  return null;
}
// Slide a wall's run so it starts `lead` inches along (quarter inches, within the room there
// is). At the far end it stays put there as cabinets change. Returns where it ended up.
export function setRunLead(design, k, lead) {
  const wall = design.walls[k], g = wallGeometry(design)[k];
  if (!wall || !g) return 0;
  const room = Math.max(0, g.free);
  const v = Math.max(0, Math.min(Math.round((+lead || 0) * 4) / 4, room));
  delete wall.align; delete wall.offset;
  if (room > 0 && v >= room - 0.001) wall.align = "end";
  else if (v > 0) wall.offset = v;
  return wallGeometry(design)[k].lead;
}
// Where a drag at floor point (x, z) wants the run, so cabinet `at` sits under the pointer.
export function slideLead(design, at, x, z) {
  const g = wallGeometry(design)[at.wall], mods = design.walls[at.wall]?.modules;
  if (!g || !mods?.[at.index]) return 0;
  let t = at.wall === "back" ? x : z;
  if (isCustom(design)) {
    const w = shapeWalls(design).find((v) => v.k === at.wall);
    if (!w) return g.lead;
    t = (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1];
  }
  const before = mods.slice(0, at.index).reduce((a, m) => a + m.w, 0);
  return t - mods[at.index].w / 2 - before - g.runStart;
}
// The fillers that would close a wall's gaps: one list for the start of the run and one for
// its end. null when a gap is too wide for fillers.
export function gapFillers(design, k) {
  const g = wallGeometry(design)[k];
  if (!g) return null;
  if (g.lead < 0.01) {
    const plan = fillerPlan(g.free);
    return plan && { lo: plan.length === 2 ? [plan[1]] : [], hi: plan.length ? [plan[0]] : [] };
  }
  const lo = fillerPlan(g.lead), hi = fillerPlan(+(g.free - g.lead).toFixed(2));
  if (!lo || !hi || lo.length > 1 || hi.length > 1) return null;
  return { lo, hi };
}
export function addFillers(design, k) {
  const wall = design.walls[k];
  const g = wallGeometry(design)[k];
  if (g.lead >= 0.01) { // the run was slid along: a filler for the gap on each side of it
    const gaps = gapFillers(design, k);
    if (!gaps) return null;
    const dp = wallDepth(design, k) === "D" ? "D" : "S";
    const piece = (w) => ({ style: "filler", w: clampFiller(w), depth: dp, hinge: "L" });
    if (gaps.lo.length) { wall.modules.unshift(piece(gaps.lo[0])); delete wall.offset; if (!gaps.hi.length && g.free - g.lead < 0.01) delete wall.align; }
    if (gaps.hi.length) wall.modules.push(piece(gaps.hi[0]));
    if (gaps.lo.length && gaps.hi.length) delete wall.align;
    return [...gaps.hi, ...gaps.lo];
  }
  const plan = fillerPlan(g.free);
  if (!plan || !plan.length) return plan;
  const depth = wallDepth(design, k) === "D" ? "D" : "S";
  const make = (w) => ({ style: "filler", w: clampFiller(w), depth, hinge: "L" });
  if (plan.length === 2) wall.modules.unshift(make(plan[1]));
  wall.modules.push(make(plan[0]));
  return plan;
}

export function moveModule(design, from, to) {
  const [m] = design.walls[from.wall].modules.splice(from.index, 1);
  design.walls[to.wall].modules.splice(to.index, 0, m);
}

// The catalog style a custom interior is identical to, if any (so it keeps the catalog code and parts).
export function matchStyle(w, depth, c) {
  const key = (x) => JSON.stringify([x.doors || null, !!x.drawers, !!x.shoe, x.shelves, x.rods]);
  const k = key(c);
  return STYLES.find((s) => s.depths.includes(depth) && s.widths.includes(w) && key(customFromLook(s.look())) === k) || null;
}

export function moduleInfo(m) {
  if (m.custom && !styleById[m.style]?.filler) {
    const same = matchStyle(m.w, m.depth, m.custom);
    if (same) return moduleInfo({ ...m, custom: undefined, style: same.id });
    const c = m.custom;
    const parts = customParts(m.w, m.depth, c);
    return { code: customCode(m.w, m.depth), name: customName(c), parts, look: customLook(c), price: sumParts(parts), custom: true };
  }
  const s = styleById[m.style];
  const parts = s.parts(m.w, m.depth);
  return { code: s.code(m.w, m.depth), name: s.name, parts, look: s.look(), price: sumParts(parts) };
}

export function cornerInfo(corner) {
  const parts = cornerParts(corner.code, corner.interior);
  const interior = CORNER_INTERIORS.find((i) => i.id === corner.interior);
  return { code: cornerCode(corner.code, corner.interior), name: interior.name, parts, look: interior.look, price: sumParts(parts) };
}

function sumParts(parts) {
  return parts.reduce((a, [p, q]) => a + priceOf(p) * q, 0);
}

// Every line of the order, wall by wall.
export function lineItems(design) {
  const items = [];
  const walls = activeWalls(design);
  for (const side of ["left", "right"]) {
    if (cornerOn(design, side)) {
      items.push({ wall: `${WALL_NAMES[side]} corner`, ...cornerInfo(design.corners[side]) });
    }
  }
  for (const k of walls) {
    design.walls[k].modules.forEach((m, i) => items.push({ wall: WALL_NAMES[k], index: i, module: m, ...moduleInfo(m) }));
  }
  const crown = crownItem(design);
  if (crown) items.push(crown);
  return items;
}

export function partsList(design) {
  const map = new Map();
  for (const it of lineItems(design)) {
    for (const [p, q] of it.parts) map.set(p, (map.get(p) || 0) + q);
  }
  return [...map.entries()]
    .map(([part, qty]) => ({ part, qty, unit: priceOf(part), total: priceOf(part) * qty }))
    .sort((a, b) => a.part.localeCompare(b.part));
}

export const totalPrice = (design) => lineItems(design).reduce((a, it) => a + it.price, 0);

// Floor footprints of everything in the closet: x across, z out from the back wall.
export function footprints(design) {
  const geo = wallGeometry(design);
  const W = design.walls.back.width;
  const walls = activeWalls(design);
  const boxes = [];
  for (const side of ["left", "right"]) {
    const c = cornerOn(design, side);
    if (!c) continue;
    const cc = cornerByCode[c.code], dd = DEPTHS[cc.depth].inches, s = cc.size;
    const label = `the ${side === "left" ? "back-left" : "back-right"} corner`;
    const x0 = side === "left" ? 0 : W - s;
    boxes.push({ label, wall: `c${side}`, cab: true, x: [x0, x0 + s], z: [0, dd] });
    boxes.push({ label, wall: `c${side}`, cab: true, x: side === "left" ? [0, dd] : [W - dd, W], z: [0, s] });
  }
  for (const k of walls) {
    let s = geo[k].start;
    const f = isCustom(design) ? wallFrame(design, k) : null;
    design.walls[k].modules.forEach((m, i) => {
      const d = DEPTHS[m.depth].inches;
      const label = `${moduleInfo(m).code} on ${wallRef(k)}`;
      const b = { label, wall: k, cab: true, index: i };
      if (f) Object.assign(b, wallBox(f, s, m.w, d));
      else if (k === "back") Object.assign(b, { x: [s, s + m.w], z: [0, d] });
      if (k === "left") Object.assign(b, { x: [0, d], z: [s, s + m.w] });
      if (k === "right") Object.assign(b, { x: [W - d, W], z: [s, s + m.w] });
      boxes.push(b);
      s += m.w;
    });
  }
  return boxes;
}

// --- crown moulding -----------------------------------------------------------------
// Where the crown turns back along a cabinet's side. For every module, `lo` and `hi` are how
// much of its side is open at each end (lo: the end at the start of the wall's run), measured
// back from the front: 0 when it butts a wall or a cabinet at least as deep, the full depth when
// nothing is beside it. Probes just past each end, from the front back toward the wall.
export function crownPlan(design) {
  if (!crownOf(design)) return null;
  const boxes = footprints(design);
  const cols = design.obstacles.filter((o) => o.kind === "column").map((b) => ({ x: [b.x, b.x + b.w], z: [b.z, b.z + b.d] }));
  const custom = isCustom(design);
  const W = design.walls.back.width, RD = roomDepth(design);
  const inRoom = (x, z) => (custom ? insideShape(design.shape.pts, x, z) : x > 0 && x < W && z > 0 && z < RD);
  const inBox = (b, x, z) => x > b.x[0] && x < b.x[1] && z > b.z[0] && z < b.z[1];
  const geo = wallGeometry(design);
  const back = -Math.min(...crownOf(design).pts.map(([o]) => o)); // how far the crown reaches back over the top
  const plan = {};
  for (const k of activeWalls(design)) {
    const f = wallFrame(design, k);
    let s = geo[k].start;
    plan[k] = design.walls[k].modules.map((m, i) => {
      const d = depthOf(m);
      const open = (along) => {
        // sizes are in quarter inches, so sample in the middle of each quarter
        for (let out = d - 0.125; out > 0; out -= 0.25) {
          const [x, z] = onWall(f, s, m.w, along, out);
          const covered = !inRoom(x, z) || cols.some((b) => inBox(b, x, z)) ||
            boxes.some((b) => !(b.wall === k && b.index === i) && inBox(b, x, z));
          if (covered) { const o = d - out - 0.125; return o < 0.5 ? 0 : +o.toFixed(2); }
        }
        return d;
      };
      // where a cabinet on the next wall stands in front of this one (an inside corner), the
      // front length stops where that cabinet's crown begins, so the two meet in the corner
      const other = (x, z) => boxes.some((b) => b.wall !== k && inBox(b, x, z));
      const trim = (from, dir) => {
        let a = 0;
        while (a < m.w && other(...onWall(f, s, m.w, from + dir * (a + 0.125), d + 0.5))) a += 0.25;
        return a > 0 ? Math.max(0, a + 0.75 - back) : 0;
      };
      const cutLo = trim(0, 1), cutHi = trim(m.w, -1);
      // an end tucked behind the next wall's cabinets can't be seen, so it gets no return
      const r = { d, w: m.w, lo: cutLo ? 0 : open(-0.5), hi: cutHi ? 0 : open(m.w + 0.5), cutLo, cutHi };
      s += m.w;
      return r;
    });
  }
  // corner units: the two ends of the L are open unless a cabinet stands beside them
  plan.corners = {};
  for (const side of ["left", "right"]) {
    const c = cornerOn(design, side);
    if (!c) continue;
    const cc = cornerByCode[c.code], S = cc.size, d = DEPTHS[cc.depth].inches;
    const mx = (x) => (side === "left" ? x : W - x);
    const covered = (x, z) => !inRoom(x, z) || cols.some((b) => inBox(b, x, z)) || boxes.some((b) => b.wall !== `c${side}` && inBox(b, x, z));
    const open = (at) => {
      for (let out = d - 0.125; out > 0; out -= 0.25) {
        if (covered(...at(out))) { const o = d - out - 0.125; return o < 0.5 ? 0 : +o.toFixed(2); }
      }
      return d;
    };
    // a: the end facing along the back wall; b: the end facing along the side wall
    plan.corners[side] = { size: S, d, a: open((out) => [mx(S + 0.5), out]), b: open((out) => [mx(out), S + 0.5]) };
  }
  return plan;
}

// The crown as one line of the order: total length, rounded up to whole 8' lengths with
// 10% for miters and cutting.
export function crownItem(design) {
  const cr = crownOf(design);
  const plan = crownPlan(design);
  if (!cr || !plan) return null;
  let inches = 0;
  for (const k of activeWalls(design)) for (const p of plan[k]) inches += Math.max(0, p.w - p.cutLo - p.cutHi) + p.lo + p.hi;
  for (const c of Object.values(plan.corners)) inches += 2 * (c.size - c.d) + c.a + c.b;
  if (inches <= 0) return null;
  const sticks = Math.ceil((inches * 1.1) / CROWN_STICK);
  const parts = [[cr.part, sticks]];
  return {
    wall: "Top of the cabinets", crown: true, code: `CROWN-${design.crown.toUpperCase()}`,
    name: `${cr.name} crown moulding, ${Math.ceil(inches / 12)} ft (${sticks} × 8')`,
    parts, price: sumParts(parts), inches,
  };
}

// Fixed things in the room that cabinets can't go over.
function roomBlocks(design) {
  const out = [];
  const front = isWalk(design);
  const custom = isCustom(design);
  const top = cabinetTop(design);
  design.openings.forEach((o, i) => {
    if (custom ? !design.walls[o.wall] : o.wall === "front" ? !front : o.wall !== "back" && !front) return;
    if (o.kind === "window" && o.sill >= top) return;
    out.push({ label: openingLabel(o) + (o.kind === "door" && o.swing !== "out" ? " (and its swing)" : ""), wall: `o${i}`, ...openingBox(design, o) });
  });
  design.obstacles.forEach((b, i) => {
    if (b.kind === "soffit" && b.bottom >= top) return;
    out.push({ label: b.kind === "column" ? "the column" : `the soffit (${b.bottom}" high)`, wall: `b${i}`, x: [b.x, b.x + b.w], z: [b.z, b.z + b.d] });
  });
  return out;
}

// Everything that stops the closet from going in: a run longer than its wall,
// cabinets taking the same floor space, or cabinets over a window, door, column,
// soffit or under a low or sloped ceiling.
export function collisions(design) {
  const out = [];
  const geo = wallGeometry(design);
  for (const [k, g] of Object.entries(geo)) {
    if (g.free < -0.001) out.push(`${wallRef(k).replace(/^./, (c) => c.toUpperCase())} would be over by ${+(-g.free).toFixed(2)}".`);
  }
  const boxes = footprints(design);
  const hasCab = boxes.length > 0;
  const top = cabinetTop(design);
  if (hasCab && design.ceiling < top) out.push(`The ${design.ceiling}" ceiling is lower than the ${topLabel(design)}.`);
  const hit = (a, b) => a[0] < b[1] - 0.01 && b[0] < a[1] - 0.01;
  const all = [...boxes, ...roomBlocks(design)];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (a.wall === b.wall || (!a.cab && !b.cab)) continue;
      if (hit(a.x, b.x) && hit(a.z, b.z)) out.push(`${a.label[0].toUpperCase()}${a.label.slice(1)} would hit ${b.label}.`);
    }
  }
  if (isCustom(design)) {
    for (const b of boxes) if (!boxInShape(design.shape.pts, b)) out.push(`${b.label[0].toUpperCase()}${b.label.slice(1)} would go through a wall.`);
  }
  if (design.slope && design.ceiling >= top) {
    for (const b of boxes) {
      const low = lowestCeiling(design, b);
      if (low < top - 0.01) out.push(`${b.label[0].toUpperCase()}${b.label.slice(1)} would be under the sloped ceiling (${low}" high there).`);
    }
  }
  return [...new Set(out)];
}

// The problems in `now` that a change made: ones that were not there before, or a wall that
// is over by more than it was. A wall that is still too full but less so is not a new problem,
// so removing or narrowing a cabinet on it goes through.
export function newProblems(before, now) {
  const over = (m) => { const x = /^(.*) would be over by ([\d.]+)"\.$/.exec(m); return x ? [x[1], +x[2]] : null; };
  const was = new Map(before.map(over).filter(Boolean));
  return now.filter((m) => {
    const o = over(m);
    if (o) return !was.has(o[0]) || o[1] > was.get(o[0]) + 0.001;
    return !before.includes(m);
  });
}

// Which cabinets are in trouble, for drawing them red: "back:2", "corner:left".
export function clashSet(design) {
  const out = new Set();
  const key = (b) => (b.wall.startsWith("c") && b.index == null ? `corner:${b.wall.slice(1)}` : `${b.wall}:${b.index}`);
  const geo = wallGeometry(design);
  for (const [k, g] of Object.entries(geo)) {
    if (g.free >= -0.001) continue;
    let s = g.start;
    design.walls[k].modules.forEach((m, i) => { s += m.w; if (s > g.end + 0.001) out.add(`${k}:${i}`); });
  }
  const boxes = footprints(design);
  const top = cabinetTop(design);
  if (boxes.length && design.ceiling < top) boxes.forEach((b) => out.add(key(b)));
  const hit = (a, b) => a[0] < b[1] - 0.01 && b[0] < a[1] - 0.01;
  const all = [...boxes, ...roomBlocks(design)];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j];
      if (a.wall === b.wall || (!a.cab && !b.cab)) continue;
      if (hit(a.x, b.x) && hit(a.z, b.z)) { if (a.cab) out.add(key(a)); if (b.cab) out.add(key(b)); }
    }
  }
  if (isCustom(design)) for (const b of boxes) if (!boxInShape(design.shape.pts, b)) out.add(key(b));
  if (design.slope && design.ceiling >= top) for (const b of boxes) if (lowestCeiling(design, b) < top - 0.01) out.add(key(b));
  return out;
}

export function problems(design) {
  return collisions(design).map((m) => m.replace(" would be ", " is ").replace(" would hit ", " hits ") + " Move, narrow or remove that module, or change the room.");
}

// --- share links ---------------------------------------------------------------
export function encode(design) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(design))));
}

// A link or saved design comes from outside the app, so nothing in it is trusted: decode()
// rebuilds the design field by field. Anything it can't make sense of is dropped or put back
// to its default; text only gets through if it is one of the app's own keys, and every
// number is a real number within the sizes the app allows.
const own = (o, k) => typeof k === "string" && Object.hasOwn(o, k);
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v, lo, hi, def) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
const nearest = (list, v) => list.reduce((a, w) => (Math.abs(w - v) < Math.abs(a - v) ? w : a));
export const LIMITS = { wall: [15, 400], modules: 60, openings: 40, obstacles: 40, shapeWalls: 40, coord: 2400 };

function cleanModule(m) {
  if (!isObj(m)) return null;
  const custom = isObj(m.custom) ? normalizeCustom(m.custom) : null;
  if (!own(styleById, m.style) && !custom) return null;
  const style = own(styleById, m.style) ? m.style : "5s";
  const s = styleById[style];
  const out = { style, w: 0, depth: own(DEPTHS, m.depth) ? m.depth : "S", hinge: m.hinge === "R" ? "R" : "L" };
  if (s.filler) { out.w = clampFiller(num(m.w, 0, 1000, FILLER_MIN)); return out; }
  if (custom) out.custom = custom;
  else if (!s.depths.includes(out.depth)) out.depth = s.depths[0];
  const widths = custom ? WIDTHS : s.widths;
  out.w = nearest(widths, num(m.w, 0, 1000, widths[0]));
  return out;
}
function cleanWall(w, defWidth) {
  const o = isObj(w) ? w : {};
  const out = {
    width: num(o.width, LIMITS.wall[0], LIMITS.wall[1], defWidth),
    modules: (Array.isArray(o.modules) ? o.modules : []).slice(0, LIMITS.modules).map(cleanModule).filter(Boolean),
  };
  if (own(DEPTHS, o.depth)) out.depth = o.depth;
  if (o.align === "end") out.align = "end";
  else if (typeof o.offset === "number" && o.offset > 0) out.offset = Math.round(num(o.offset, 0, LIMITS.wall[1], 0) * 4) / 4;
  return out;
}
function cleanShape(sh) {
  if (!isObj(sh) || !Array.isArray(sh.pts) || !Array.isArray(sh.ids)) return null;
  const N = sh.pts.length;
  if (N < 4 || N > LIMITS.shapeWalls || sh.ids.length !== N) return null;
  const pts = [];
  for (const p of sh.pts) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= LIMITS.coord)) return null;
    pts.push([+p[0].toFixed(3), +p[1].toFixed(3)]);
  }
  if (!sh.ids.every((k) => isShapeWall(k) && k.length <= 7) || new Set(sh.ids).size !== N || !shapeOk(pts)) return null;
  const out = { pts, ids: [...sh.ids], next: Math.max(num(sh.next, 0, 1e6, 0) | 0, ...sh.ids.map((k) => +k.slice(1) + 1)) };
  if (Array.isArray(sh.lead)) out.lead = sh.lead.filter((k) => out.ids.includes(k));
  return out;
}
function cleanCorner(c) {
  if (!isObj(c) || !own(cornerByCode, c.code)) return null;
  const interior = CORNER_INTERIORS.find((i) => i.id === c.interior && (!i.only || i.only === c.code));
  return interior ? { code: c.code, interior: interior.id } : null;
}
// Keep a window or door on its wall and within sensible sizes. Changes `o` in place.
export function tidyOpening(design, o) {
  const def = OPENING_DEFAULTS[o.kind];
  const len = wallLength(design, o.wall);
  o.w = Math.min(num(o.w, 12, LIMITS.wall[1], def.w), Math.max(1, len));
  o.h = num(o.h, 12, CEILING.max, def.h);
  o.sill = o.kind === "door" ? 0 : num(o.sill, 0, CEILING.max, def.sill);
  o.at = +num(o.at, 0, Math.max(0, len - o.w), 0).toFixed(2);
  o.swing = o.swing === "out" ? "out" : "in";
  return o;
}
// Keep a column or soffit to sensible sizes. Changes `b` in place.
export function tidyObstacle(b) {
  const def = OBSTACLE_DEFAULTS[b.kind];
  b.x = num(b.x, 0, LIMITS.coord, 0);
  b.z = num(b.z, 0, LIMITS.coord, 0);
  b.w = num(b.w, 1, LIMITS.wall[1], def.w);
  b.d = num(b.d, 1, LIMITS.wall[1], def.d);
  if (b.kind === "soffit") b.bottom = num(b.bottom, 0, CEILING.max, def.bottom); else delete b.bottom;
  return b;
}

export function decode(text) {
  let raw;
  try { raw = JSON.parse(decodeURIComponent(escape(atob(text)))); } catch { return null; }
  if (!isObj(raw) || !isObj(raw.walls) || !isObj(raw.walls.back) || !(raw.layout || raw.type)) return null;
  const d = defaultDesign();
  // designs saved before walk-ins could take any wall mix
  const old = typeof raw.layout === "string" ? PRESETS[{ reach: "reach", L: "Lleft", U: "U" }[raw.layout] || "reach"] : null;
  const shape = !old && raw.type === "custom" ? cleanShape(raw.shape) : null;
  d.type = old ? old.type : shape ? "custom" : raw.type === "walk" ? "walk" : "reach";
  const cab0 = isObj(raw.cab) ? raw.cab : {};
  d.cab = Object.fromEntries(SIDES.map((k) => [k, old ? old.cab.includes(k) : cab0[k] === true]));
  d.walls = {};
  for (const k of SIDES) d.walls[k] = cleanWall(raw.walls[k], k === "back" ? 96 : 72);
  d.walls.left.width = d.walls.right.width = Math.max(d.walls.left.width, d.walls.right.width);
  if (shape) {
    d.shape = shape;
    for (const k of shape.ids) { d.cab[k] = cab0[k] === true; d.walls[k] = cleanWall(raw.walls[k], 0); }
    syncShapeWalls(d);
  }
  // a room always has cabinets on at least one wall
  if (!activeWalls(d).length) d.cab[shape ? shape.ids[0] : "back"] = true;
  const corners = isObj(raw.corners) ? raw.corners : {};
  d.corners = { left: cleanCorner(corners.left), right: cleanCorner(corners.right) };
  const room = isObj(raw.room) ? raw.room : {};
  d.room = { wall: own(ROOM_WALLS, room.wall) ? room.wall : "white", floor: own(ROOM_FLOORS, room.floor) ? room.floor : "oak", decor: room.decor !== false };
  // Artisan sells one crown for closets. Designs saved with an earlier profile keep a crown: the flat one.
  d.crown = own(CROWNS, raw.crown) ? raw.crown : RETIRED_CROWNS.includes(raw.crown) ? "flat" : null;
  d.wallT = num(raw.wallT, WALL_T.min, WALL_T.max, WALL_T.def);
  d.ceiling = typeof raw.ceiling === "number" && raw.ceiling >= CEILING.min && raw.ceiling <= CEILING.max ? raw.ceiling : CEILING.def;
  const sl = raw.slope;
  d.slope = !shape && isObj(sl) && SIDES.includes(sl.wall) && typeof sl.run === "number" && sl.run > 0 && typeof sl.knee === "number" && Number.isFinite(sl.knee)
    ? { wall: sl.wall, knee: num(sl.knee, 0, CEILING.max, 48), run: num(sl.run, 1, LIMITS.wall[1], 36) } : null;
  const onRoom = (k) => (shape ? shape.ids.includes(k) : own(BASE_NAMES, k));
  d.openings = (Array.isArray(raw.openings) ? raw.openings : []).slice(0, LIMITS.openings)
    .filter((o) => isObj(o) && own(OPENING_DEFAULTS, o.kind) && onRoom(o.wall))
    .map((o) => tidyOpening(d, { wall: o.wall, kind: o.kind, w: o.w, h: o.h, sill: o.sill, swing: o.swing, at: o.at }));
  d.obstacles = (Array.isArray(raw.obstacles) ? raw.obstacles : []).slice(0, LIMITS.obstacles)
    .filter((b) => isObj(b) && own(OBSTACLE_DEFAULTS, b.kind))
    .map((b) => tidyObstacle({ kind: b.kind, x: b.x, z: b.z, w: b.w, d: b.d, bottom: b.bottom }));
  return d;
}

// ---- the design in words ------------------------------------------------------------------
// For people who can't use the pictures: the room, then each wall's cabinets in order.
// Returns { short, lines }. `short` is one sentence; `lines` is the full description.
export function describeDesign(design) {
  const d = design;
  const geo = wallGeometry(d);
  const walls = activeWalls(d);
  const custom = isCustom(d);
  const inches = (n) => fmtIn(+(+n).toFixed(2), { feet: false });
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const lines = [];

  const room = custom
    ? `Custom room with ${d.shape.ids.length} walls, ${inches(shapeBox(d).W)} by ${inches(shapeBox(d).D)} overall`
    : isWalk(d)
      ? `${layoutName(d)}. The room is ${inches(d.walls.back.width)} wide and ${inches(roomDepth(d))} deep`
      : `${layoutName(d)} closet, ${inches(d.walls.back.width)} wide`;
  lines.push(`${room}, with a ${inches(d.ceiling)} ceiling.`);

  let count = 0;
  for (const side of ["left", "right"]) {
    const c = cornerOn(d, side);
    if (!c) continue;
    const info = cornerInfo(c);
    count++;
    lines.push(`Back-${side} corner: ${info.name}, part ${info.code}.`);
  }
  for (const k of walls) {
    const mods = d.walls[k].modules;
    const order = custom ? "in order along the wall" : k === "back" ? "from left to right" : "from the back of the room toward the front";
    const free = +geo[k].free.toFixed(2);
    const lead = geo[k].lead, after = +(free - lead).toFixed(2);
    const room = free > 0
      ? (lead > 0.01 ? ` ${inches(lead)} is left open before the cabinets${after > 0.01 ? ` and ${inches(after)} after them` : ", which stand against the far end"}.` : ` ${inches(free)} of the wall is left open.`)
      : free < 0 ? ` The cabinets are ${inches(-free)} too wide for the wall.` : " The wall is full.";
    if (!mods.length) { lines.push(`${WALL_NAMES[k]}: no cabinets yet.`); continue; }
    count += mods.filter((m) => !styleById[m.style].filler).length;
    const list = mods.map((m) => {
      const info = moduleInfo(m);
      return styleById[m.style].filler ? `a ${inches(m.w)} filler strip` : `${info.name}, ${inches(m.w)} wide, part ${info.code}`;
    });
    lines.push(`${WALL_NAMES[k]}, ${order}: ${list.join("; ")}.${room}`);
  }

  const crown = crownItem(d);
  lines.push(crown ? `Crown moulding: ${CROWNS[d.crown].name}, about ${Math.ceil(crown.inches / 12)} feet. With it the closet is ${inches(cabinetTop(d))} tall.` : `No crown moulding. The cabinets are ${inches(HEIGHT)} tall.`);

  const shown = d.openings.filter((o) => custom || isWalk(d) || o.wall === "back");
  for (const o of shown) {
    const from = custom ? "the start of the wall" : o.wall === "left" || o.wall === "right" ? "the back" : "the left";
    const extra = o.kind === "window" ? `, with its sill ${inches(o.sill)} from the floor` : o.swing === "out" ? ", opening outward or sliding" : ", swinging into the closet";
    lines.push(`${o.kind === "window" ? "Window" : "Door"} on ${wallRef(o.wall)}: ${inches(o.w)} wide and ${inches(o.h)} high, ${inches(o.at)} from ${from}${extra}.`);
  }
  for (const b of d.obstacles) {
    lines.push(`${b.kind === "column" ? "Column" : `Soffit with its underside at ${inches(b.bottom)}`}: ${inches(b.w)} by ${inches(b.d)}, ${inches(b.x)} from the left and ${inches(b.z)} from the back.`);
  }
  if (d.slope && !custom) lines.push(`Sloped ceiling: it comes down to ${inches(d.slope.knee)} at ${wallRef(d.slope.wall)} over ${inches(d.slope.run)}.`);

  const st = storageSummary(d);
  const feet = (n) => `${+(n / 12).toFixed(1)} feet`;
  const holds = [
    st.rods ? `${feet(st.hangIn)} of hanging rod` : "",
    st.shelves ? `${plural(st.shelves, "shelf", "shelves")}, ${feet(st.shelfIn)} in all` : "",
    st.drawers ? plural(st.drawers, "drawer") : "",
    st.shoePairs ? `shoe shelves for about ${plural(st.shoePairs, "pair")}` : "",
  ].filter(Boolean);
  if (holds.length) lines.push(`Storage: ${holds.join("; ")}.`);

  const probs = problems(d);
  lines.push(probs.length ? `${plural(probs.length, "problem")} to fix: ${probs.join(" ")}` : "No problems found.");

  const short = `${custom ? "Custom room" : layoutName(d)} with ${plural(count, "cabinet")} on ${plural(walls.length, "wall")}${crown ? ` and ${CROWNS[d.crown].name.toLowerCase()} crown moulding` : ""}${probs.length ? `. ${plural(probs.length, "problem")} to fix` : ""}.`;
  return { short, lines };
}

// ---- storage summary ------------------------------------------------------------------------
// What the closet holds, counted from the interiors: hanging length, shelves, drawers, shoes.
// Hanging and shelf lengths are the inside width of each cabinet. Shoe pairs are an estimate.
export const SHOE_TIERS = 5;      // slanted shelves in a shoe rack
export const SHOE_PAIR_WIDTH = 7.5; // inches of shelf one pair takes, side by side
export function storageSummary(design) {
  const s = { hangIn: 0, rods: 0, shelves: 0, shelfIn: 0, drawers: 0, shoeShelves: 0, shoePairs: 0 };
  const add = (look, inside) => {
    const rods = (look.rods || []).length, shelves = (look.shelves || []).length;
    s.rods += rods; s.hangIn += rods * inside;
    s.shelves += shelves; s.shelfIn += shelves * inside;
    if (look.drawers) s.drawers += 3;
    if (look.shoe) { s.shoeShelves += SHOE_TIERS; s.shoePairs += SHOE_TIERS * Math.max(1, Math.floor(inside / SHOE_PAIR_WIDTH)); }
  };
  for (const k of activeWalls(design)) {
    for (const m of design.walls[k].modules) {
      if (styleById[m.style].filler) continue;
      add(moduleInfo(m).look, m.w - 2 * T);
    }
  }
  for (const side of ["left", "right"]) {
    const c = cornerOn(design, side);
    if (!c) continue;
    const cc = cornerByCode[c.code];
    // a corner unit has a rod (or shelf) along each of its two wings
    const look = cornerInfo(c).look, wing = cc.size - DEPTHS[cc.depth].inches - T;
    add({ rods: [...(look.rods || []), ...(look.rods || [])], shelves: look.shelves }, wing);
  }
  s.hangIn = +s.hangIn.toFixed(2); s.shelfIn = +s.shelfIn.toFixed(2);
  return s;
}

// ---- mirror and flip ------------------------------------------------------------------------
// Cabinets on a side wall run from the back of the room to the front, so the wall opposite takes
// the same order with each door hinged on the other side.
const flipped = (m) => ({ ...JSON.parse(JSON.stringify(m)), hinge: m.hinge === "R" ? "L" : "R" });
export const OPPOSITE = { left: "right", right: "left" };
// The wall that `k` can be mirrored onto, or null.
export function mirrorTarget(design, k) {
  const to = OPPOSITE[k];
  return !isCustom(design) && isWalk(design) && to && design.cab[k] && design.cab[to] ? to : null;
}
export function mirrorWall(design, from) {
  const to = mirrorTarget(design, from);
  if (!to) return null;
  design.walls[to].modules = design.walls[from].modules.map(flipped);
  design.walls[to].depth = design.walls[from].depth;
  // side walls are both measured from the back, so the mirror image sits the same distance along
  delete design.walls[to].offset; delete design.walls[to].align;
  if (design.walls[from].offset) design.walls[to].offset = design.walls[from].offset;
  if (design.walls[from].align) design.walls[to].align = design.walls[from].align;
  return to;
}
// Turn one wall's run around: first cabinet becomes last, hinges swap sides.
export function flipWall(design, k) {
  const wall = design.walls[k];
  if (!wall) return false;
  const g = wallGeometry(design)[k];
  wall.modules = wall.modules.map(flipped).reverse();
  if (g && g.lead > 0) setRunLead(design, k, g.free - g.lead); // the gaps at the two ends swap as well
  return true;
}
