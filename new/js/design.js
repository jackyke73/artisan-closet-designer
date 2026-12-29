// The design: room, walls, modules, corners. Pure data and math, no DOM.
import { DRAWER_TOP, T, DEPTHS, HEIGHT, styleById, cornerByCode, cornerParts, cornerCode, CORNERS, CORNER_INTERIORS, FILLER_MAX, FILLER_MIN, clampFiller, customLook, customOrder, customCode, customName, normalizeCustom, customFromLook, customProblems, STYLES, CROWNS, CROWN_STICK, WIDTHS } from "./catalog.js";
import { priceOf, sumPrices } from "./pricing.js";
import { fmtIn } from "./units.js";
import { allowedWidths, fillWidths, doorLeaves, INSIDE_FLOOR } from "./catalog.js";
import { namedShelves } from "./catalog.js";
import { STACK_HEIGHTS, stackerOf, islandStyle, islandDepth, islandLength, islandPanels, ISLAND_WIDTHS, ISLAND_MAX, ISLAND_TOP, ISLAND_H, WALKWAY } from "./kitchen.js";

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
  window: { w: 36, h: 48, sill: 36, swing: "in" },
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
// The made-to-order ones are for wardrobes and closets with doors on every cabinet, so for now the designer
// offers Slab Oak alone and sends the customer to Artisan for the rest. To offer one here again, add it to OFFERED.
export const FINISHES = {
  oak: { name: "Slab Oak", code: "", color: "#d3c9bb", grain: true, stock: true },
  white: { name: "Classic White", code: "W960 ST7", color: "#f3f2ea", grain: false },
  cashmere: { name: "Cashmere Grey", code: "U702 ST9", color: "#d6c8bb", grain: false },
  dust: { name: "Dust Grey", code: "U732 ST9", color: "#7e7e7c", grain: false },
  green: { name: "Stone Green", code: "U665 ST9", color: "#4b5b5a", grain: false },
  black: { name: "Black", code: "U999 ST7", color: "#232325", grain: false },
  rovato: { name: "Light Natural Rovato Oak", code: "H3322 ST17", color: "#bb9f7d", grain: true },
  walnut: { name: "Natural Dimaro Walnut", code: "H7604 ST17", color: "#97806d", grain: true },
};
export const OFFERED = ["oak"];
export const finishOf = (design) => FINISHES[OFFERED.includes(design.finish) ? design.finish : "oak"];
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
    corners: { left: null, right: null }, // { code, interior } by corner (cornerPlace)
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
// The corner units of the box room, which a custom room made from it keeps for going back.
const boxCorners = (design) => ({ left: design.corners?.left || null, right: design.corners?.right || null });
// Does a custom room still hold just the cabinets and corner units it started with: none (`blank`), or the box room's?
function asItCame(design, blank) {
  const { ids } = design.shape, on = SIDES.filter((k) => design.cab[k]);
  // a custom room from before it took corner units says nothing about them: its cabinets decide
  const told = ids.some((k) => Object.hasOwn(design.corners || {}, k));
  const bag = (keys, corners) => [
    ...keys.flatMap((k) => design.walls[k].modules.map(({ pos, ...m }) => JSON.stringify(m))),
    ...(told ? corners : []).filter(Boolean).map((c) => `${c.code} ${c.interior}`),
  ].sort().join();
  return bag(ids, ids.map((k) => design.corners?.[k])) === (blank ? "" : bag(on, on.includes("back") ? on.map((k) => design.corners?.[k]) : []));
}
// Returns how many cabinets of a custom room this layout leaves out (0 from any other room).
export function applyPreset(design, key) {
  delete design.lent;
  const p = PRESETS[key];
  let left = 0;
  if (isCustom(design)) {
    // back to a box room: drop the custom walls' cabinets and openings
    // The box room still has the cabinets it had before it became a custom room. They come back
    // only if the custom room still holds the cabinets it started with: the same ones (Custom room)
    // or none at all (a start shape or a drawn room). Otherwise cabinets the customer has since
    // taken out or changed would return, so the box room starts without them.
    if (!asItCame(design, !!design.shape.blank)) {
      left = design.shape.ids.reduce((n, k) => n + design.walls[k].modules.length + (design.corners[k] ? 1 : 0), 0);
      for (const k of SIDES) if (design.cab[k]) design.walls[k].modules = [];
      design.corners = {};
    }
    design.corners = boxCorners(design);
    // its sloped ceiling, windows and doors (and the columns and soffits a start shape cleared) come back as they were
    const box = design.shape.box;
    for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
    for (const k of Object.keys(design.cab)) if (isShapeWall(k)) delete design.cab[k];
    design.openings = box ? box.openings : design.openings.filter((o) => !isShapeWall(o.wall));
    if (box?.obstacles) {
      design.obstacles = box.obstacles;
      // the island went aside with them; one built since in the custom room is left out like its cabinets
      if (design.island) left += design.island.units.length;
      if (box.island) design.island = box.island; else delete design.island;
    }
    if (box?.slope) design.slope = { ...box.slope, knee: Math.min(box.slope.knee, design.ceiling) };
    delete design.shape;
  }
  design.type = p.type;
  for (const k of SIDES) design.cab[k] = p.cab.includes(k);
  if (p.type === "reach") {
    // The windows and doors in walls that a reach-in doesn't have wait until the closet is a walk-in again.
    const gone = design.openings.filter((o) => o.wall !== "back");
    if (gone.length) design.aside = gone;
    design.openings = design.openings.filter((o) => o.wall === "back");
  } else if (design.aside) {
    design.openings.push(...design.aside);
    delete design.aside;
  }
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
  for (const b of [...design.obstacles, design.island].filter(Boolean)) { b.x = Math.max(0, +(b.x - x0).toFixed(3)); b.z = Math.max(0, +(b.z - z0).toFixed(3)); }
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
// The corner a wall starts at was moved along it (`was`: that wall as it was). What stands on it is measured from there,
// so its places are measured again: it stays where it is in the room.
function stayPut(design, was) {
  const now = shapeWalls(design).find((w) => w.k === was.k), by = now.len - was.len;
  if (now.u[0] * was.u[0] + now.u[1] * was.u[1] <= 0) return; // it runs the other way now
  for (const m of design.walls[was.k].modules) if (typeof m.pos === "number") m.pos = Math.max(0, q4(m.pos + by));
  for (const o of design.openings) if (o.wall === was.k) o.at = Math.max(0, +(o.at + by).toFixed(2));
}
// Move wall i out of (negative) or into (positive) the room. The walls on either side
// stretch or shrink. Returns false and changes nothing if the outline would break.
export function moveShapeWall(design, i, delta) {
  const pts = design.shape.pts.map((p) => [...p]);
  const before = shapeWalls(design), w = before[i];
  const N = pts.length;
  for (const j of [i, (i + 1) % N]) pts[j] = [+(pts[j][0] + w.n[0] * delta).toFixed(3), +(pts[j][1] + w.n[1] * delta).toFixed(3)];
  if (!shapeOk(pts)) return false;
  fixPlaces(design);
  design.shape.pts = pts;
  normalizeShape(design);
  stayPut(design, before[(i + 1) % N]);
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
  const trial = fixPlaces(JSON.parse(JSON.stringify(design))), after = shapeWalls(design)[(i + 1) % design.shape.pts.length];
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
    stayPut(t, after);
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
  const corners = boxCorners(design);
  for (const [a, b] of Object.entries(map)) if (Object.hasOwn(design.corners || {}, a)) corners[b] = design.corners[a];
  design.walls = walls;
  design.cab = cab;
  design.corners = corners;
  design.openings = design.openings.map((o) => (map[o.wall] ? { ...o, wall: map[o.wall] } : o));
  design.shape.lead = (design.shape.lead || []).map((k) => map[k]).filter(Boolean);
  if (design.lent) design.lent = design.lent.map((k) => map[k]).filter(Boolean);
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
  delete design.lent;
  const t = ROOM_SHAPES[key];
  startShape(design, t.pts, t.cab, t.door);
}
// Make `pts` the room: wall `cab` gets cabinets, wall `door` (if any) gets the entry door.
function startShape(design, pts, cab, door) {
  const ids = pts.map((_, i) => `w${i + 1}`);
  // the box room stays set aside; a room that starts empty gives its cabinets back if it is left empty
  const box = isCustom(design) ? design.shape?.box : boxAside(design);
  if (box && !box.obstacles) {
    box.obstacles = JSON.parse(JSON.stringify(design.obstacles || []));
    if (design.island) box.island = JSON.parse(JSON.stringify(design.island));
  }
  // a custom room whose cabinets the customer changed never gives the box room's back (R05), whatever shape follows
  const blank = !isCustom(design) || !!design.shape.blank || asItCame(design, false);
  design.type = "custom";
  design.shape = { pts: pts.map((p) => [...p]), ids, next: ids.length + 1, ...(blank ? { blank } : {}), ...(box ? { box } : {}) };
  design.cab = Object.fromEntries(SIDES.map((k) => [k, !!design.cab?.[k]]));
  for (const k of Object.keys(design.walls)) if (isShapeWall(k)) delete design.walls[k];
  design.corners = boxCorners(design);
  design.slope = null;
  design.obstacles = [];
  delete design.island;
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
  delete design.lent;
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
  // the back wall (wall 1) goes into both corners as in the box room, unless a side wall was there first; the left wall's cabinets stay at the back
  const lead = [...(leadOfCorners(old).includes("left") ? [] : ["w1"]), ...(leadOfCorners(old).includes("right") ? ["w2"] : [])];
  design.shape = { pts: [[0, 0], [W, 0], [W, RD], [0, RD]], ids, next: 5, lead, box: boxAside(old) };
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
  // The corner units stay in their corners: the back-left one is where wall 1 (the back) starts, the
  // back-right one where wall 2 does.
  for (const [side, id] of [["left", "w1"], ["right", "w2"]]) { const c = cornerOn(old, side); if (c) design.corners[id] = { ...c }; }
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

// ---- corner units ---------------------------------------------------------------------------
// design.corners holds a corner unit { code, interior } under the name of the corner it stands in. A walk-in has two
// such corners, "left" and "right": where the back wall meets that side wall. A custom room has one wherever two walls
// meet in an inside corner, under the name of the wall that starts there: "w3" is the corner of walls 2 and 3.
// A unit is only there while both of its walls have cabinets on; else it waits, as the cabinets of a wall do that is off.
const cornerKeys = (design) => (isCustom(design) ? design.shape.ids : ["left", "right"]);
// A corner on the floor: the point P where its two walls meet, the way out of it along each (`a` along walls[0], `b` along
// walls[1]), how long those walls are, and whether their runs end there (`far`) or start there. Null where there is no
// corner to stand in: one that sticks out into the room, or a reach-in. `ws`: the custom room's walls, if already at hand.
export function cornerPlace(design, key, ws = null) {
  if (isCustom(design)) {
    ws ||= shapeWalls(design);
    const i = ws.findIndex((w) => w.k === key);
    if (i < 0 || !insideCornerAt(ws, i)) return null;
    const w = ws[i], prev = ws[(i - 1 + ws.length) % ws.length];
    return { key, P: w.A, a: w.u, b: w.n, walls: [w.k, prev.k], lens: [w.len, prev.len], far: [false, true] };
  }
  if (!isWalk(design) || (key !== "left" && key !== "right")) return null;
  const W = design.walls.back.width, right = key === "right";
  return { key, P: [right ? W : 0, 0], a: [right ? -1 : 1, 0], b: [0, 1], walls: ["back", key], lens: [W, roomDepth(design)], far: [right, false] };
}
// The floor point `x` inches out along the first of a corner's walls and `z` along the other.
export const cornerPoint = (at, x, z) => [at.P[0] + at.a[0] * x + at.b[0] * z, at.P[1] + at.a[1] * x + at.b[1] * z];
export function cornerOn(design, key, ws = null) {
  const c = design.corners?.[key], at = c && cornerPlace(design, key, ws);
  return at && at.walls.every((k) => design.cab[k]) ? c : null;
}
// Every corner unit that stands in the room: its corner (cornerPlace), which one it is, how far it goes along each of its
// walls (`size`) and how deep it is (`d`).
export function cornersOn(design) {
  if (!Object.values(design.corners || {}).some(Boolean)) return [];
  const ws = isCustom(design) ? shapeWalls(design) : null;
  return cornerKeys(design).flatMap((key) => {
    const c = cornerOn(design, key, ws), cc = c && cornerByCode[c.code];
    return cc ? [{ ...cornerPlace(design, key, ws), code: c.code, interior: c.interior, size: cc.size, d: DEPTHS[cc.depth].inches }] : [];
  });
}
// The corner units on wall k, each with `at`: where along the wall's run it starts.
export const cornersAlong = (design, k, units = cornersOn(design)) => units.filter((u) => u.walls.includes(k))
  .map((u) => { const i = u.walls.indexOf(k); return { ...u, at: u.far[i] ? +(u.lens[i] - u.size).toFixed(3) : 0 }; });
// What stands in the closet, for choosing where to look from: the cabinets of each wall, and each corner unit, with the walls
// it stands on (`on`, as wallFrame has them) and how much of it there is.
export function standing(design) {
  const f = (k) => wallFrame(design, k);
  return [...activeWalls(design).filter((k) => design.walls[k].modules.length).map((k) => ({ on: [f(k)], w: design.walls[k].modules.reduce((s, m) => s + m.w, 0) })),
    ...cornersOn(design).map((u) => ({ on: u.walls.map(f), w: u.size * 1.5 }))];
}
// A corner in words: "Back-left corner", "Corner of walls 2 and 3", and the same within a sentence.
export function cornerName(design, key) {
  if (!isCustom(design)) return `Back-${key} corner`;
  const { ids } = design.shape, i = ids.indexOf(key);
  return `Corner of walls ${[ids[(i - 1 + ids.length) % ids.length], key].map((k) => +k.slice(1)).sort((a, b) => a - b).join(" and ")}`;
}
export const cornerRef = (design, key) => `the ${cornerName(design, key).replace(/^./, (c) => c.toLowerCase())}`;

// Crown moulding on top of the cabinets, if any, and the height to the top of it.
const RETIRED_CROWNS = ["cove", "classic"];
export const crownOf = (design) => CROWNS[design.crown] || null;
// The tallest stacker on any cabinet shown, or 0.
export const stackTop = (design) => Math.max(0, ...activeWalls(design).flatMap((k) => design.walls[k].modules.map((m) => stackerOf(m)?.h || 0)));
// The height of the closet at its tallest: the cabinets, a stacker on top of them, and the crown.
export const cabinetTop = (design) => HEIGHT + stackTop(design) + (crownOf(design)?.h || 0);
export const topLabel = (design) => {
  const extras = [stackTop(design) && "stackers", crownOf(design) && "crown moulding"].filter(Boolean).join(" and ");
  return `${cabinetTop(design)}" cabinets${extras ? ` with ${extras}` : ""}`;
};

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

// Where two walls with cabinets meet, one of them goes into the corner and the other stops in front of its deepest cabinet
// (a corner unit takes its size of both). That is the back wall in a walk-in, and in a custom room the wall that ends in the
// corner; or, where the corner is listed in `lead`, the wall it is named after (cornerPlace). The list follows whose
// cabinets stood in the corner first (keepCorners), so that a cabinet put on the other wall never pushes them out.
const leadOfCorners = (design) => (isCustom(design) ? design.shape.lead : design.lead) || [];
const BACK_CORNERS = [{ key: "left", walls: ["back", "left"], far: [false, false] }, { key: "right", walls: ["back", "right"], far: [true, false] }];
// The corners of the room, each with its two walls and whether their runs end there (as cornerPlace has it).
function meetings(design, ws) {
  if (!isCustom(design)) return isWalk(design) ? BACK_CORNERS : [];
  return ws.flatMap((w, i) => (insideCornerAt(ws, i) ? [{ key: w.k, walls: [w.k, ws[(i - 1 + ws.length) % ws.length].k], far: [false, true] }] : []));
}
// Do the cabinets of wall k stand in the corner `at`, so that ones `deep` inches deep on the other wall can't go into it?
// `g`: the wall laid out.
const inCorner = (design, at, k, g, deep) => {
  const mods = design.walls[k].modules, n = mods.length;
  return !!n && (at.far[at.walls.indexOf(k)] ? g.len - (g.xs[n - 1] + mods[n - 1].w) : g.xs[0]) < deep - 0.01;
};
// `start` is where the cabinets begin, `runStart` where the run begins, `lead` the gap between the two, `opens` the open
// stretches. A wall with align "end" packs its cabinets against its far end. `deep`: how deep the cabinets are that would go
// on an empty wall.
export function wallGeometry(design, deep = DEPTHS.S.inches) {
  const custom = isCustom(design), ws = custom ? shapeWalls(design) : null, on = activeWalls(design), lead = leadOfCorners(design), geo = {};
  for (const k of custom ? on : ["back", "left", "right"].filter((w) => on.includes(w))) { const len = custom ? ws[design.shape.ids.indexOf(k)].len : design.walls[k].width; geo[k] = { len, runStart: 0, end: len }; }
  const full = (k) => design.walls[k].modules.length > 0, half = [];
  const cut = (at, k, by) => { if (at.far[at.walls.indexOf(k)]) geo[k].end = geo[k].len - by; else geo[k].runStart = by; };
  for (const at of meetings(design, ws)) {
    if (!at.walls.every((k) => geo[k])) continue;
    const unit = design.corners?.[at.key], [into, other] = lead.includes(at.key) === (at.walls[0] === at.key) ? at.walls : [at.walls[1], at.walls[0]];
    if (unit) for (const k of at.walls) cut(at, k, cornerByCode[unit.code].size);
    else if (full(into) || !full(other)) cut(at, other, maxDepth(design.walls[into].modules));
    else half.push([at, into, other]);
  }
  for (const k of Object.keys(geo)) if (full(k)) layRun(geo[k], design.walls[k]);
  // an empty wall leaves a corner to the cabinets that already stand in it
  for (const [at, into, other] of half) if (inCorner(design, at, other, geo[other], deep)) cut(at, into, maxDepth(design.walls[other].modules));
  for (const k of Object.keys(geo)) if (!full(k)) layRun(geo[k], design.walls[k]);
  return geo;
}
// A wall that gets its first cabinets leaves each of its corners to the other wall, if that one's already stand there.
function keepCorners(before, design) {
  const ws = isCustom(design) ? shapeWalls(design) : null, was = leadOfCorners(design), lead = new Set(was), geo = wallGeometry(before);
  const had = (k) => !!geo[k] && before.walls[k].modules.length > 0;
  for (const at of meetings(design, ws)) {
    if (!at.walls.every((k) => design.cab[k] && design.walls[k].modules.length)) continue;
    const first = at.walls.filter(had);
    if (first.length !== 1 || !inCorner(before, at, first[0], geo[first[0]], maxDepth(design.walls[at.walls.find((k) => k !== first[0])].modules))) continue;
    if (first[0] === at.key) lead.add(at.key); else lead.delete(at.key);
  }
  if (lead.size === was.length && was.every((k) => lead.has(k))) return;
  if (isCustom(design)) design.shape.lead = [...lead]; else if (lead.size) design.lead = [...lead]; else delete design.lead;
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
  keepCorners(before, design);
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
// With n and m given, the n cabinets from i on change places with the m after them, each lot staying as it stood together.
export function swapPlaces(design, k, i, n = 1, m = 1) {
  const mods = design.walls[k]?.modules, g = wallGeometry(design)[k];
  if (!mods || !g || i < 0 || i + n + m > mods.length) return false;
  const xs = g.xs.slice(), end = (j) => xs[j] + mods[j].w, a = xs[i], b = xs[i + n], gap = b - end(i + n - 1), long = end(i + n + m - 1) - b;
  const first = xs.slice(i, i + n).map((x) => x + long + gap), second = xs.slice(i + n, i + n + m).map((x) => x - b + a);
  mods.splice(i, n + m, ...mods.slice(i + n, i + n + m), ...mods.slice(i, i + n));
  xs.splice(i, n + m, ...second, ...first);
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
// The corners a corner unit can go in: the two back corners of a walk-in, and in a custom room any inside corner with room
// for the smallest unit along both walls. Its walls need not have cabinets yet: a unit put there turns them on, as a cabinet
// dragged to a wall of a custom room does (dragPreview).
const LEAST_CORNER = Math.min(...CORNERS.map((c) => c.size));
export function cornerSpots(design) {
  const ws = isCustom(design) ? shapeWalls(design) : null;
  return cornerKeys(design).filter((key) => {
    const at = cornerPlace(design, key, ws);
    return at && (!ws || Math.min(...at.lens) >= LEAST_CORNER - 0.01 || !!cornerOn(design, key, ws));
  });
}
export const cornerFree = (design, key) => cornerSpots(design).includes(key);
// Something is put on wall k, which has no cabinets on. It starts empty: the cabinets and corner units that were taken off
// with its tick stay away, or they and their price would come back unasked. (Ticking the wall itself brings them back.)
function turnOn(design, k) {
  if (design.cab[k]) return false;
  for (const key of cornerKeys(design)) if (design.corners?.[key] && cornerPlace(design, key)?.walls.includes(k)) design.corners[key] = null;
  design.cab[k] = true;
  design.walls[k].modules = [];
  return true;
}
// Put a corner unit { code, interior } in a corner, or take away the one there (null). False if none can go there.
// `design.lent`: the walls that are only on for a corner unit. They go off again when it leaves them with nothing on them.
export function putCorner(design, key, corner) {
  if (corner && !cornerFree(design, key)) return false;
  const { walls } = cornerPlace(design, key) || { walls: [] };
  if (corner) for (const k of walls) if (turnOn(design, k)) design.lent = [...(design.lent || []), k];
  design.corners[key] = corner ? { code: corner.code, interior: corner.interior } : null;
  if (!corner && design.lent) {
    const on = cornersOn(design);
    for (const k of walls) if (design.lent.includes(k) && !design.walls[k].modules.length && !on.some((u) => u.walls.includes(k)) && activeWalls(design).length > 1) design.cab[k] = false;
    design.lent = design.lent.filter((k) => design.cab[k]);
    if (!design.lent.length) delete design.lent;
  }
  return true;
}
// Move the corner unit from one corner to another (two units swap). False if it can't go there.
export function moveCorner(design, from, to) {
  if (from === to || !design.corners[from] || !cornerFree(design, to)) return false;
  const [unit, there] = [design.corners[from], cornerOn(design, to)];
  if (there) { design.corners[from] = there; design.corners[to] = unit; return true; }
  putCorner(design, to, unit); // first, so that a wall both corners share stays on
  return putCorner(design, from, null);
}
// The corner a unit is carried to that is held over the floor point (x, z): the one where it would stand nearest to that
// point. It keeps the corner it is in (`now`) until another is clearly nearer, so that it doesn't jump to and fro halfway.
export function cornerNear(design, unit, x, z, now) {
  const { size, depth } = cornerByCode[unit.code], d = DEPTHS[depth].inches;
  const far = (key) => { // from the nearer of its two legs
    const { P, a, b } = cornerPlace(design, key), [p, q] = [a, b].map((way) => (x - P[0]) * way[0] + (z - P[1]) * way[1]);
    const leg = (u, v) => Math.hypot(Math.max(0, -p, p - u), Math.max(0, -q, q - v));
    return Math.min(leg(size, d), leg(d, size));
  };
  return cornerSpots(design).reduce((best, key) => (far(key) < far(best) - (best === now ? 2 : 0) ? key : best), now);
}
// Why a corner unit can't go in a corner as the closet stands, as the overlap rules say it, or "" when it can.
export function cornerTrouble(design, key, corner) {
  const was = fixPlaces(JSON.parse(JSON.stringify(design))), t = JSON.parse(JSON.stringify(was));
  if (!putCorner(t, key, corner)) return `No corner unit fits in ${cornerRef(design, key)}.`;
  return newProblems(collisions(was), collisions(settled(was, t)))[0] || "";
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
// A drag read on the upright plane of wall k (the 3D view seen from the side, where the floor can't be
// read): the pointer can only move along that wall. Carried past one of its ends, it goes round the
// corner onto the wall that meets it there, as far along that wall as it is past the end, and
// `depth` / 2 out from it. Returns the floor point to use, [x, z].
export function aroundCorner(design, k, x, z, depth = 15) {
  const f = wallFrame(design, k);
  if (!f) return [x, z];
  const t = (x - f.A[0]) * f.u[0] + (z - f.A[1]) * f.u[1];
  const over = t < 0 ? -t : t - f.len;
  if (over <= 0) return [x, z];
  const C = t < 0 ? f.A : [f.A[0] + f.u[0] * f.len, f.A[1] + f.u[1] * f.len];
  const keys = isCustom(design) ? design.shape.ids : ["back", "left", "right", "front"];
  const near = (p) => Math.hypot(p[0] - C[0], p[1] - C[1]) < 0.5;
  for (const j of keys) {
    if (j === k) continue;
    const g = wallFrame(design, j), end = [g.A[0] + g.u[0] * g.len, g.A[1] + g.u[1] * g.len];
    const dir = near(g.A) ? g.u : near(end) ? [-g.u[0], -g.u[1]] : null;
    if (dir) return [C[0] + dir[0] * over + g.n[0] * depth / 2, C[1] + dir[1] * over + g.n[1] * depth / 2];
  }
  return [x, z];
}
// The wall a cabinet from wall `from` dragged to floor point (x, z) goes on: the nearest one.
// In a back corner both walls are close, so the nearer one flips with every small move: a
// cabinet dragged into the corner square stays on its own wall until it is past the corner.
// In a custom room `anyWall` lets it land on any wall, also one not yet ticked for cabinets.
export function dropWall(design, from, x, z, anyWall = false) {
  if (isCustom(design)) {
    const ws = shapeWalls(design).filter((w) => anyWall || design.cab[w.k]);
    if (!ws.length) return from;
    const dist = (w) => {
      const t = Math.max(0, Math.min(w.len, (x - w.A[0]) * w.u[0] + (z - w.A[1]) * w.u[1]));
      return Math.hypot(x - (w.A[0] + w.u[0] * t), z - (w.A[1] + w.u[1] * t));
    };
    const near = ws.reduce((a, b) => (dist(b) < dist(a) ? b : a)).k;
    // over a corner unit both of its walls are close: a cabinet from one of them stays on it until it is past the unit
    const u = near !== from && cornersOn(design).find((c) => c.walls.includes(from) && c.walls.includes(near));
    const out = (way) => (x - u.P[0]) * way[0] + (z - u.P[1]) * way[1];
    return u && out(u.a) < u.size && out(u.b) < u.size ? from : near;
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
  // A custom room starts with cabinets on one wall only: a cabinet dragged to another wall turns
  // cabinets on for that wall, as ticking it in the panel would.
  const wall = dropWall(d, from, x, z, true);
  if (isCustom(d)) turnOn(d, wall);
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
  keepCorners(base, d);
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

// --- behind another wall's cabinets ---
// In a corner the cabinets of one wall can stand before those of the next. Nothing overlaps, but what is behind them can't be
// walked up to, and a door or a drawer there can't be opened.
const BEFORE = 12, REACH = 9; // this near before a cabinet is in its way; this much of its front has to be free to use it
// The stretches of wall k, along it, that cabinets of other walls stand before, when those on wall k are `deep` inches deep: [[from, to, wall]]
function coveredBy(design, k, deep, boxes) {
  const f = wallFrame(design, k), out = [];
  for (const b of f ? boxes : []) {
    if ((b.on || b.wall) === k) continue;
    const [p, q] = [[b.x[0], b.z[0]], [b.x[1], b.z[1]]].map(([x, z]) => { const t = (x - f.A[0]) * f.u[0] + (z - f.A[1]) * f.u[1]; return [f.rev ? f.len - t : t, (x - f.A[0]) * f.n[0] + (z - f.A[1]) * f.n[1]]; });
    if (Math.max(p[1], q[1]) > deep + 0.1 && Math.min(p[1], q[1]) > -0.1 && Math.min(p[1], q[1]) < deep + BEFORE) out.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), b.on || b.wall]);
  }
  return out;
}
// The cabinets that can't be used for that: [{ k, i, by, whole }], `whole`: out of reach; if not, only its door or drawers are blocked.
function blockedFronts(design, boxes = footprints(design)) {
  const out = [];
  for (const k of activeWalls(design)) {
    const g = wallGeometry(design)[k];
    design.walls[k].modules.forEach((m, i) => {
      if (styleById[m.style].filler) return;
      const covered = coveredBy(design, k, depthOf(m), boxes).map(([a, b, by]) => [Math.max(0, Math.min(b, g.xs[i] + m.w) - Math.max(a, g.xs[i])), by]).filter(([w]) => w > 1);
      if (!covered.length) return;
      const free = m.w - covered.reduce((s, [w]) => s + w, 0), { look } = moduleInfo(m), whole = free < REACH;
      if (whole || look.doors || look.drawers) out.push({ k, i, by: covered[0][1], whole, what: look.doors ? (doorLeaves(m.w, look.drawers) > 1 ? "doors" : "door") : "drawers" });
    });
  }
  return out;
}

// The open stretches of wall k, cut down to where a cabinet `depth` deep can stand: clear of
// windows, doors, columns, a low ceiling and the other walls' cabinets, and not behind those either.
// [[from, length]] along the wall. `clean(t)` tells whether design `t` has no new problem. Found by standing a slice of
// cabinet on the wall: wider and wider slices while the wall is clear, inch by inch where
// something is in the way, and by quarter inches at the edges of that.
function clearStretches(design, k, depth, clean) {
  const g = wallGeometry(design)[k], covered = coveredBy(design, k, DEPTHS[depth].inches, footprints(design));
  const out = [];
  for (const [a, len] of g.opens) {
    const i = g.xs.filter((x) => x < a).length;
    const ok = (x0, x1) => {
      if (covered.some(([p, q]) => x0 < q - 0.01 && x1 > p + 0.01)) return false;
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
// What is open on wall k for a cabinet this deep: { free, longest, by }. `free` is the wall less its cabinets and less what a
// window, a door, a column or a low ceiling takes of it (`by` names it where it can only be one kind of thing), `longest` its longest open stretch.
export function openWall(design, k, depth) {
  const g = wallGeometry(design, DEPTHS[depth]?.inches)[k], plain = { free: g.free, longest: g.free, by: "" };
  const covered = g.free > 0 ? coveredBy(design, k, DEPTHS[depth].inches, footprints(design)).filter(([a, b]) => g.opens.some(([p, len]) => a < p + len - 0.01 && b > p + 0.01)) : [];
  if (g.free <= 0 || design.ceiling < cabinetTop(design) || !(covered.length || design.openings.some((o) => openingShown(design, o)) || design.obstacles.length || design.slope)) return plain;
  const was = fixPlaces(JSON.parse(JSON.stringify(design))), before = collisions(was);
  const clear = clearStretches(was, k, depth, (t) => !newProblems(before, collisions(keepPlaces(was, t))).length).map(([, len]) => len);
  const free = +clear.reduce((a, b) => a + b, 0).toFixed(2);
  if (g.free - free < 1) return plain; // nothing in the way but the quarter inches it was looked for in
  const on = [...design.openings.filter((o) => o.wall === k && openingShown(design, o)), ...design.obstacles].map((o) => o.kind).concat(design.slope ? "low ceiling" : [], !covered.length ? [] : new Set(covered.map(([, , by]) => by)).size > 1 ? "cabinets on the other walls" : `cabinets on ${wallRef(covered[0][2])}`);
  return { free, longest: Math.max(0, ...clear), by: new Set(on).size !== 1 ? "" : on.length > 1 ? `${on[0]}s` : on[0] };
}

// What commit() in app.js does with a change before it looks for problems.
const settled = (before, design) => fixPlaces(keepPlaces(before, design));

// Put new cabinet `m` on wall k, right after cabinet number `after` (by default the last one), as
// Add and Duplicate always did. Where that spot brings a problem (a window, a door, a column, a
// low ceiling), it goes to the first clear stretch past it that is wide enough instead, or else
// to the first one before it. So does a cabinet that is just added where there is no room after
// the last one: the others only close up to make room for it when no gap takes it. Returns the
// cabinet's number on the wall. With no clear spot at all it is left right after `after`, for the
// caller's own check to refuse. Call it on a design with no other change pending.
// Where a run is built from the far end of its wall (it stands against that end, or the corner there is taken while the one
// at the start is free), a cabinet that is just added goes in front of the first one instead: beside the others again.
export function placeNew(design, k, m, after = null) {
  fixPlaces(design);
  const mods = design.walls[k].modules, added = after == null;
  if (added) after = mods.length - 1;
  const was = JSON.parse(JSON.stringify(design)), before = collisions(was);
  const clean = (t) => !newProblems(before, collisions(t)).length;
  const trial = (i, pos) => {
    const t = JSON.parse(JSON.stringify(was));
    t.walls[k].modules.splice(i, 0, { ...m, ...(pos == null ? {} : { pos }) });
    return clean(settled(was, t));
  };
  delete m.pos;
  const g = wallGeometry(was)[k], covered = g ? coveredBy(was, k, DEPTHS[m.depth].inches, footprints(was)) : [];
  const behind = (x) => covered.some(([a, b]) => x < b - 0.01 && x + m.w > a + 0.01);
  if (added && g && (mods.length ? g.tail < 0.01 && g.lead >= m.w : g.end < g.len - 0.01 && g.runStart < 0.01 && g.free >= m.w)) {
    const pos = q4((mods.length ? g.xs[0] : g.end) - m.w - g.runStart);
    if (!behind(g.runStart + pos) && trial(0, pos)) { m.pos = pos; mods.unshift(m); return 0; }
  }
  const pushes = added && g && mods.length && g.tail < m.w - 0.001; // after the last one it would push the others back: a gap that takes it comes first
  const edge = !g ? 0 : after >= 0 ? g.xs[after] + mods[after].w : g.runStart;
  if (g && (pushes || behind(edge) || !trial(after + 1))) {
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
  const covered = coveredBy(was, k, DEPTHS[depth].inches, footprints(was)).some(([a, b]) => g.opens.some(([p, len]) => a < p + len - 0.01 && b > p + 0.01));
  if (!covered && clean(settled(was, t))) return { design: t, widths: all, fillers };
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
// A stacker cabinet on a module, ready to price, or null.
export function stackInfo(m) {
  const s = stackerOf(m);
  return s && { ...s, price: sumParts(s.parts) };
}

// `extra` marks a line that is not a cabinet of its own standing on the floor: a stacker, the island's panels.
export function lineItems(design) {
  const items = [];
  const walls = activeWalls(design);
  for (const u of cornersOn(design)) {
    items.push({ wall: cornerName(design, u.key), interior: u.interior, ...cornerInfo(u) });
  }
  for (const k of walls) {
    design.walls[k].modules.forEach((m, i) => {
      items.push({ wall: WALL_NAMES[k], index: i, module: m, ...moduleInfo(m) });
      const s = stackInfo(m);
      if (s) items.push({ wall: WALL_NAMES[k], extra: true, stack: true, code: s.code, name: `${s.name}, on top of ${moduleInfo(m).code}`, parts: s.parts, price: s.price });
    });
  }
  const crown = crownItem(design);
  if (crown) items.push(crown);
  items.push(...islandItems(design));
  return items;
}
// A line of the order that is a cabinet (not the crown, a filler strip, a stacker or the island's panels).
export const isModuleLine = (it) => !it.crown && !it.extra && it.module?.style !== "filler";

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
  for (const u of cornersOn(design)) { // a corner unit is two boxes, one along each of its walls (`on`)
    for (const [i, x, z] of [[0, u.size, u.d], [1, u.d, u.size]]) {
      const q = cornerPoint(u, x, z);
      boxes.push({ label: cornerRef(design, u.key), wall: `c${u.key}`, on: u.walls[i], cab: true, top: HEIGHT, x: [Math.min(u.P[0], q[0]), Math.max(u.P[0], q[0])], z: [Math.min(u.P[1], q[1]), Math.max(u.P[1], q[1])] });
    }
  }
  for (const k of walls) {
    const f = isCustom(design) ? wallFrame(design, k) : null;
    design.walls[k].modules.forEach((m, i) => {
      const s = geo[k].xs[i];
      const d = DEPTHS[m.depth].inches;
      const label = `${moduleInfo(m).code} on ${wallRef(k)}`;
      const b = { label, wall: k, cab: true, index: i, top: HEIGHT };
      if (f) Object.assign(b, wallBox(f, s, m.w, d));
      else if (k === "back") Object.assign(b, { x: [s, s + m.w], z: [0, d] });
      if (k === "left") Object.assign(b, { x: [0, d], z: [s, s + m.w] });
      if (k === "right") Object.assign(b, { x: [W - d, W], z: [s, s + m.w] });
      const up = stackerOf(m);
      if (up) {
        b.up = { label: `the stacker on ${label}`, top: HEIGHT + up.h, ...wallBox(wallFrame(design, k), s, m.w, up.d) };
      }
      boxes.push(b);
    });
  }
  return boxes;
}

// --- the island ---------------------------------------------------------------------
// design.island = { x, z, rot, two, units: [{ w, front, back }] }, or nothing. x and z are its corner
// nearest the back left of the room, as for a column; rot is how many quarter turns its front
// (the side of `front`) is from facing away from the back wall. `two`: cabinets on both sides.
// A reach-in has no floor for one: an island from a walk-in is kept, but not shown or priced.
export const islandOn = (design) => !!design.island?.units?.length && design.type !== "reach";
// Its size on the floor: [across the room, out from the back wall].
function islandSize({ units, two, rot }) {
  const s = [islandLength(units), islandDepth(two)];
  return rot % 2 ? s.reverse() : s;
}
export function islandBox(design) {
  const { x, z } = design.island, [w, d] = islandSize(design.island);
  return { x: [x, +(x + w).toFixed(2)], z: [z, +(z + d).toFixed(2)] };
}
export function islandItems(design) {
  if (!islandOn(design)) return [];
  const { units, two } = design.island, out = [];
  for (const [key, where] of [["front", two ? "Island, side 1" : "Island"], ...(two ? [["back", "Island, side 2"]] : [])]) {
    for (const u of units) {
      const s = islandStyle[u[key]], parts = s.parts(u.w);
      out.push({ wall: where, island: true, code: s.code(u.w), name: `Kitchen base cabinet, ${u.w}" wide, ${s.name.toLowerCase()}`, parts, price: sumParts(parts) });
    }
  }
  const parts = islandPanels(units, two);
  out.push({ wall: "Island", island: true, extra: true, code: "ISLAND-PANELS", name: two ? "End panels and toe kick" : "End panels, back panel and toe kick", parts, price: sumParts(parts) });
  return out;
}

// What you look at first from inside: where to stand along a wall whose cabinets are `runs` ([from, to] along it), so that they
// and not a bare stretch between them are before you. `reach(c)`: how much of the wall shows to either side of you when you
// stand before `c`. What is in the middle of the view counts twice; where it is all the same, it is the middle of them all.
export function bestMiddle(runs, reach = () => 42) {
  const mid = (Math.min(...runs.map(([a]) => a)) + Math.max(...runs.map(([, b]) => b))) / 2;
  const seen = (c, r) => runs.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, c + r) - Math.max(a, c - r)), 0), score = (c) => { const r = reach(c); return seen(c, r) + seen(c, r / 2); };
  const tries = [mid, ...runs.flatMap(([a]) => runs.filter(([, b]) => b > a).map(([, b]) => (a + b) / 2))].map((c) => [c, score(c)]);
  return tries.reduce((p, c) => (c[1] > p[1] + 0.5 || (c[1] > p[1] - 0.5 && Math.abs(c[0] - mid) < Math.abs(p[0] - mid)) ? c : p))[0];
}
// Stepping inside a room of any shape: stand before the wall with the most cabinets (the longest one while there are none),
// as far back from it as the room and what stands in it allow, and face it. `far` is how far from that wall, `way` which way
// that is: 0 looks toward the back wall, and it grows turning left. Null where there is no room to stand.
export function standingSpot(design) {
  const { pts } = design.shape, all = footprints(design), used = activeWalls(design), units = cornersOn(design), load = (k) => (used.includes(k) ? [...design.walls[k].modules.map((m) => m.w), ...cornersAlong(design, k, units).map((u) => u.size)].reduce((s, w) => s + w, 0) : 0);
  const f = shapeWalls(design).reduce((a, w) => (load(w.k) > load(a.k) || (load(w.k) === load(a.k) && w.len > a.len + 0.01) ? w : a));
  // of a corner unit only what is seen from the front counts: its other leg stands before the rest
  const runs = [...all.filter((b) => b.wall === f.k).map((b) => [[b.x[0], b.z[0]], [b.x[1], b.z[1]]].map(([x, z]) => (x - f.A[0]) * f.u[0] + (z - f.A[1]) * f.u[1]).sort((p, q) => p - q)),
    ...(used.includes(f.k) ? cornersAlong(design, f.k, units) : []).map((u) => (u.far[u.walls.indexOf(f.k)] ? [u.at, u.at + u.size - u.d] : [u.d, u.size]))];
  const solid = islandOn(design) ? [...all, islandBox(design)] : all;
  const back = (P, n) => { // from the point P on a wall straight out along n, as far as there is room to stand
    let spot = null;
    for (let far = 24; far <= 132; far += 4) {
      const x = P[0] + n[0] * far, z = P[1] + n[1] * far;
      if (!insideShape(pts, x, z)) break;
      if (boxInShape(pts, { x: [x - 14, x + 14], z: [z - 14, z + 14] }) && !solid.some((b) => x > b.x[0] - 10 && x < b.x[1] + 10 && z > b.z[0] - 10 && z < b.z[1] + 10)) spot = { x, z, far, way: Math.atan2(n[0], n[1]) };
    }
    return spot;
  };
  // before a spot on the wall, or a step or two aside where there is no room to stand (beside a corner)
  const at = (along) => { for (let off = 0; off <= 48; off += 6) for (const way of off ? [1, -1] : [1]) { const c = along + way * off, spot = back([f.A[0] + f.u[0] * c, f.A[1] + f.u[1] * c], f.n); if (spot) return spot; } return null; };
  // a wall that holds only a corner unit: you look straight into that corner
  const only = used.includes(f.k) && !design.walls[f.k].modules.length && cornersAlong(design, f.k, units)[0], into = only && back(only.P, [(only.a[0] + only.b[0]) / Math.SQRT2, (only.a[1] + only.b[1]) / Math.SQRT2]);
  if (into) return into;
  return at(runs.length ? bestMiddle(runs, (c) => Math.min(84, (at(c)?.far || 0) * 0.85)) : f.len / 2);
}

// How far apart two floor boxes are, measured straight across or straight out: what is left to walk through.
const apart = (a, b) => Math.max(a.x[0] - b.x[1], b.x[0] - a.x[1], a.z[0] - b.z[1], b.z[0] - a.z[1]);
// The walls as floor boxes. In a custom room each is a line; a box room's are solid to the outside.
function wallBoxes(design) {
  if (isCustom(design)) return design.shape.pts.map((p, i, all) => { const q = all[(i + 1) % all.length]; return { x: [Math.min(p[0], q[0]), Math.max(p[0], q[0])], z: [Math.min(p[1], q[1]), Math.max(p[1], q[1])] }; });
  const W = design.walls.back.width, D = roomDepth(design), far = 1e4;
  return [{ x: [-far, far], z: [-far, 0] }, { x: [-far, far], z: [D, far] }, { x: [-far, 0], z: [-far, far] }, { x: [W, far], z: [-far, far] }];
}
const boxName = (b) => (b.index == null ? b.label : `the cabinets on ${wallRef(b.wall)}`);
// What is wrong with where the island stands. The words name what it is too close to but not by how
// much, so that a nudge on an island that is already too close is not a new problem (newProblems).
export function islandProblems(design, boxes = footprints(design), blocks = roomBlocks(design)) {
  if (!islandOn(design)) return [];
  const b = islandBox(design), out = [];
  if (isCustom(design) ? !boxInShape(design.shape.pts, b) : b.x[1] > design.walls.back.width + 0.01 || b.z[1] > roomDepth(design) + 0.01) out.push("The island would go through a wall.");
  else if (wallBoxes(design).some((w) => apart(b, w) < WALKWAY - 0.01)) out.push(`The island would leave less than ${WALKWAY}" to walk past a wall.`);
  for (const c of boxes) out.push(overlap(b, c) ? `The island would hit ${boxName(c)}.` : apart(b, c) < WALKWAY - 0.01 ? `The island would leave less than ${WALKWAY}" to walk past ${boxName(c)}.` : "");
  for (const c of blocks) {
    if (c.from >= ISLAND_TOP) continue;
    if (overlap(b, c)) out.push(`The island would hit ${c.label}.`);
    else if (c.wall.startsWith("b") && apart(b, c) < WALKWAY - 0.01) out.push(`The island would leave less than ${WALKWAY}" to walk past ${c.label}.`);
  }
  if (lowestCeiling(design, b) < ISLAND_TOP) out.push("The island would be under the sloped ceiling.");
  const hits = new Set(out.filter((m) => m.includes(" hit ")).map((m) => m.replace("would hit", "would leave less than " + WALKWAY + '" to walk past')));
  return [...new Set(out)].filter((m) => m && !hits.has(m)); // one it runs into is not also said to be too close
}
// The room to walk on each side of the island, to the nearest cabinet, column or wall straight across from it.
export function islandGaps(design) {
  const b = islandBox(design);
  const things = [...footprints(design), ...roomBlocks(design).filter((c) => c.wall.startsWith("b") && c.from < ISLAND_TOP), ...wallBoxes(design)];
  const gap = (side) => {
    const [ax, cross] = side === "left" || side === "right" ? ["x", "z"] : ["z", "x"], lo = side === "left" || side === "back";
    const ds = things.filter((c) => c[cross][0] < b[cross][1] - 0.01 && c[cross][1] > b[cross][0] + 0.01)
      .map((c) => (lo ? b[ax][0] - c[ax][1] : c[ax][0] - b[ax][1])).filter((d) => d > -0.01);
    return ds.length ? +Math.max(0, Math.min(...ds)).toFixed(2) : null;
  };
  return { left: gap("left"), right: gap("right"), back: gap("back"), front: gap("front") };
}
// The roomiest place for an island made of `units`: where the narrowest way past it is widest. Tries
// the ways it can be turned in `rots`. Returns the island, or null when it fits nowhere.
export function placeIsland(design, { units, two }, rots = [0, 1]) {
  if (design.type === "reach") return null;
  const boxes = footprints(design), blocks = roomBlocks(design).filter((c) => c.from < ISLAND_TOP);
  const solid = [...boxes, ...blocks.filter((c) => c.wall.startsWith("b")), ...wallBoxes(design)], swings = blocks.filter((c) => c.wall.startsWith("o"));
  const R = isCustom(design) ? shapeBox(design) : { W: design.walls.back.width, D: roomDepth(design) };
  let best = null, room = WALKWAY - 0.01;
  for (const rot of rots) {
    const il = { x: 0, z: 0, rot, ...(two ? { two: true } : {}), units }, [w, d] = islandSize(il);
    const steps = (len, size) => { const out = []; for (let v = WALKWAY; v <= len - size - WALKWAY + 0.01; v += 1) out.push(v); if (out.length) out.push((len - size) / 2); return out; };
    for (const x0 of steps(R.W, w)) for (const z0 of steps(R.D, d)) {
      const x = Math.round(x0 * 4) / 4, z = Math.round(z0 * 4) / 4, b = { x: [x, x + w], z: [z, z + d] };
      const least = best ? room + 0.1 : room; // as near as this to anything, and there is no walking past it, or it is no better than the best so far
      let free = Infinity;
      for (const c of solid) if ((free = Math.min(free, apart(b, c))) <= least) break;
      if (free <= least) continue;
      if (swings.some((c) => overlap(b, c)) || (isCustom(design) && !boxInShape(design.shape.pts, b)) || lowestCeiling(design, b) < ISLAND_TOP) continue;
      room = free; best = { ...il, x, z };
    }
  }
  if (!best) return null;
  // the narrowest way past it decides the spot; in the other direction, stand it midway between what is on either side
  const t = { ...design, island: best };
  for (const [ax, lo, hi] of [["x", "left", "right"], ["z", "back", "front"]]) {
    const g = islandGaps(t), by = Math.round(((g[hi] ?? 0) - (g[lo] ?? 0)) * 2) / 4;
    const next = { ...t, island: { ...t.island, [ax]: t.island[ax] + by } }, b = islandBox(next);
    if (g[lo] != null && g[hi] != null && solid.every((c) => apart(b, c) > room - 0.3) && !islandProblems(next).length) t.island = next.island;
  }
  return t.island;
}
// The first island offered: as long as fits, with drawers on one side.
export function firstIsland(design) {
  for (const ws of [[36, 36], [30, 30], [24, 24], [36], [30], [24], [18], [15], [12]]) {
    const il = placeIsland(design, { units: ws.map((w) => ({ w, front: "3dr" })) });
    if (il) return il;
  }
  return null;
}
// Change the island (its cabinets, sides or turn) and keep it centred where it was; if it doesn't fit
// there it goes to the roomiest place that takes it. Where there is none it stays, for the overlap
// rules to say why.
export function reshapeIsland(design, change) {
  const was = islandBox(design);
  const il = { ...design.island, ...change };
  if (!il.two) { delete il.two; il.units = il.units.map(({ back, ...u }) => u); } else il.units = il.units.map((u) => ({ ...u, back: u.back || u.front }));
  const [w, d] = islandSize(il), mid = (a, size) => Math.max(0, Math.round(((a[0] + a[1]) / 2 - size / 2) * 4) / 4);
  design.island = { ...il, x: mid(was.x, w), z: mid(was.z, d) };
  if (islandProblems(design).length) design.island = placeIsland(design, il, [il.rot]) || ("rot" in change ? null : placeIsland(design, il, [(il.rot + 1) % 4])) || design.island;
  return design.island;
}
// Put a stacker `h` high (or none: 0) on every cabinet of the closet that can have one. One that would
// hit something is left as it was. Returns how many were left.
export function stackAll(design, h) {
  let left = 0;
  for (const k of activeWalls(design)) for (const m of design.walls[k].modules) {
    if (styleById[m.style].filler || (m.stack || 0) === h) continue;
    const was = m.stack, before = collisions(design);
    if (h) m.stack = h; else delete m.stack;
    if (h && newProblems(before, collisions(design)).length) { left++; if (was) m.stack = was; else delete m.stack; }
  }
  return left;
}
// Whether a stacker `h` high fits under the ceiling, with the crown on top if there is one.
export const stackFits = (design, h) => HEIGHT + h + (crownOf(design)?.h || 0) <= design.ceiling;

// --- crown moulding -----------------------------------------------------------------
// Where the crown turns back along a cabinet's side. For every module, `lo` and `hi` are how
// much of its side is open at each end (lo: the end at the start of the wall's run), measured
// back from the front: 0 when it butts a wall or a cabinet at least as deep, the full depth when
// nothing is beside it. Probes just past each end, from the front back toward the wall.
// On a cabinet with a stacker the crown goes on the stacker, at the stacker's depth (`y` is the height
// it sits at), and only what is at least that tall beside it counts as a neighbour.
export function crownPlan(design) {
  if (!crownOf(design)) return null;
  const geo = wallGeometry(design);
  // every box as it is at the height of its own top; a stacker's doors stand in front of its box
  const boxes = footprints(design).map((b) => {
    if (!b.up) return b;
    const m = design.walls[b.wall].modules[b.index], f = wallFrame(design, b.wall);
    return { ...b, top: b.up.top, ...wallBox(f, geo[b.wall].xs[b.index], m.w, Math.min(depthOf(m), stackerOf(m).d + T)) };
  });
  const cols = design.obstacles.filter((o) => o.kind === "column").map((b) => ({ x: [b.x, b.x + b.w], z: [b.z, b.z + b.d] }));
  const custom = isCustom(design);
  const W = design.walls.back.width, RD = roomDepth(design);
  const inRoom = (x, z) => (custom ? insideShape(design.shape.pts, x, z) : x > 0 && x < W && z > 0 && z < RD);
  const inBox = (b, x, z) => x > b.x[0] && x < b.x[1] && z > b.z[0] && z < b.z[1];
  const back = -Math.min(...crownOf(design).pts.map(([o]) => o)); // how far the crown reaches back over the top
  const plan = {};
  for (const k of activeWalls(design)) {
    const f = wallFrame(design, k);
    plan[k] = design.walls[k].modules.map((m, i) => {
      const s = geo[k].xs[i];
      const up = stackerOf(m), y = HEIGHT + (up?.h || 0);
      const d = up ? up.d : depthOf(m);
      const open = (along) => {
        // sizes are in quarter inches, so sample in the middle of each quarter
        for (let out = d - 0.125; out > 0; out -= 0.25) {
          const [x, z] = onWall(f, s, m.w, along, out);
          const covered = !inRoom(x, z) || cols.some((b) => inBox(b, x, z)) ||
            boxes.some((b) => !(b.wall === k && b.index === i) && b.top >= y && inBox(b, x, z));
          if (covered) { const o = d - out - 0.125; return o < 0.5 ? 0 : +o.toFixed(2); }
        }
        return d;
      };
      // where a cabinet on the next wall stands in front of this one (an inside corner), the
      // front length stops where that cabinet's crown begins, so the two meet in the corner
      const other = (x, z) => boxes.some((b) => b.wall !== k && b.top >= y && inBox(b, x, z));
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
      // nor can one be seen where the next wall's cabinets begin at the front corner of this one: they close off the corner behind them, up to the wall
      const shut = (along, dir) => { for (let at = along; ; at += dir) { const p = onWall(f, s, m.w, at, d + 0.375); if (!inRoom(...p)) return true; if (!other(...p)) return false; } };
      return { y, d, w: m.w, lo: (cutLo && !hidden) || shut(-0.375, -1) ? 0 : open(-0.375), hi: (cutHi && !hidden) || shut(m.w + 0.375, 1) ? 0 : open(m.w + 0.375), cutLo, cutHi };
    });
  }
  // corner units: the two ends of the L are open unless a cabinet stands beside them
  plan.corners = {};
  for (const u of cornersOn(design)) {
    const { size: S, d } = u;
    const covered = (x, z) => !inRoom(x, z) || cols.some((b) => inBox(b, x, z)) || boxes.some((b) => b.wall !== `c${u.key}` && inBox(b, x, z));
    const open = (at) => {
      for (let out = d - 0.125; out > 0; out -= 0.25) {
        if (covered(...at(out))) { const o = d - out - 0.125; return o < 0.5 ? 0 : +o.toFixed(2); }
      }
      return d;
    };
    // a: the end on the first of its two walls (cornerPlace); b: the end on the other
    plan.corners[u.key] = { size: S, d, a: open((out) => cornerPoint(u, S + 0.375, out)), b: open((out) => cornerPoint(u, out, S + 0.375)) };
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

// Fixed things in the room that cabinets can't go over. `from` is how far up the wall each starts:
// what stays under a high window or a soffit is clear of it.
function roomBlocks(design) {
  const out = [];
  design.openings.forEach((o, i) => {
    if (!openingShown(design, o)) return;
    out.push({ from: o.kind === "window" ? o.sill : 0, label: openingLabel(o) + (o.kind === "door" && o.swing !== "out" ? " (and its swing)" : ""), wall: `o${i}`, ...openingBox(design, o) });
  });
  design.obstacles.forEach((b, i) => {
    // only where a soffit is under the ceiling: the pictures show that part too
    const part = obstaclePart(design, b);
    if (!part) return;
    out.push({ from: part.y0, label: b.kind === "column" ? "the column" : `the soffit (${b.bottom}" high)`, wall: `b${i}`, x: part.x, z: part.z });
  });
  return out;
}

const overlap = (a, b) => a.x[0] < b.x[1] - 0.01 && b.x[0] < a.x[1] - 0.01 && a.z[0] < b.z[1] - 0.01 && b.z[0] < a.z[1] - 0.01;
// A cabinet's box, then its stacker's, each up to its own top; the crown is on the upper one.
const levels = (design, b) => {
  const crown = crownOf(design)?.h || 0;
  return b.up ? [b, { ...b.up, top: b.up.top + crown }] : [{ ...b, top: b.top + crown }];
};

// Everything that stops the closet from going in: a run longer than its wall,
// cabinets taking the same floor space, or cabinets over a window, door, column,
// soffit or under a low or sloped ceiling.
export function collisions(design) {
  const out = [];
  const geo = wallGeometry(design), units = cornersOn(design);
  for (const [k, g] of Object.entries(geo)) {
    // a wall with nothing on it is not too full, however short it is; a corner unit that is too big for it is
    if (g.free < -0.001 && (design.walls[k].modules.length || units.some((u) => u.walls.includes(k)))) out.push(`${wallRef(k).replace(/^./, (c) => c.toUpperCase())} would be over by ${+(-g.free).toFixed(2)}".`);
  }
  const boxes = footprints(design);
  const hasCab = boxes.length > 0;
  const top = cabinetTop(design);
  if (hasCab && design.ceiling < top) out.push(`The ${design.ceiling}" ceiling is lower than the ${topLabel(design)}.`);
  const blocks = roomBlocks(design);
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    for (let j = i + 1; j < boxes.length; j++) if (a.wall !== boxes[j].wall && overlap(a, boxes[j])) out.push(`${cap(a.label)} would hit ${boxes[j].label}.`);
    for (const b of blocks) {
      const p = levels(design, a).find((l) => l.top > b.from && overlap(l, b)); // the cabinet itself is named before its stacker
      if (p) out.push(`${cap(p.label)} would hit ${b.label}.`);
    }
  }
  if (isCustom(design)) {
    for (const b of boxes) if (!boxInShape(design.shape.pts, b)) out.push(`${b.label[0].toUpperCase()}${b.label.slice(1)} would go through a wall.`);
  }
  if (design.slope) {
    for (const b of boxes) {
      const p = levels(design, b).find((l) => design.ceiling >= l.top && lowestCeiling(design, l) < l.top - 0.01);
      if (p) out.push(`${cap(p.label)} would be under the sloped ceiling (${lowestCeiling(design, p)}" high there).`);
    }
  }
  out.push(...islandProblems(design, boxes, blocks));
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
  const rest = (d) => JSON.stringify({ ...d, walls: Object.fromEntries(Object.entries(d.walls).map(([k, w]) => [k, { ...w, modules: [] }])), corners: null, island: null, cab: null, lent: null });
  // a wall may have gone off with the corner unit that was all it held (putCorner)
  const walls = Object.keys({ ...before.cab, ...now.cab }).every((k) => !!before.cab[k] === !!now.cab[k] || (before.cab[k] && !before.walls[k].modules.length));
  if (!walls || rest(before) !== rest(now) || Object.keys(before.walls).join() !== Object.keys(now.walls).join()) return false;
  let fewer = false;
  if (JSON.stringify(now.island || null) !== JSON.stringify(before.island || null)) {
    if (now.island) return false;
    fewer = true;
  }
  for (const side of new Set([before, now].flatMap((d) => Object.keys(d.corners || {})))) {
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

// An interior of the customer's own that Artisan can't make (a rod too low, a shelf in the drawers).
export const cannotBuild = (m) => !!m?.custom && !!moduleInfo(m).custom && customProblems(m.w, m.depth, m.custom).length > 0;
// Which cabinets are in trouble, for drawing them red: "back:2", "corner:left", "island".
// What is marked red, by cabinet, and the word on it: "Overlaps", "Too tall" where only the ceiling is too low for it,
// "Can’t be built" for an interior that doesn't work.
export const clashSet = (design) => new Set(clashWords(design).keys());
export function clashWords(design) {
  const words = new Map(), out = { add: (k, word = "Overlaps") => { if (word === "Overlaps" || !words.has(k)) words.set(k, word); } };
  const key = (b) => (b.wall.startsWith("c") && b.index == null ? `corner:${b.wall.slice(1)}` : `${b.wall}:${b.index}`);
  const geo = wallGeometry(design);
  for (const [k, g] of Object.entries(geo)) {
    if (g.free >= -0.001) continue;
    design.walls[k].modules.forEach((m, i) => { if (g.xs[i] + m.w > g.end + 0.001) out.add(`${k}:${i}`); });
  }
  const boxes = footprints(design), blocks = roomBlocks(design);
  boxes.forEach((a, i) => {
    const ls = levels(design, a);
    if (ls.some((l) => blocks.some((b) => l.top > b.from && overlap(l, b)))) out.add(key(a));
    if (ls.some((l) => design.ceiling < l.top || (design.slope && lowestCeiling(design, l) < l.top - 0.01))) out.add(key(a), "Too tall");
    for (let j = i + 1; j < boxes.length; j++) if (a.wall !== boxes[j].wall && overlap(a, boxes[j])) { out.add(key(a)); out.add(key(boxes[j])); }
    if (isCustom(design) && !boxInShape(design.shape.pts, a)) out.add(key(a));
  });
  if (islandProblems(design, boxes, blocks).length) out.add("island");
  for (const { k, i, whole } of blockedFronts(design, boxes)) out.add(`${k}:${i}`, whole ? "Out of reach" : "Can’t open");
  for (const k of activeWalls(design)) {
    design.walls[k].modules.forEach((m, i) => { if (cannotBuild(m)) words.set(`${k}:${i}`, "Can’t be built"); });
  }
  return words;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

// A problem as the customer reads it, with what to do about it.
export function problemText(m) {
  const said = m.replace(" would be ", " is ").replace(" would hit ", " hits ").replace(" would leave ", " leaves ");
  if (/^The (window|door) .* ceiling \(/.test(m)) return `${said} Lower it or raise the ceiling.`;
  if (m.startsWith("The island would")) return `${said} Move it, turn it or make it smaller.`;
  if (m.startsWith("The stacker on")) return `${said} Take the stacker off that cabinet, or change the room.`;
  if (/ cabinets with stackers/.test(m)) return `${said} Take the stackers off or raise the ceiling.`;
  if (m.startsWith("The custom interior")) return `${said} Change it in the interior editor.`;
  if (m.includes("crown moulding")) return `${said} Pick no crown or raise the ceiling.`;
  if (/^The [\d.]+" ceiling is lower than the /.test(m)) return `${said} Check the ceiling height under Room: the cabinets come in one height.`;
  return `${said} Move, narrow or remove that cabinet, or change the room.`;
}
export const problems = (design) => [...collisions(design).map(problemText), ...blockedFronts(design).map(({ k, i, by, whole, what }) => {
  const { code } = moduleInfo(design.walls[k].modules[i]), at = wallRef(by);
  return whole ? `${code} on ${wallRef(k)} stands behind the cabinets on ${at}, so nobody can reach it. Move one of them, or use a corner unit there.`
    : `${code} on ${wallRef(k)} stands partly behind the cabinets on ${at}, so its ${what} can’t open. Move one of them, or use a corner unit there.`;
})];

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
  if (!isObj(d.corners) || !Object.values(d.corners).some(Boolean)) delete d.corners;
  if (!d.lead?.length) delete d.lead;
  if (isObj(d.room) && d.room.wall === "white" && d.room.floor === "oak" && d.room.decor !== false) delete d.room;
  if (d.crown == null) delete d.crown;
  if (d.finish === "oak") delete d.finish;
  if (d.wallT === WALL_T.def) delete d.wallT;
  if (d.ceiling === CEILING.def) delete d.ceiling;
  if (d.slope == null) delete d.slope;
  if (!isObj(d.island)) delete d.island;
  delete d.lent; // (putCorner: only for as long as the page is open)
  delete d.aside; // windows and doors waiting for the closet to be a walk-in again (applyPreset): no part of the closet as it is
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
  if (STACK_HEIGHTS.includes(m.stack)) out.stack = m.stack;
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
  const island = cleanIsland(bx.island);
  if (island) out.island = island;
  return out;
}
function cleanIsland(il) {
  if (!isObj(il) || !Array.isArray(il.units)) return null;
  const two = il.two === true;
  const style = (v) => (own(islandStyle, v) ? v : "3dr");
  const units = il.units.slice(0, ISLAND_MAX).filter(isObj).map((u) => ({
    w: nearest(ISLAND_WIDTHS, num(u.w, 0, 1000, 24)), front: style(u.front), ...(two ? { back: style(u.back) } : {}),
  }));
  if (!units.length) return null;
  const at = (v) => +num(v, 0, LIMITS.coord, 0).toFixed(2);
  return { x: at(il.x), z: at(il.z), rot: [0, 1, 2, 3].includes(il.rot) ? il.rot : 0, ...(two ? { two } : {}), units };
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
  if (shape) for (const k of shape.ids) if (own(corners, k)) d.corners[k] = cleanCorner(corners[k]); // (null: one was taken out there, asItCame)
  const lead = ["left", "right"].filter((k) => Array.isArray(raw.lead) && raw.lead.includes(k)); // the side walls that go into their back corner (wallGeometry)
  if (lead.length) d.lead = lead;
  const room = isObj(raw.room) ? raw.room : {};
  d.room = { wall: own(ROOM_WALLS, room.wall) ? room.wall : "white", floor: own(ROOM_FLOORS, room.floor) ? room.floor : "oak", decor: room.decor !== false };
  // Artisan sells one crown for closets. Designs saved with an earlier profile keep a crown: the flat one.
  d.crown = own(CROWNS, raw.crown) ? raw.crown : RETIRED_CROWNS.includes(raw.crown) ? "flat" : null;
  if (OFFERED.includes(raw.finish) && raw.finish !== "oak") d.finish = raw.finish; // one that is no longer offered: Slab Oak
  d.wallT = num(raw.wallT, WALL_T.min, WALL_T.max, WALL_T.def);
  d.ceiling = typeof raw.ceiling === "number" && raw.ceiling >= CEILING.min && raw.ceiling <= CEILING.max ? raw.ceiling : CEILING.def;
  d.slope = shape ? null : cleanSlope(raw.slope, d.ceiling);
  const onRoom = (k) => (shape ? shape.ids.includes(k) : own(BASE_NAMES, k));
  d.openings = cleanOpenings(d, raw.openings, onRoom);
  d.obstacles = cleanObstacles(raw.obstacles);
  const island = cleanIsland(raw.island);
  if (island) d.island = island;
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
  const units = cornersOn(d);
  for (const u of units) {
    const info = cornerInfo(u);
    count++;
    lines.push(`${cornerName(d, u.key)}: ${info.name}, part ${info.code}.`);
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
    if (!mods.length) { lines.push(`${WALL_NAMES[k]}: ${units.some((u) => u.walls.includes(k)) ? "nothing beside the corner unit" : "no cabinets"} yet.`); continue; }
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
        stackerOf(m) ? `with a ${inches(m.stack)} high stacker cabinet on top, part ${stackerOf(m).code}` : "",
      ].filter(Boolean).join(", "));
    });
    const deep = cabs.length && !mixed ? ` ${cabs.length > 1 ? "All are" : "It is"} ${DEPTHS[cabs[0].depth].label}.` : "";
    lines.push(`${WALL_NAMES[k]}, ${order}: ${list.join("; ")}.${deep}${room}`);
  }

  const crown = crownItem(d);
  lines.push(crown ? `Crown moulding: ${CROWNS[d.crown].name}, about ${Math.ceil(crown.inches / 12)} feet. With it the closet is ${inches(cabinetTop(d))} tall.` : `No crown moulding. The cabinets are ${inches(HEIGHT)} tall${stackTop(d) ? `, ${inches(cabinetTop(d))} with the stackers` : ""}.`);
  if (islandOn(d)) {
    const b = islandBox(d), il = d.island, side = (key) => il.units.map((u) => `${islandStyle[u[key]].name.toLowerCase()}, ${inches(u.w)} wide`).join("; ");
    count += il.units.length * (il.two ? 2 : 1);
    lines.push(`Island of Artisan kitchen cabinets, ${inches(b.x[1] - b.x[0])} by ${inches(b.z[1] - b.z[0])} and ${inches(ISLAND_H)} high without a countertop, ${inches(b.x[0])} from the left and ${inches(b.z[0])} from the back. ${il.two ? `One side: ${side("front")}. Other side: ${side("back")}` : `Cabinets: ${side("front")}`}.`);
  }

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

  const short = `${custom ? "Custom room" : layoutName(d)} with ${plural(count, "cabinet")} on ${plural(walls.length, "wall")}${crown ? ` and ${CROWNS[d.crown].name.toLowerCase()} crown moulding` : ""}${islandOn(d) ? `${crown ? "," : ""} and an island` : ""}${probs.length ? `. ${plural(probs.length, "problem")} to fix` : ""}.`;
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
    const rods = (look.rods || []).length, shelves = (look.shelves || []).filter((y) => !(look.drawers && y === DRAWER_TOP)).length; // the board over the drawers isn't one of them, as in the cabinet's own description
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
  for (const u of cornersOn(design)) {
    // a corner unit has a rod (or shelf) along each of its two wings
    const look = cornerInfo(u).look, wing = u.size - u.d - T;
    add({ rods: [...(look.rods || []), ...(look.rods || [])], shelves: look.shelves }, wing);
  }
  if (islandOn(design)) {
    for (const u of design.island.units) for (const id of [u.front, ...(design.island.two ? [u.back] : [])]) {
      const st = islandStyle[id];
      s.drawers += st.drawers; s.shelves += st.shelves; s.shelfIn += st.shelves * (u.w - 2 * T);
    }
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
