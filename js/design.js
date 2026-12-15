// The design: room, walls, modules, corners. Pure data and math, no DOM.
import { T, DEPTHS, HEIGHT, styleById, cornerByCode, cornerParts, cornerCode, CORNER_INTERIORS, FILLER_MAX, FILLER_MIN, clampFiller, customLook, customOrder, customCode, customName, normalizeCustom, customFromLook, customProblems, STYLES, CROWNS, CROWN_STICK, WIDTHS } from "./catalog.js";
import { priceOf, sumPrices } from "./pricing.js";
import { fmtIn } from "./units.js";
import { allowedWidths, fillWidths, doorLeaves, INSIDE_FLOOR } from "./catalog.js";
import { namedShelves } from "./catalog.js";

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
// Cabinet colors. Slab Oak is Artisan's in-stock color and what the price list is for; the others are a
// short pick from Artisan's Betulla door-color catalog (Designer TFL), made to order, priced by Artisan.
// The swatch colors are read off the catalog's pictures, so they are close, not exact.
export const FINISHES = {
  oak: { name: "Slab Oak", code: "", color: "#c39a68", grain: true, stock: true },
  white: { name: "Classic White", code: "W960 ST7", color: "#f3f2ea", grain: false },
  cashmere: { name: "Cashmere Grey", code: "U702 ST9", color: "#d6c8bb", grain: false },
  dust: { name: "Dust Grey", code: "U732 ST9", color: "#7e7e7c", grain: false },
  green: { name: "Stone Green", code: "U665 ST9", color: "#4b5b5a", grain: false },
  black: { name: "Black", code: "U999 ST7", color: "#232325", grain: false },
  rovato: { name: "Light Natural Rovato Oak", code: "H3322 ST17", color: "#bb9f7d", grain: true },
  walnut: { name: "Natural Dimaro Walnut", code: "H7604 ST17", color: "#97806d", grain: true },
};
export const finishOf = (design) => FINISHES[design.finish] || FINISHES.oak;
export const madeToOrder = (design) => !finishOf(design).stock;
export const finishText = (design) => {
  const f = finishOf(design);
  return f.stock ? "Slab Oak (in stock)" : `${f.name} (${f.code}), made to order: Artisan confirms the price for this color`;
};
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
// Returns how many cabinets of a custom room this layout leaves out (0 from any other room).
export function applyPreset(design, key) {
  const p = PRESETS[key];
  let left = 0;
  if (isCustom(design)) {
    // back to a box room: drop the custom walls' cabinets and openings
    // The box room still has the cabinets it had before it became a custom room. They come back
    // only if the custom room still holds the cabinets it started with: the same ones (Custom room)
    // or none at all (a start shape or a drawn room). Otherwise cabinets the customer has since
    // taken out or changed would return, so the box room starts without them.
    const bag = (keys) => keys.flatMap((k) => design.walls[k].modules.map(({ pos, ...m }) => JSON.stringify(m))).sort().join();
    const kept = SIDES.filter((k) => design.cab[k]);
    if (bag(design.shape.ids) !== (design.shape.blank ? "" : bag(kept))) {
      left = design.shape.ids.reduce((n, k) => n + design.walls[k].modules.length, 0);
      for (const k of kept) design.walls[k].modules = [];
      design.corners = { left: null, right: null };
    }
    // its sloped ceiling, windows and doors (and the columns and soffits a start shape cleared) come back as they were
    const box = design.shape.box;
    for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
    for (const k of Object.keys(design.cab)) if (isShapeWall(k)) delete design.cab[k];
    design.openings = box ? box.openings : design.openings.filter((o) => !isShapeWall(o.wall));
    if (box?.obstacles) design.obstacles = box.obstacles;
    if (box?.slope) design.slope = { ...box.slope, knee: Math.min(box.slope.knee, design.ceiling) };
    delete design.shape;
  }
  design.type = p.type;
  for (const k of SIDES) design.cab[k] = p.cab.includes(k);
  if (p.type === "reach") design.openings = design.openings.filter((o) => o.wall === "back");
  if (p.type === "walk" && !design.openings.some((o) => o.wall === "front")) {
    const W = design.walls.back.width;
    design.openings.push({ wall: "front", kind: "door", ...OPENING_DEFAULTS.door, at: +Math.max(0, (W - 32) / 2).toFixed(2) });
  }
  return left;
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
  // a column or soffit left outside by a wall that moved in stays against that wall, as a link reads it (tidyObstacle)
  for (const b of design.obstacles) { b.x = Math.max(0, +(b.x - x0).toFixed(3)); b.z = Math.max(0, +(b.z - z0).toFixed(3)); }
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
  if (design.shape.pts.length + 2 > LIMITS.shapeWalls) return false; // a jog adds two walls; decode() refuses a room with more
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
  const xs = wallGeometry(design)[w.k]?.xs || [];
  let cut = mods.length;
  for (let j = 0; j < mods.length; j++) if (xs[j] + mods[j].w > mid + 0.01) { cut = j; break; }
  const moved = mods.splice(cut);
  moved.forEach((m, j) => { m.pos = Math.max(0, +(xs[cut + j] - mid).toFixed(2)); }); // each stays where it stands along the wall
  trial.walls[b] = { width: w.len - mid, modules: moved };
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

// What a box room has that a custom room can't keep: set aside in the custom room (shape.box),
// so that picking a layout again brings it back (applyPreset).
const boxAside = (design) => JSON.parse(JSON.stringify({ openings: design.openings, ...(design.slope ? { slope: design.slope } : {}) }));

// Start a custom room from one of ROOM_SHAPES. Cabinets are cleared; windows and doors too,
// except an entry door.
export function applyShape(design, key) {
  const t = ROOM_SHAPES[key];
  startShape(design, t.pts, t.cab, t.door);
}
// Make `pts` the room: wall `cab` gets cabinets, wall `door` (if any) gets the entry door.
function startShape(design, pts, cab, door) {
  const ids = pts.map((_, i) => `w${i + 1}`);
  // the box room stays set aside; a room that starts empty gives its cabinets back if it is left empty
  const box = isCustom(design) ? design.shape?.box : boxAside(design);
  if (box && !box.obstacles) box.obstacles = JSON.parse(JSON.stringify(design.obstacles || []));
  // a custom room whose cabinets the customer changed never gives the box room's back (R05), whatever shape follows
  const bag = (keys) => keys.flatMap((k) => design.walls[k].modules.map(({ pos, ...m }) => JSON.stringify(m))).sort().join();
  const blank = !isCustom(design) || !!design.shape.blank || bag(design.shape.ids) === bag(SIDES.filter((k) => design.cab[k]));
  design.type = "custom";
  design.shape = { pts: pts.map((p) => [...p]), ids, next: ids.length + 1, ...(blank ? { blank } : {}), ...(box ? { box } : {}) };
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
  fixPlaces(old);
  const oldGeo = wallGeometry(old); // where every cabinet stands now, to keep it there
  const keys = ["back", "right", "front", "left"];
  const ids = ["w1", "w2", "w3", "w4"];
  for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
  design.type = "custom";
  // the back wall goes into both corners, as in the box rooms; the left wall's cabinets stay at the back
  design.shape = { pts: [[0, 0], [W, 0], [W, RD], [0, RD]], ids, next: 5, lead: ["w1"], box: boxAside(old) };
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
  // Each cabinet keeps its spot in the room. The left wall now runs from the front to the back,
  // so its cabinets are measured from the other end.
  keys.forEach((k, i) => {
    const mods = design.walls[ids[i]].modules;
    if (!mods.length || !oldGeo[k]) return;
    mods.forEach((m) => delete m.pos);
    const g = wallGeometry(design)[ids[i]];
    const n = mods.length, xs = oldGeo[k].xs;
    mods.forEach((m, j) => {
      const along = k === "left" ? RD - (xs[n - 1 - j] + m.w) : xs[j];
      m.pos = Math.max(0, +(along - g.runStart).toFixed(2));
    });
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
// The part of a column or soffit that is really there: { x, z, y0 } on the floor and its bottom, or
// null. A soffit is there wherever its bottom is more than 1/2" below the ceiling. Under a sloped
// ceiling that can be only the part farther from the low wall. The clash test, the 3D view, the front
// drawing and the floor plan all use this part.
export function obstaclePart(design, b) {
  const x = [b.x, b.x + b.w], z = [b.z, b.z + b.d];
  if (b.kind !== "soffit") return { x, z, y0: 0 };
  const c = design.ceiling || CEILING.def, s = design.slope, y0 = b.bottom;
  if (c - y0 <= 0.5) return null;
  if (s && s.knee - y0 <= 0.5) {
    const cut = (s.run * (y0 + 0.5 - s.knee)) / (c - s.knee); // how far from the low wall the ceiling is 1/2" above the bottom
    if (s.wall === "back") z[0] = Math.max(z[0], cut);
    else if (s.wall === "left") x[0] = Math.max(x[0], cut);
    else x[1] = Math.min(x[1], design.walls.back.width - cut);
    if (x[1] - x[0] < 0.01 || z[1] - z[0] < 0.01) return null;
  }
  return { x, z, y0 };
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
// Each cabinet remembers its own spot: `pos`, inches from the start of its wall's run. Nothing
// moves a cabinet but the customer, so taking one out leaves a gap and the others stay put.
// Where two would overlap (a cabinet grew, or one was put in between), the later one is pushed
// along just far enough, and if that runs past the end of the wall the ones before it are pulled
// back into any gaps. A cabinet without a `pos` (new, or from an older saved design) goes right
// after the one before it. Older designs slid the whole run with `offset` or `align: "end"`;
// those still place a run whose first cabinet has no `pos`.
const q4 = (v) => Math.round(v * 4) / 4;
const leadOf = (wall, free) => (free <= 0 ? 0 : wall.align === "end" ? free : Math.min(Math.max(0, +wall.offset || 0), free));
// Lay out one wall's run: fills in g.xs (where each cabinet starts) and the numbers below.
//  used: inches of cabinet; free: inches of the run with no cabinet (gaps included);
//  start: where the first cabinet starts; lead: the gap before it; room: how far the whole
//  group could slide (the gaps at the two ends); opens: every open stretch as [from, length].
function layRun(g, wall) {
  const mods = wall.modules;
  g.space = g.end - g.runStart;
  g.used = mods.reduce((a, m) => a + m.w, 0);
  g.free = +(g.space - g.used).toFixed(2);
  const legacy = leadOf(wall, g.free);
  const forward = [];
  mods.forEach((m, i) => {
    const prevEnd = i ? forward[i - 1] + mods[i - 1].w : g.runStart;
    const want = typeof m.pos === "number" ? g.runStart + m.pos : i ? prevEnd : g.runStart + legacy;
    forward.push(Math.max(want, prevEnd));
  });
  // past the far end: pull back into the gaps, as far as the start of the run
  let xs = forward.slice(), lim = g.end;
  for (let i = mods.length - 1; i >= 0; i--) { xs[i] = Math.min(xs[i], lim - mods[i].w); lim = xs[i]; }
  if (mods.length && xs[0] < g.runStart - 0.001) { // too long for the wall: packed from the start, running over the end
    let at = g.runStart;
    xs = mods.map((m) => { const x = at; at += m.w; return x; });
  }
  g.xs = xs.map((x) => +x.toFixed(2));
  const ends = mods.map((m, i) => g.xs[i] + m.w);
  g.start = mods.length ? g.xs[0] : g.runStart;
  g.lead = +(g.start - g.runStart).toFixed(2);
  const last = mods.length ? ends[ends.length - 1] : g.runStart;
  g.tail = +(g.end - last).toFixed(2);
  g.room = +(g.lead + Math.max(0, g.tail)).toFixed(2);
  const opens = [[g.runStart, g.start - g.runStart]];
  for (let i = 1; i < mods.length; i++) opens.push([ends[i - 1], g.xs[i] - ends[i - 1]]);
  opens.push([last, g.end - last]);
  g.opens = opens.filter(([, len]) => len > 0.01).map(([a, len]) => [+a.toFixed(2), +len.toFixed(2)]);
  return g;
}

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
    geo[k].runStart = geo[k].start;
    layRun(geo[k], design.walls[k]);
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
    geo[w.k] = layRun({ runStart, end }, design.walls[w.k]);
  });
  return geo;
}

// --- depth -------------------------------------------------------------------
// Styles that only come in one depth swap to their nearest match.
const DEPTH_SWAP = { door2hr: "door", glasshr: "glass", "3gdrhr": "3gdr", shoe: "5s" };

// Change one module's depth. Returns the old style name if the style had to change, or
// DOORS_OFF when a custom interior lost its doors (doors over a rod only come 23.75" deep).
export const DOORS_OFF = "Custom doors over hanging";
export function setModuleDepth(m, depth) {
  if (m.depth === depth) return null;
  if (m.custom) {
    const off = depth === "S" && m.custom.doors && m.custom.rods.length;
    // An interior that is exactly a catalog cabinet is shown and sold as that cabinet, so where
    // its doors would have to come off it changes the way that cabinet does and keeps them.
    const same = off && !styleById[m.style]?.filler ? matchStyle(m.w, m.depth, m.custom) : null;
    if (!same) {
      m.depth = depth;
      if (off) { m.custom.doors = null; return DOORS_OFF; }
      return null;
    }
    m.style = same.id;
    delete m.custom;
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

// ---- where cabinets stand -------------------------------------------------------------------
// Put wall k's cabinets at the starts `xs` (one per cabinet, in their order along the wall).
// Is cabinet i on wall k picked? `sel` is { wall, index } or, for a group, also `indices`.
export const picked = (sel, k, i) => !!sel && !sel.corner && sel.wall === k && (sel.indices?.length ? sel.indices.includes(i) : sel.index === i);
export function setPlaces(design, k, xs) {
  const wall = design.walls[k], g = wallGeometry(design)[k];
  if (!wall || !g) return;
  delete wall.offset; delete wall.align;
  wall.modules.forEach((m, i) => { m.pos = Math.max(0, q4(xs[i] - g.runStart)); });
}
// Write down where every cabinet stands now, so later changes (taking one out, a narrower
// one, undo) never move the others. Done after every accepted change.
export function fixPlaces(design) {
  const geo = wallGeometry(design);
  for (const [k, g] of Object.entries(geo)) {
    const wall = design.walls[k];
    if (!wall.modules.length) { delete wall.offset; delete wall.align; continue; }
    setPlaces(design, k, g.xs);
  }
  return design;
}
// A side wall's run starts in front of the back wall's cabinets, so a change there (one taken off
// or made deeper, a corner unit) moves that start. The cabinets on the walls the change did not
// touch stay where they stand: their places are measured again from the new start. One that
// stands where the run can no longer go is pushed along just far enough, like any overlap.
// `before` is the design as it was last accepted. Doing this twice changes nothing more: a wall
// that was measured again no longer matches `before` and is left alone.
export function keepPlaces(before, design) {
  if (!before || isCustom(before) !== isCustom(design)) return design;
  if (isCustom(design) && JSON.stringify(before.shape.pts) !== JSON.stringify(design.shape.pts)) return design; // the walls themselves changed
  const was = wallGeometry(before), now = wallGeometry(design);
  for (const [k, g] of Object.entries(now)) {
    const shift = was[k] ? +(was[k].runStart - g.runStart).toFixed(2) : 0;
    if (!shift) continue;
    const placed = design.walls[k].modules.filter((m) => typeof m.pos === "number"); // one just put on this wall has no place yet
    if (JSON.stringify(placed) !== JSON.stringify(before.walls[k].modules)) continue;
    for (const m of placed) m.pos = Math.max(0, +(m.pos + shift).toFixed(2));
  }
  return design;
}
// Swap cabinets i and i + 1: the pair keeps the stretch of wall it had and the gap between them.
export function swapPlaces(design, k, i) {
  const mods = design.walls[k]?.modules, g = wallGeometry(design)[k];
  if (!mods || !g || i < 0 || i + 1 >= mods.length) return false;
  const a = g.xs[i], gap = g.xs[i + 1] - (a + mods[i].w);
  const xs = g.xs.slice();
  [mods[i], mods[i + 1]] = [mods[i + 1], mods[i]];
  xs[i] = a; xs[i + 1] = a + mods[i].w + gap;
  setPlaces(design, k, xs);
  return true;
}
// Slide every cabinet on wall k together so the first starts `lead` inches along the run
// (within the room at the two ends). Returns where it ended up.
export function setRunLead(design, k, lead) {
  const g = wallGeometry(design)[k];
  if (!g || !design.walls[k].modules.length) return 0;
  const v = Math.max(0, Math.min(q4(+lead || 0), g.room));
  setPlaces(design, k, g.xs.map((x) => x + (v - g.lead)));
  return wallGeometry(design)[k].lead;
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
// of the two runs that meet there, and FRONT_REACH more: a cabinet held by its door or drawer
// fronts (3/4" proud of the box, the handles about 1" more) is held just outside its box.
const FRONT_REACH = 3;
function cornerSquare(design, side) {
  if (cornerOn(design, side)) return cornerByCode[design.corners[side].code].size;
  return Math.max(maxDepth(design.walls.back.modules), maxDepth(design.walls[side].modules)) + FRONT_REACH;
}
// How far along wall k the floor point (x, z) is.
export function alongWall(design, k, x, z) {
  if (isCustom(design)) {
    const w = shapeWalls(design).find((v) => v.k === k);
    return w ? (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1] : 0;
  }
  return k === "back" ? x : z;
}
// The wall a cabinet from wall `from` dragged to floor point (x, z) goes on: the nearest one.
// In a back corner both walls are close, so the nearer one flips with every small move: a
// cabinet dragged into the corner square stays on its own wall until it is past the corner.
export function dropWall(design, from, x, z) {
  if (isCustom(design)) {
    const ws = shapeWalls(design).filter((w) => design.cab[w.k]);
    if (!ws.length) return from;
    const dist = (w) => {
      const t = Math.max(0, Math.min(w.len, (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1]));
      return Math.hypot(x - (w.A[0] + w.u[0] * t), z - (w.A[1] + w.u[1] * t));
    };
    return ws.reduce((a, b) => (dist(b) < dist(a) ? b : a)).k;
  }
  const walls = activeWalls(design);
  const W = design.walls.back.width;
  const dist = { back: z, left: x, right: W - x };
  if (!walls.length) return from;
  let wall = walls.reduce((a, k) => (dist[k] < dist[a] ? k : a), walls[0]);
  const side = wall === "back" ? from : wall;
  if (wall !== from && from !== undefined && (side === "left" || side === "right") && walls.includes("back") && walls.includes(side)) {
    const S = cornerSquare(design, side);
    const across = side === "left" ? x : W - x;
    if (across < S && z < S) wall = from;
  }
  return wall;
}
// Where a cabinet dropped at floor point (x, z) would go in the order: { wall, index }.
export function dropTarget(design, from, x, z) {
  const wall = dropWall(design, from.wall, x, z);
  const g = wallGeometry(design)[wall], t = alongWall(design, wall, x, z);
  let index = 0;
  design.walls[wall].modules.forEach((m, i) => { if (!(wall === from.wall && i === from.index) && t > g.xs[i] + m.w / 2) index++; });
  return { wall, index };
}

// ---- dragging -----------------------------------------------------------------------------------
export const DRAG_SNAP = 1.5; // a dragged cabinet clicks against a neighbour or a wall end this close
// Dragging cabinets the way icons move on a phone's home screen. `sel` = { wall, indices }: the
// cabinets being carried (one, or a group picked with ⌘/Shift, moved as a block that keeps its
// own spacing). `grab` is how far along the block it was picked up, `x`, `z` the pointer on the
// floor. Every call starts again from `base`, the design as it was when the drag began, so
// cabinets pushed aside go back to their places once the block moves on.
// Returns the design as it would be if dropped now: the block where it would land, the cabinets
// it lands among moved aside just enough to make room, everything else untouched. `landing` is
// where the block lands ({ wall, indices } in that design), `ghost` where it is drawn under the
// pointer ({ wall, at, xs }), `ok` whether it can be dropped there, and `why` if not.
export function dragPreview(base, sel, x, z, grab = 0) {
  const from = sel.wall, idx = [...new Set(sel.indices)].sort((a, b) => a - b);
  const g0 = wallGeometry(base)[from], src = base.walls[from]?.modules;
  if (!g0 || !src || !idx.length || idx.some((i) => !src[i])) return null;
  const block = idx.map((i) => ({ m: JSON.parse(JSON.stringify(src[i])), off: g0.xs[i] - g0.xs[idx[0]] }));
  const B = block[block.length - 1].off + block[block.length - 1].m.w;
  // take the block out; the cabinets left behind keep their places
  const d = JSON.parse(JSON.stringify(base));
  setPlaces(d, from, g0.xs);
  d.walls[from].modules = d.walls[from].modules.filter((_, i) => !idx.includes(i));
  // so do the cabinets on the other walls, though the block may be what their run starts in front
  // of: now that it is off its wall, and again once it has landed
  const geo0 = wallGeometry(base);
  const stay = (but) => { for (const k of Object.keys(wallGeometry(d))) if (k !== but && geo0[k]) setPlaces(d, k, k === from ? g0.xs.filter((_, i) => !idx.includes(i)) : geo0[k].xs); };
  stay();
  const wall = dropWall(d, from, x, z);
  const g = wallGeometry(d)[wall];
  const mods = d.walls[wall].modules, xs = g.xs.slice();
  const want = alongWall(d, wall, x, z) - grab;
  const ghost = { wall, at: +want.toFixed(2), xs: block.map((b) => +(want + b.off).toFixed(2)) };
  let bx = Math.max(g.runStart, Math.min(want, g.end - B));
  // where it goes in the order: after every cabinet whose middle is before the block's middle. The
  // middle where it is held, not where the wall stops it: carried past the end of the wall, it
  // also passes a narrower cabinet standing there.
  const n = mods.filter((m, i) => xs[i] + m.w / 2 < want + B / 2).length;
  const leftW = mods.slice(0, n).reduce((a, m) => a + m.w, 0), rightW = mods.slice(n).reduce((a, m) => a + m.w, 0);
  const lo = g.runStart + leftW, hi = g.end - B - rightW;
  const fail = (why) => ({ design: base, ok: false, why, landing: { wall: from, indices: idx }, ghost }); // let go, it goes back
  if (lo > hi + 0.001) return fail(`There isn’t room for ${block.length > 1 ? "these cabinets" : "it"} on ${wallRef(wall)}.`);
  // click against a neighbour or the end of the run when close, else whole inches
  const stops = [g.runStart, g.end - B];
  if (n > 0) stops.push(xs[n - 1] + mods[n - 1].w);
  if (n < mods.length) stops.push(xs[n] - B);
  const near = stops.filter((s) => Math.abs(s - bx) <= DRAG_SNAP).sort((a, b) => Math.abs(a - bx) - Math.abs(b - bx))[0];
  bx = Math.max(lo, Math.min(hi, near ?? Math.round(bx)));
  // make room: the ones before it are pushed back, the ones after it on, only as far as needed
  let lim = bx;
  for (let i = n - 1; i >= 0; i--) { xs[i] = Math.min(xs[i], lim - mods[i].w); lim = xs[i]; }
  lim = bx + B;
  for (let i = n; i < mods.length; i++) { xs[i] = Math.max(xs[i], lim); lim = xs[i] + mods[i].w; }
  d.walls[wall].modules = [...mods.slice(0, n), ...block.map((b) => b.m), ...mods.slice(n)];
  setPlaces(d, wall, [...xs.slice(0, n), ...block.map((b) => bx + b.off), ...xs.slice(n)]);
  stay(wall);
  const landing = { wall, indices: block.map((_, j) => n + j) };
  const fresh = newProblems(collisions(base), collisions(d));
  return { design: d, ok: !fresh.length, why: fresh[0] || "", landing, ghost };
}

// Fillers that close an open stretch: one, or two side by side if it is over 6". [] when it is
// too small for a filler, null when it is too wide.
export function fillerPlan(free) {
  const f = Math.floor(free * 4) / 4;
  if (f < FILLER_MIN) return [];
  if (f <= FILLER_MAX) return [f];
  if (f <= 2 * FILLER_MAX) { const a = Math.floor((f / 2) * 4) / 4; return [a, +(f - a).toFixed(2)]; }
  return null;
}
// The one filler to offer for a gap: fillers are cut in quarter inches, so a gap between two
// quarters takes the quarter below it (the nearest quarter can be wider than the gap).
export const fitFiller = (free) => clampFiller(Math.floor(free * 4) / 4);
// The fillers that would close the open stretches on wall k: [{ at, w }], each `at` inches along
// the wall. Stretches too wide for fillers are left out. Fillers sit against the cabinets (the
// stretch before the first cabinet fills from its far side).
export function gapFillers(design, k) {
  const g = wallGeometry(design)[k];
  if (!g || !design.walls[k].modules.length) return [];
  const out = [];
  for (const [a, len] of g.opens) {
    const plan = fillerPlan(len);
    if (!plan) continue;
    const total = plan.reduce((s, w) => s + w, 0);
    let at = a < g.start - 0.01 ? a + len - total : a; // before the first cabinet: up against it
    for (const w of plan) { out.push({ at: +at.toFixed(2), w }); at += w; }
  }
  return out;
}
export function addFillers(design, k) {
  const list = gapFillers(design, k);
  if (!list.length) return list;
  const wall = design.walls[k], g = wallGeometry(design)[k];
  const depth = wallDepth(design, k) === "D" ? "D" : "S";
  const items = [...wall.modules.map((m, i) => ({ m, x: g.xs[i] })), ...list.map((f) => ({ m: { style: "filler", w: clampFiller(f.w), depth, hinge: "L" }, x: f.at }))]
    .sort((a, b) => a.x - b.x);
  wall.modules = items.map((it) => it.m);
  setPlaces(design, k, items.map((it) => it.x));
  return list.map((f) => f.w);
}

// The open stretches of wall k, cut down to where a cabinet `depth` deep can stand: clear of
// windows, doors, columns, a low ceiling and the other walls' cabinets. [[from, length]] along the
// wall. `clean(t)` tells whether design `t` has no new problem. Found by standing a slice of
// cabinet on the wall: wider and wider slices while the wall is clear, inch by inch where
// something is in the way, and by quarter inches at the edges of that.
function clearStretches(design, k, depth, clean) {
  const g = wallGeometry(design)[k];
  const out = [];
  for (const [a, len] of g.opens) {
    const i = g.xs.filter((x) => x < a).length;
    const ok = (x0, x1) => {
      const t = JSON.parse(JSON.stringify(design));
      t.walls[k].modules.splice(i, 0, { style: "filler", w: +(x1 - x0).toFixed(2), depth, hinge: "L", pos: +(x0 - g.runStart).toFixed(2) });
      return clean(t);
    };
    const end = a + len;
    let from = null, blocked = false, step = 1; // `blocked`: the inch before x had something in the way
    for (let x = a; x < end - 0.01;) {
      const x1 = Math.min(x + step, end);
      if (ok(x, x1)) {
        if (from === null) from = blocked ? x - ([0.75, 0.5, 0.25].find((q) => ok(x - q, x)) || 0) : x;
        blocked = false;
        x = x1; step *= 2;
        continue;
      }
      if (step > 1) { step = 1; continue; } // somewhere in this slice: look again an inch at a time
      if (from !== null) {
        const to = x + ([0.75, 0.5, 0.25].find((q) => x + q < x1 && ok(x, x + q)) || 0);
        out.push([+from.toFixed(2), +(to - from).toFixed(2)]);
      }
      from = null; blocked = true;
      x = x1;
    }
    if (from !== null) out.push([+from.toFixed(2), +(end - from).toFixed(2)]);
  }
  return out;
}
// What commit() in app.js does with a change before it looks for problems.
const settled = (before, design) => fixPlaces(keepPlaces(before, design));

// Put new cabinet `m` on wall k, right after cabinet number `after` (by default the last one), as
// Add and Duplicate always did. Where that spot brings a problem (a window, a door, a column, a
// low ceiling), it goes to the first clear stretch past it that is wide enough instead, or else
// to the first one before it. Returns the cabinet's number on the wall. With no clear spot at
// all it is left right after `after`, for the caller's own check to refuse. Call it on a design
// with no other change pending.
export function placeNew(design, k, m, after = design.walls[k].modules.length - 1) {
  fixPlaces(design);
  const mods = design.walls[k].modules;
  const was = JSON.parse(JSON.stringify(design)), before = collisions(was);
  const clean = (t) => !newProblems(before, collisions(t)).length;
  const trial = (i, pos) => {
    const t = JSON.parse(JSON.stringify(was));
    t.walls[k].modules.splice(i, 0, { ...m, ...(pos == null ? {} : { pos }) });
    return clean(settled(was, t));
  };
  delete m.pos;
  const g = wallGeometry(was)[k];
  if (g && !trial(after + 1)) {
    const edge = after >= 0 ? g.xs[after] + mods[after].w : g.runStart;
    const clear = clearStretches(was, k, m.depth, (t) => clean(keepPlaces(was, t))).filter(([, len]) => len >= m.w - 0.001);
    for (const [a] of [...clear.filter(([x]) => x >= edge - 0.01), ...clear.filter(([x]) => x < edge - 0.01)]) {
      const i = g.xs.filter((x) => x < a).length, pos = +(a - g.runStart).toFixed(2);
      if (!trial(i, pos)) continue;
      m.pos = pos;
      mods.splice(i, 0, m);
      return i;
    }
  }
  mods.splice(after + 1, 0, m);
  return after + 1;
}

// "Fill the rest" of wall k with cabinets of one style: the fewest that use the most of the
// open wall, plus fillers for what is left over, as far as fillers go. Where something is in the
// way (a window, a column, a low ceiling), each clear stretch is filled on its own instead, with
// cabinets only. Returns { design, widths, fillers }: the design with them in (the one passed in
// is not changed), and the cabinet and filler widths that were added. null when nothing fits.
export function fillRest(design, k, style, depth) {
  const widths = allowedWidths(style, depth);
  const was = fixPlaces(JSON.parse(JSON.stringify(design)));
  const g = wallGeometry(was)[k];
  if (!g || !widths.length) return null;
  const before = collisions(was);
  const clean = (t) => !newProblems(before, collisions(t)).length;
  const cab = (w) => ({ style, w, depth, hinge: "L" });
  // the whole open length as one run, the cabinets already there closing up to make room
  const all = fillWidths(Math.max(0, g.free), widths);
  if (!all.length) return null;
  let t = JSON.parse(JSON.stringify(was));
  for (const w of all) t.walls[k].modules.push(cab(w));
  const fillers = addFillers(t, k);
  if (clean(settled(was, t))) return { design: t, widths: all, fillers };
  // something is in the way: nothing moves, and each clear stretch takes what fits in it
  t = JSON.parse(JSON.stringify(was));
  const items = t.walls[k].modules.map((m, i) => ({ m, x: g.xs[i] }));
  const put = [];
  for (const [a, len] of clearStretches(was, k, depth, (x) => clean(keepPlaces(was, x)))) {
    let x = a;
    for (const w of fillWidths(len, widths)) { items.push({ m: cab(w), x }); put.push(w); x += w; }
  }
  if (!put.length) return null;
  items.sort((p, q) => p.x - q.x);
  t.walls[k].modules = items.map((it) => it.m);
  setPlaces(t, k, items.map((it) => it.x));
  return clean(settled(was, t)) ? { design: t, widths: put.sort((p, q) => q - p), fillers: [] } : null;
}

// fillRest() for the side panel, which is drawn again after every change and on every step of a
// drag: in the largest rooms the plan takes up to a tenth of a second, so it is kept for the design
// state it was made for. During a drag (`dragging`) the plan last made for this wall is shown as it
// was, since the button can't be pressed until the cabinet is dropped. The Fill button itself still
// calls fillRest().
let restKept = null;
export function keptFillRest(design, k, style, depth, dragging = false) {
  const key = JSON.stringify([design, k, style, depth]);
  const same = restKept && (restKept.key === key || (dragging && restKept.at === JSON.stringify([k, style, depth])));
  if (!same) restKept = { key, at: JSON.stringify([k, style, depth]), rest: fillRest(design, k, style, depth) };
  return restKept.rest;
}

// Move a cabinet to another spot in the order (another wall too). It goes in right after the
// cabinet before it; everything else stays where it stands.
export function moveModule(design, from, to) {
  fixPlaces(design);
  const [m] = design.walls[from.wall].modules.splice(from.index, 1);
  delete m.pos;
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
    const parts = customOrder(m.w, m.depth, c, m.style);
    return { code: customCode(m.w, m.depth), name: customName(c, m.w), parts, look: customLook(c), price: sumParts(parts), custom: true };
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
  return sumPrices(parts.map(([p, q]) => [priceOf(p), q]));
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
    .map(([part, qty]) => ({ part, qty, unit: priceOf(part), total: sumPrices([[priceOf(part), qty]]) }))
    .sort((a, b) => a.part.localeCompare(b.part));
}

export const totalPrice = (design) => sumPrices(lineItems(design).map((it) => [it.price, 1]));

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
    const f = isCustom(design) ? wallFrame(design, k) : null;
    design.walls[k].modules.forEach((m, i) => {
      const s = geo[k].xs[i];
      const d = DEPTHS[m.depth].inches;
      const label = `${moduleInfo(m).code} on ${wallRef(k)}`;
      const b = { label, wall: k, cab: true, index: i };
      if (f) Object.assign(b, wallBox(f, s, m.w, d));
      else if (k === "back") Object.assign(b, { x: [s, s + m.w], z: [0, d] });
      if (k === "left") Object.assign(b, { x: [0, d], z: [s, s + m.w] });
      if (k === "right") Object.assign(b, { x: [W - d, W], z: [s, s + m.w] });
      boxes.push(b);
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
    plan[k] = design.walls[k].modules.map((m, i) => {
      const s = geo[k].xs[i];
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
      // an end tucked behind the next wall's cabinets can't be seen, so it gets no return. Where
      // those cabinets hide the whole front, neither end is tucked for that reason: look beside both.
      // Look 3/8" past the end, so not on the far edge of a 1/2" filler or on the face of the wall.
      const hidden = cutLo >= m.w || cutHi >= m.w;
      return { d, w: m.w, lo: cutLo && !hidden ? 0 : open(-0.375), hi: cutHi && !hidden ? 0 : open(m.w + 0.375), cutLo, cutHi };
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
    plan.corners[side] = { size: S, d, a: open((out) => [mx(S + 0.375), out]), b: open((out) => [mx(out), S + 0.375]) };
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

// A window or door on a wall this room has (a reach-in shows only its back wall's).
const openingShown = (design, o) => (isCustom(design) ? !!design.walls[o.wall] : o.wall === "back" || isWalk(design));

// After the room changes size, keep every window and door on its wall (as a reload would).
// Returns what had to move, as "the window on the back wall".
export function fitOpenings(design) {
  const moved = [];
  for (const o of design.openings) {
    if (!openingShown(design, o)) continue;
    const was = JSON.stringify(o);
    tidyOpening(design, o);
    if (JSON.stringify(o) !== was) moved.push(openingLabel(o));
  }
  return moved;
}

// Fixed things in the room that cabinets can't go over.
function roomBlocks(design) {
  const out = [];
  const top = cabinetTop(design);
  design.openings.forEach((o, i) => {
    if (!openingShown(design, o)) return;
    if (o.kind === "window" && o.sill >= top) return;
    out.push({ label: openingLabel(o) + (o.kind === "door" && o.swing !== "out" ? " (and its swing)" : ""), wall: `o${i}`, ...openingBox(design, o) });
  });
  design.obstacles.forEach((b, i) => {
    if (b.kind === "soffit" && b.bottom >= top) return;
    // only where a soffit is under the ceiling: the pictures show that part too
    const part = obstaclePart(design, b);
    if (!part) return;
    out.push({ label: b.kind === "column" ? "the column" : `the soffit (${b.bottom}" high)`, wall: `b${i}`, x: part.x, z: part.z });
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
    // a wall with nothing on it is not too full, however short it is; a corner unit that is too big for it is
    const corner = !isCustom(design) && (k === "back" ? cornerOn(design, "left") || cornerOn(design, "right") : cornerOn(design, k));
    if (g.free < -0.001 && (design.walls[k].modules.length || corner)) out.push(`${wallRef(k).replace(/^./, (c) => c.toUpperCase())} would be over by ${+(-g.free).toFixed(2)}".`);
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
  for (const o of design.openings) {
    const head = +(o.sill + o.h).toFixed(2);
    if (openingShown(design, o) && head > design.ceiling + 0.01) out.push(`${cap(openingLabel(o))} would be above the ${design.ceiling}" ceiling (its top is at ${head}").`);
  }
  // an interior that can't be built (from an old link, or a width or depth change since)
  for (const k of activeWalls(design)) {
    design.walls[k].modules.forEach((m) => {
      if (!m.custom || !moduleInfo(m).custom) return;
      const bad = customProblems(m.w, m.depth, m.custom);
      if (bad.length) out.push(`The custom interior of ${moduleInfo(m).code} on ${wallRef(k)} can’t be built: ${bad[0]}`);
    });
  }
  return [...new Set(out)];
}

// The problems in `now` that a change made: ones that were not there before, or a wall that
// is over by more than it was. A wall that is still too full but less so is not a new problem,
// so removing or narrowing a cabinet on it goes through.
export function newProblems(before, now) {
  const over = (m) => { const x = /^(.*) would be over by ([\d.]+)"\.$/.exec(m); return x ? [x[1], +x[2]] : null; };
  const was = new Map(before.map(over).filter(Boolean));
  // a ceiling already too low stays one problem as the height changes (taking the crown off
  // still leaves it too low for the cabinets, and must go through)
  const low = (m) => /^The [\d.]+" ceiling is lower than the /.test(m);
  return now.filter((m) => {
    if (low(m)) return !before.some(low);
    const o = over(m);
    if (o) return !was.has(o[0]) || o[1] > was.get(o[0]) + 0.001;
    return !before.includes(m);
  });
}

// True when `now` is `before` with cabinets (or corner units) taken off and nothing else changed but
// where the rest stand. Taking something away is never refused: on a wall that is too full the
// cabinets left close up, and one may land on a window; that is said, and the customer goes on.
export function onlyTakenAway(before, now) {
  const rest = (d) => JSON.stringify({ ...d, walls: Object.fromEntries(Object.entries(d.walls).map(([k, w]) => [k, { ...w, modules: [] }])), corners: null });
  if (rest(before) !== rest(now) || Object.keys(before.walls).join() !== Object.keys(now.walls).join()) return false;
  let fewer = false;
  for (const side of ["left", "right"]) {
    if (JSON.stringify(now.corners?.[side] || null) === JSON.stringify(before.corners?.[side] || null)) continue;
    if (now.corners?.[side]) return false;
    fewer = true;
  }
  const look = ({ pos, ...m }) => JSON.stringify(m);
  for (const k of Object.keys(now.walls)) {
    const was = before.walls[k].modules.map(look), is = now.walls[k].modules.map(look);
    let i = 0; // the cabinets left, in the same order: each one found further along the old list
    for (const m of is) { while (i < was.length && was[i] !== m) i++; if (i++ >= was.length) return false; }
    if (is.length < was.length) fewer = true;
  }
  return fewer;
}

// Which cabinets are in trouble, for drawing them red: "back:2", "corner:left".
export function clashSet(design) {
  const out = new Set();
  const key = (b) => (b.wall.startsWith("c") && b.index == null ? `corner:${b.wall.slice(1)}` : `${b.wall}:${b.index}`);
  const geo = wallGeometry(design);
  for (const [k, g] of Object.entries(geo)) {
    if (g.free >= -0.001) continue;
    design.walls[k].modules.forEach((m, i) => { if (g.xs[i] + m.w > g.end + 0.001) out.add(`${k}:${i}`); });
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
  for (const k of activeWalls(design)) {
    design.walls[k].modules.forEach((m, i) => { if (m.custom && moduleInfo(m).custom && customProblems(m.w, m.depth, m.custom).length) out.add(`${k}:${i}`); });
  }
  return out;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

// A problem as the customer reads it, with what to do about it.
export function problemText(m) {
  const said = m.replace(" would be ", " is ").replace(" would hit ", " hits ");
  if (/^The (window|door) .* ceiling \(/.test(m)) return `${said} Lower it or raise the ceiling.`;
  if (m.startsWith("The custom interior")) return `${said} Change it in the interior editor.`;
  if (m.includes("crown moulding")) return `${said} Pick no crown or raise the ceiling.`;
  return `${said} Move, narrow or remove that module, or change the room.`;
}
export const problems = (design) => collisions(design).map(problemText);

// --- share links ---------------------------------------------------------------
// The link leaves out what decode() fills in by itself (the values a new design starts with), so
// it stays short enough to send in an email. decode() reads both the long and the short form.
export function encode(design) {
  return btoa(unescape(encodeURIComponent(JSON.stringify(slim(design)))));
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
// A copy of the design without the values decode() puts back: each test here is the other side
// of the line in decode(), cleanModule() or normalizeCustom() that fills that value in.
function slim(design) {
  if (!isObj(design)) return design;
  const d = { ...design };
  const slimModule = (m) => {
    if (!isObj(m)) return m;
    const out = { ...m };
    if (out.depth === "S") delete out.depth;
    if (out.hinge !== "R") delete out.hinge;
    if (isObj(out.custom)) {
      const c = out.custom = { ...out.custom };
      if (c.doors !== "solid" && c.doors !== "glass") delete c.doors;
      if (!c.drawers) delete c.drawers;
      if (!c.shoe) delete c.shoe;
    }
    return out;
  };
  if (isObj(d.walls)) d.walls = Object.fromEntries(Object.entries(d.walls).map(([k, w]) => [k, isObj(w) && Array.isArray(w.modules) ? { ...w, modules: w.modules.map(slimModule) } : w]));
  if (isObj(d.cab)) d.cab = Object.fromEntries(Object.entries(d.cab).filter(([, on]) => on === true));
  if (!isObj(d.corners) || (!d.corners.left && !d.corners.right)) delete d.corners;
  if (isObj(d.room) && d.room.wall === "white" && d.room.floor === "oak" && d.room.decor !== false) delete d.room;
  if (d.crown == null) delete d.crown;
  if (d.finish === "oak") delete d.finish;
  if (d.wallT === WALL_T.def) delete d.wallT;
  if (d.ceiling === CEILING.def) delete d.ceiling;
  if (d.slope == null) delete d.slope;
  if (Array.isArray(d.openings) && !d.openings.length) delete d.openings;
  if (Array.isArray(d.obstacles) && !d.obstacles.length) delete d.obstacles;
  return d;
}

function cleanModule(m) {
  if (!isObj(m)) return null;
  const custom = isObj(m.custom) ? normalizeCustom(m.custom) : null;
  if (!own(styleById, m.style) && !custom) return null;
  const style = own(styleById, m.style) ? m.style : "5s";
  const s = styleById[style];
  const out = { style, w: 0, depth: own(DEPTHS, m.depth) ? m.depth : "S", hinge: m.hinge === "R" ? "R" : "L" };
  if (typeof m.pos === "number" && Number.isFinite(m.pos)) out.pos = Math.round(num(m.pos, 0, LIMITS.coord, 0) * 4) / 4; // where it stands on its wall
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
  else if (typeof o.offset === "number" && o.offset > 0) out.offset = Math.round(num(o.offset, 0, LIMITS.coord, 0) * 4) / 4;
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
  if (sh.blank === true) out.blank = true;
  return out;
}
// The parts of a room a link can carry, each made safe the same way for the room and for a box room set aside.
const cleanSlope = (sl, ceiling) => (isObj(sl) && SIDES.includes(sl.wall) && typeof sl.run === "number" && sl.run > 0 && typeof sl.knee === "number" && Number.isFinite(sl.knee)
  ? { wall: sl.wall, knee: num(sl.knee, 0, ceiling, 48), run: num(sl.run, 1, LIMITS.wall[1], 36) } : null);
const cleanOpenings = (d, list, onRoom) => (Array.isArray(list) ? list : []).slice(0, LIMITS.openings)
  .filter((o) => isObj(o) && own(OPENING_DEFAULTS, o.kind) && onRoom(o.wall))
  .map((o) => tidyOpening(d, { wall: o.wall, kind: o.kind, w: o.w, h: o.h, sill: o.sill, swing: o.swing, at: o.at }));
const cleanObstacles = (list) => (Array.isArray(list) ? list : []).slice(0, LIMITS.obstacles)
  .filter((b) => isObj(b) && own(OBSTACLE_DEFAULTS, b.kind))
  .map((b) => tidyObstacle({ kind: b.kind, x: b.x, z: b.z, w: b.w, d: b.d, bottom: b.bottom }));
// The box room a custom room keeps for going back (boxAside): its walls are the box walls of the design.
function cleanBox(d, bx) {
  const room = { ...d, type: "walk" }; // back and front as wide as the back wall, the sides as long as the side walls
  const out = { openings: cleanOpenings(room, bx.openings, (k) => own(BASE_NAMES, k)) };
  const slope = cleanSlope(bx.slope, d.ceiling);
  if (slope) out.slope = slope;
  if (Array.isArray(bx.obstacles)) out.obstacles = cleanObstacles(bx.obstacles);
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
  if (own(FINISHES, raw.finish) && raw.finish !== "oak") d.finish = raw.finish;
  d.wallT = num(raw.wallT, WALL_T.min, WALL_T.max, WALL_T.def);
  d.ceiling = typeof raw.ceiling === "number" && raw.ceiling >= CEILING.min && raw.ceiling <= CEILING.max ? raw.ceiling : CEILING.def;
  d.slope = shape ? null : cleanSlope(raw.slope, d.ceiling);
  const onRoom = (k) => (shape ? shape.ids.includes(k) : own(BASE_NAMES, k));
  d.openings = cleanOpenings(d, raw.openings, onRoom);
  d.obstacles = cleanObstacles(raw.obstacles);
  if (shape && isObj(raw.shape.box)) shape.box = cleanBox(d, raw.shape.box);
  return d;
}

// A link as it arrives in the address. Email and chat apps sometimes write "=" as "%3D" or break
// a long link over two lines: those are read as they were meant. A link that is cut short or
// otherwise unreadable gives null, like decode().
export function decodeLink(text) {
  const read = (t) => { try { return decode(t) || decode(decodeURIComponent(t)); } catch { return null; } };
  // A link pasted in brackets or at the end of a sentence can bring a ")" "." or ">" from around it.
  // None of those is ever part of a link (encode writes base64), so they are taken off and it is read again.
  return read(text) || read(text.replace(/(?:[)\].,;:!?'"&>]|%2[2679]|%3[EB]|%5D)+$/i, ""));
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
  if (custom) {
    // the outline, as the floor plan draws it: each wall's length and which way it runs
    const way = (u) => (u[0] > 0.5 ? "to the right" : u[0] < -0.5 ? "to the left" : u[1] > 0 ? "down" : "up");
    lines.push(`On the floor plan, going clockwise: ${shapeWalls(d).map((w) => `${wallRef(w.k)} runs ${inches(w.len)} ${way(w.u)}`).join(", ")}.`);
  }
  lines.push(`Cabinet color: ${finishText(d)}.`);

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
    const g = geo[k], free = +g.free.toFixed(2);
    const inner = g.opens.filter(([a]) => a > g.start + 0.01 && a < g.end - g.tail - 0.01); // gaps between cabinets
    const parts = [];
    if (g.lead > 0.01) parts.push(`${inches(g.lead)} before the cabinets`);
    if (inner.length) parts.push(inner.length === 1 ? `a ${inches(inner[0][1])} gap between two of them` : `${inner.length} gaps between them (${inner.map(([, l]) => inches(l)).join(", ")})`);
    if (g.tail > 0.01) parts.push(`${inches(g.tail)} after them`);
    const room = free > 0
      ? (g.lead > 0.01 && g.tail <= 0.01 && !inner.length ? ` ${inches(g.lead)} is left open before the cabinets, which stand against the far end.`
        : ` Left open: ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}.`)
      : free < 0 ? ` The cabinets are ${inches(-free)} too wide for the wall.` : " The wall is full.";
    if (!mods.length) { lines.push(`${WALL_NAMES[k]}: no cabinets yet.`); continue; }
    count += mods.filter((m) => !styleById[m.style].filler).length;
    // what the pictures show and the part code does not say in words: the depth (once for the wall
    // when every cabinet has the same), which side a single door is hinged on, the heights inside a
    // custom interior, and where the gaps are
    const cabs = mods.filter((m) => !styleById[m.style].filler);
    const mixed = new Set(cabs.map((m) => m.depth)).size > 1;
    const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}` : l[0]);
    const at = (ys, one, many) => (ys.length ? `${ys.length > 1 ? many : one} at ${and(ys.map((y) => inches(y - INSIDE_FLOOR)))}` : "");
    const list = [];
    mods.forEach((m, i) => {
      const gap = i ? g.xs[i] - (g.xs[i - 1] + mods[i - 1].w) : 0;
      if (gap > 0.01) list.push(`then a ${inches(gap)} gap`);
      if (styleById[m.style].filler) return list.push(`a ${inches(m.w)} filler strip`);
      const info = moduleInfo(m);
      const doors = m.custom ? m.custom.doors : styleById[m.style].hinged;
      const inside = info.custom ? [at(namedShelves(info.look), "shelf", "shelves"), at(info.look.rods, "rod", "rods")].filter(Boolean) : [];
      list.push([
        `${info.name}, ${inches(m.w)} wide, part ${info.code}`,
        mixed ? DEPTHS[m.depth].label : "",
        doors && doorLeaves(m.w, info.look.drawers) === 1 ? `door hinged on the ${m.hinge === "R" ? "right" : "left"}` : "",
        inside.length ? `${inside.join(", ")} (heights up from the cabinet floor)` : "",
      ].filter(Boolean).join(", "));
    });
    const deep = cabs.length && !mixed ? ` ${cabs.length > 1 ? "All are" : "It is"} ${DEPTHS[cabs[0].depth].label}.` : "";
    lines.push(`${WALL_NAMES[k]}, ${order}: ${list.join("; ")}.${deep}${room}`);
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
  // side walls are both measured from the back, so each cabinet sits the same distance along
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
  const mods = wall.modules;
  // each cabinet goes to the mirror-image spot, so the gaps come out reversed too
  const xs = g ? mods.map((m, i) => g.runStart + g.end - (g.xs[i] + m.w)).reverse() : null;
  wall.modules = mods.map(flipped).reverse();
  if (xs) setPlaces(design, k, xs);
  return true;
}
