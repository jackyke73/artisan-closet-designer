// The designer's closet as a model for the lifelike picture (real.js): the room with its walls cut open,
// real floor boards, windows and doors, and every cabinet part taken over from the 3D view (scene.js).
// Seen from outside it stands on a sheet of paper, the walls in the way cut low; from inside it
// is a closed room with a ceiling. All sizes are inches.
import * as THREE from "three";
import { SKIN, UNITS, linear, postSkin } from "./real.js";
import { activeWalls, ceilingAt, cornersOn, finishOf, insideCornerAt, insideShape, isCustom, isWalk, roomDepth, shapeBox, shapeWalls, standing, ROOM_FLOORS, ROOM_WALLS } from "./design.js";
import { T } from "./catalog.js";

export const CURB = 5.4; // how high a wall stays that is cut away, and a cabinet: just above its bottom shelf, so that it ends in a clean top
// Floors, and walls that are not white, as they are under this light: a shade deeper than their swatch, which is what the sun makes of them.
const WALL_SHADE = [0.7, 0.74, 0.8];
const FLOORS = { oak: "#ab9075", walnut: "#70563f", grey: "#938f88", carpet: "#c3baad" };
const rad = Math.PI / 180;
const DARK = [0.0165, 0.0162, 0.0178], GUN = [0.058, 0.056, 0.065], TRIM = linear("#f8f6f1");

// ---- the room's shape ---------------------------------------------------------------------------------------
// Each wall: k, where it starts (A), the way along it (u) and into the room (n), its length, and from where to
// where its body runs, past the corners.
export function roomWalls(design, inside = false) {
  const t = design.wallT || 4.5;
  if (isCustom(design)) {
    const ws = shapeWalls(design);
    return ws.map((f, i) => ({ k: f.k, A: f.A, u: f.u, n: f.n, len: f.len, a: insideCornerAt(ws, i) ? 0 : t, b: f.len + (insideCornerAt(ws, (i + 1) % ws.length) ? t : 0) }));
  }
  const W = design.walls.back.width, D = roomDepth(design), walk = isWalk(design), out = walk ? 0 : t;
  const list = [
    { k: "back", A: [0, 0], u: [1, 0], n: [0, 1], len: W, a: -t, b: W + t }, { k: "left", A: [0, 0], u: [0, 1], n: [1, 0], len: D, a: 0, b: D + (inside ? 0 : out) },
    { k: "right", A: [W, 0], u: [0, 1], n: [-1, 0], len: D, a: 0, b: D + (inside ? 0 : out) },
  ];
  if (walk) list.push({ k: "front", A: [0, D], u: [1, 0], n: [0, -1], len: W, a: -t, b: W + t });
  return list;
}

// Which way the closet looks: the side its cabinets open to, and from where it is best seen and lit.
// turn: how far round from straight ahead, + is to the right; pitch: how far from above. Degrees.
export function facing(design) {
  const walls = roomWalls(design), on = activeWalls(design), v = [0, 0], units = cornersOn(design);
  let sides = 0;
  for (const w of walls) { // a corner unit counts for both of its walls
    const full = on.includes(w.k) && (design.walls[w.k]?.modules.length || units.some((u) => u.walls.includes(w.k)));
    if (!full) continue;
    sides++; v[0] += w.n[0] * w.len; v[1] += w.n[1] * w.len;
  }
  const walk = isWalk(design) || isCustom(design), far = Math.hypot(...v);
  let turn = far > 20 ? Math.atan2(v[0], v[1]) / rad : 0;
  const both = sides > 2 || (sides === 2 && far < 20);
  if (sides <= 1) turn += 27; // one wall of cabinets is seen a little from the side
  const pitch = !walk ? 17 : both ? 38 : 31, fov = both ? 40 : 26;
  // In a room of any shape cabinets can stand on opposite sides, and a corner unit is cut away with either of its walls. Where
  // something would be missing from there, the look round the room goes to where the least is (and to its front, where it can).
  if (walk && sides > 1) {
    const things = standing(design), box = isCustom(design) ? shapeBox(design) : { W: design.walls.back.width, D: roomDepth(design) }, all = things.reduce((s, t) => s + t.w, 0);
    const away = (0.55 * Math.hypot(box.W, box.D) * Math.cos(pitch * rad)) / Math.tan((fov * rad) / 2); // about where the camera will be
    const look = (a) => {
      const dir = [Math.sin(a * rad), Math.cos(a * rad)], p = [box.W / 2 + dir[0] * away, box.D / 2 + dir[1] * away];
      let lost = 0, plain = 0;
      for (const { on, w } of things) {
        if (on.some((f) => (p[0] - f.A[0]) * f.n[0] + (p[1] - f.A[1]) * f.n[1] < 0)) lost += w;
        plain += (w * on.reduce((q, f) => q + f.n[0] * dir[0] + f.n[1] * dir[1], 0)) / on.length;
      }
      return { lost: lost / all, score: lost / all - (0.15 * plain) / all + 0.0004 * Math.abs(a) };
    };
    const here = look(turn);
    if (here.lost > 0.01) {
      let most = here.score - 0.05;
      for (let i = 0; i < 36; i++) { const a = i * 10 - 180, { score } = look(a); if (score < most) { most = score; turn = a; } }
    }
  }
  return { turn, pitch, fov, side: both ? 21 : 15, up: walk ? 52 : 46 };
}
// The way the sunlight goes for someone who looks from `turn` degrees round the room and `high` degrees up: it comes over
// their right shoulder, so that shadows fall away behind what throws them, and from nearly overhead for a look from above.
export function sunFor(face, turn, high = 0) {
  const k = Math.min(1, Math.max(0, (high - 50) / 30)), up = (face.up + (76 - face.up) * k * k * (3 - 2 * k)) * rad, a = (turn + face.side) * rad;
  return [-Math.sin(a) * Math.cos(up), -Math.sin(up), -Math.cos(a) * Math.cos(up)];
}

const quat = (ux, uz) => { const a = Math.atan2(-uz, ux) / 2; return [0, Math.sin(a), 0, Math.cos(a)]; };
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return ((h >>> 0) % 9973) / 9973; };

// Where the ceiling lights hang: one in the middle, and in a big room enough of them that none lights more than about 11 by 11 feet.
function spread(x0, x1, z0, z1) {
  const n = (a, b) => Math.max(1, Math.min(4, Math.round((b - a) / 130))), nx = n(x0, x1), nz = n(z0, z1), out = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) out.push([x0 + ((x1 - x0) * (i + 0.5)) / nx, z0 + ((z1 - z0) * (j + 0.5)) / nz]);
  return out;
}

// Where the lamps of a walk-in hang: [x0, z0, x1, z1, y] each, y the ceiling over it. They hang under the highest part of the
// room and clear of its walls, also where the ceiling slopes all the way. A drawn room's floor is taken rectangle by
// rectangle (`cells`), the largest first, so that each arm of it has light of its own; `mid` is a spot in it, for one of many small corners.
export function lampsOf(design, cells, mid = null) {
  const custom = isCustom(design), W = custom ? shapeBox(design).W : design.walls.back.width, D = roomDepth(design), ceil = design.ceiling || 96, s = custom ? null : design.slope;
  const r = Math.min(9, W / 6), least = 40; // half a lamp's width; how much of a slope's high end counts as the highest part
  let at = [];
  if (custom) {
    const size = ([x0, z0, x1, z1]) => (x1 - x0) * (z1 - z0);
    for (const [x0, z0, x1, z1] of [...cells].sort((a, b) => size(b) - size(a))) {
      if (Math.min(x1 - x0, z1 - z0) < 2 * r + 6) continue;
      for (const p of spread(x0, x1, z0, z1)) if (!at.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 90)) at.push(p);
    }
    if (!at.length) at = [mid || [W / 2, D / 2]];
  } else {
    let [x0, x1, z0] = [0, W, 0];
    if (s?.wall === "back") z0 = Math.max(0, Math.min(D - least, s.run));
    if (s?.wall === "left") x0 = Math.max(0, Math.min(W - least, s.run));
    if (s?.wall === "right") x1 = Math.min(W, Math.max(least, W - s.run));
    at = spread(x0, x1, z0 + (D - z0 > 60 ? 12 : 0), D);
  }
  return at.map(([x, z]) => [x - r, z - r, x + r, z + r, s ? Math.min(...[[x - r, z - r], [x + r, z - r], [x - r, z + r], [x + r, z + r]].map((p) => ceilingAt(design, ...p))) : ceil]);
}

// The outline of a custom room as a few rectangles.
export function floorCells(design, W, D) {
  if (!isCustom(design)) return [[0, 0, W, D]];
  const pts = design.shape.pts, xs = [...new Set(pts.map((p) => p[0]))].sort((a, b) => a - b), zs = [...new Set(pts.map((p) => p[1]))].sort((a, b) => a - b), out = [];
  for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
    if (!insideShape(pts, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
    const last = out.at(-1);
    if (last && last[1] === zs[j] && last[2] === xs[i]) last[2] = xs[i + 1]; else out.push([xs[i], zs[j], xs[i + 1], zs[j + 1]]);
  }
  return out;
}

// ---- building ---------------------------------------------------------------------------------------------------
// Hand the closet in `view` (the 3D view, just rebuilt for `design`) to `real`. Returns what the view needs to
// know: each cabinet's unit, each wall's, and the room's measures.
export function handOver(real, view, design, { inside = false, things = null } = {}) {
  const custom = isCustom(design), box = custom ? shapeBox(design) : null, walk = isWalk(design) || custom;
  const W = custom ? box.W : design.walls.back.width, D = roomDepth(design), t = design.wallT || 4.5, ceil = design.ceiling || 96;
  const room = design.room || {}, paint = linear(ROOM_WALLS[room.wall]?.color || "#f3efe8").map((c, i) => (ROOM_WALLS[room.wall] && room.wall !== "white" ? c * WALL_SHADE[i] : c)), floor = ROOM_FLOORS[room.floor] || ROOM_FLOORS.oak, wood = finishOf(design);
  const out = { walls: {}, units: new Map(), doors: [], posts: new Map(), W, D, ceil, inside, gain: 1, face: facing(design) };
  real.begin();
  const B = (o) => real.board(o), between = (x, y, z) => ({ c: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2], h: [(x[1] - x[0]) / 2, (y[1] - y[0]) / 2, (z[1] - z[0]) / 2] });

  // ---- floor and paper
  const ground = real.unit("ground"), planks = floor.grain !== false, tone = linear(FLOORS[room.floor] || floor.color);
  const lay = (x0, z0, x1, z1) => B({ unit: ground, key: `floor ${x0} ${z0}`, ...between([x0, x1], [-0.5, 0], [z0, z1]), r: 0, skin: planks ? SKIN.planks : SKIN.carpet, color: tone, spot: 1.1 });
  const cells = floorCells(design, W, D);
  cells.forEach((c) => lay(...c));
  if (!inside) B({ unit: ground, key: "paper", c: [W / 2, -0.62, D / 2], h: [330, 0.05, 330], r: 0, skin: SKIN.paper, spot: 5, casts: false });

  // ---- walls
  const { face } = out, toward = [Math.sin(face.turn * rad), Math.cos(face.turn * rad)];
  const walls = roomWalls(design, inside), used = new Set(activeWalls(design).filter((k) => design.walls[k]?.modules.length));
  for (const u of cornersOn(design)) for (const k of u.walls) used.add(k);
  const openings = (design.openings || []).filter((o) => walk || o.wall === "back");
  for (const w of walls) {
    const unit = real.unit(`wall ${w.k}`), here = openings.filter((o) => o.wall === w.k);
    // `solid`: it keeps the light out. An empty wall on the side the closet is first seen from lets it by, or the room would lie in the dark.
    out.walls[w.k] = { unit, solid: inside || used.has(w.k) || w.n[0] * toward[0] + w.n[1] * toward[1] > 0.05, w };
    const at = (u, v) => [w.A[0] + w.u[0] * u + w.n[0] * v, w.A[1] + w.u[1] * u + w.n[1] * v], q = quat(...w.u);
    const top = (u) => { const [x, z] = at(Math.min(Math.max(u, 0), w.len), 0); return ceilingAt(design, x, z); };
    // a piece of this wall: u0 to u1 along it, y0 to y1 up, v0 to v1 from its face into the room (below zero: into the wall)
    const piece = (key, u0, u1, y0, y1, v0, v1, o) => { if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return; const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); B({ unit, key, c: [x, (y0 + y1) / 2, z], h: [(u1 - u0) / 2, (y1 - y0) / 2, (v1 - v0) / 2], q, ...o }); };
    const s = design.slope, bend = s && !custom ? (s.wall === "back" ? (w.k === "left" || w.k === "right" ? s.run : null) : w.k === "back" || w.k === "front" ? (s.wall === "left" ? s.run : W - s.run) : null) : null;
    const slab = (key, u0, u1, low, y1 = null) => { // up to the ceiling, following its slope, when no top is given
      const y0 = low || -0.5; // down to the underside of the floor
      if (y1 != null) return piece(key, u0, u1, y0, y1, -t, 0, { r: 0, skin: SKIN.wall, color: paint, spot: 1.5 });
      const cuts = bend != null && bend > u0 + 0.1 && bend < u1 - 0.1 ? [[u0, bend], [bend, u1]] : [[u0, u1]];
      cuts.forEach(([a, b], i) => { const ha = top(a), hb = top(b), hi = Math.max(ha, hb); piece(`${key}${i}`, a, b, y0, hi, -t, 0, { r: 0, skin: SKIN.wall, color: paint, spot: 1.5, tops: Math.abs(ha - hb) > 0.01 ? [ha, hb] : null }); });
    };
    let from = w.a;
    const base = [];
    let run = 0;
    for (const o of [...here].sort((a, b) => a.at - b.at)) {
      const a = Math.max(o.at, w.a + 0.1), b = Math.min(o.at + o.w, w.b - 0.1), y0 = o.kind === "door" ? 0 : o.sill, y1 = Math.min(y0 + o.h, Math.min(top(a), top(b)) - 0.5);
      if (b - a < 1 || y1 - y0 < 1) continue;
      slab(`w${from}`, from, a, 0); slab(`o${a}`, a, b, y1); from = b;
      const c = 2.4, trim = { r: 0.12, skin: SKIN.trim, color: TRIM };
      piece("side", a - c, a, o.kind === "door" ? 0 : y0 - 1.2, y1 + c, 0, 0.7, trim); piece("side", b, b + c, o.kind === "door" ? 0 : y0 - 1.2, y1 + c, 0, 0.7, trim); piece("head", a - c - 0.2, b + c + 0.2, y1, y1 + c + 0.2, 0, 0.8, trim);
      if (o.kind === "window") {
        slab(`s${a}`, a, b, 0, y0 - 0.6);
        piece("sill", a - c - 0.5, b + c + 0.5, y0 - 1.1, y0, -t * 0.55, 1.7, trim);
        const e = 1.7, z0 = -t * 0.62, z1 = z0 + 1.3, mid = (y0 + y1) / 2;
        piece("sash", a, a + e, y0, y1, z0, z1, trim); piece("sash", b - e, b, y0, y1, z0, z1, trim); piece("sash", a, b, y1 - e, y1, z0, z1, trim); piece("sash", a, b, y0, y0 + e, z0, z1, trim); piece("rail", a, b, mid - 0.7, mid + 0.7, z0 - 0.1, z1 + 0.1, trim);
        if (b - a > 40) piece("post", (a + b) / 2 - 0.9, (a + b) / 2 + 0.9, y0, y1, z0, z1, trim);
        // from inside there is a garden out there; the model on its sheet of paper just has a pane of glass
        piece("view", a, b, y0, y1, z0 + 0.3, z0 + 0.5, inside ? { r: 0, skin: SKIN.outdoors, casts: false } : { r: 0, skin: SKIN.gloss, color: [0.8, 0.86, 0.88], set: "glass" });
        const p = at(a, -0.2);
        real.windows.push({ at: [p[0], y0, p[1]], u: [w.u[0] * (b - a), 0, w.u[1] * (b - a)], h: y1 - y0, n: [w.n[0], 0, w.n[1]], area: (b - a) * (y1 - y0), k: w.k });
      } else {
        const [x, z] = at((a + b) / 2, -t / 2), along = Math.abs(w.u[0]) > 0.5;
        lay(...(along ? [x - (b - a) / 2, z - t / 2, x + (b - a) / 2, z + t / 2] : [x - t / 2, z - (b - a) / 2, x + t / 2, z + (b - a) / 2]));
        base.push([run, a - c]); run = b + c;
        // the door itself: closed when the room is seen from inside, left out while its wall is cut low
        const leaf = real.unit(`door ${w.k} ${a}`), put = (key, u0, u1, y0_, y1_, v0, v1, more) => { const [x2, z2] = at((u0 + u1) / 2, (v0 + v1) / 2); B({ unit: leaf, key, c: [x2, (y0_ + y1_) / 2, z2], h: [(u1 - u0) / 2, (y1_ - y0_) / 2, (v1 - v0) / 2], q, ...more }); };
        const v = o.swing === "out" ? -t + 0.2 : -1.6, d = 0.35, door = { r: 0.08, skin: SKIN.trim, color: TRIM };
        put("leaf", a + 0.1, b - 0.1, 0.3, y1 - 0.1, v, v + 1.4, door);
        for (const [p0, p1] of [[8, (y1 - 8) * 0.44], [(y1 - 8) * 0.44 + 6, y1 - 7]]) for (const f of [[a + 5, b - 5, p1 - 1, p1], [a + 5, b - 5, p0, p0 + 1], [a + 5, a + 6, p0, p1], [b - 6, b - 5, p0, p1]]) put("panel", ...f, v + 1.4, v + 1.4 + d, door);
        put("knob", b - 4.2, b - 2.4, 35.6, 37.4, v + 1.4, v + 3.4, { r: 0.9, skin: SKIN.metal, color: DARK, set: "round", casts: false });
        out.doors.push({ unit: leaf, wall: w.k });
      }
    }
    slab(`w${from}`, from, w.b, 0);
    base.push([run, w.len]);
    if (walk) for (const [a, b] of base) if (b - a > 3) piece("baseboard", a, b, 0, 4.6, 0, 0.55, { r: 0.18, skin: SKIN.trim, color: TRIM });
  }
  if (!walk && !inside) lay(0, D, W, D + t); // a reach-in is open in front

  // columns and beams, each cut as one
  view.root.traverse((o) => {
    if (!o.userData.obstacle) return;
    const { of, beam, wall } = o.userData.obstacle, p = o.geometry.parameters, y = o.geometry.getAttribute("position");
    if (!out.posts.has(of)) out.posts.set(of, { unit: real.unit(`post ${of}`), o, beam, wall });
    let a = null, b = null; // under a slope its top runs from one height to another
    for (let i = 0; i < y.count; i++) if (y.getY(i) > -p.height / 2 + 0.01) { if (y.getX(i) < 0) a = Math.max(a ?? -1e9, y.getY(i)); else b = Math.max(b ?? -1e9, y.getY(i)); }
    const { x, z } = o.position, hw = p.width / 2, hd = p.depth / 2, on = (x, z) => +(custom ? !insideShape(design.shape.pts, x, z) : x < 0 || x > W || z < 0 || (walk && z > D));
    const skin = postSkin(on(x - hw - 1, z), on(x + hw + 1, z), on(x, z - hd - 1), on(x, z + hd + 1));
    B({ unit: out.posts.get(of).unit, key: "column", c: o.position.toArray(), h: [hw, p.height / 2, hd], r: 0, skin, color: paint, spot: 1.5, tops: Math.abs(a - b) > 0.01 ? [a + o.position.y, b + o.position.y] : null });
  });

  // ---- from inside: the ceiling, its light, and the bedroom a reach-in opens to
  let lamps = [[W * 0.3, D * 0.3, W * 0.7, D * 0.7]];
  if (inside) {
    const cap = real.unit("ceiling"), white = linear("#f7f5f0"), s = custom ? null : design.slope;
    let [x0, x1, z0, z1] = [0, W, 0, D];
    if (s?.wall === "back") z0 = Math.min(D, s.run); if (s?.wall === "left") x0 = Math.min(W, s.run); if (s?.wall === "right") x1 = Math.max(0, W - s.run);
    const over = walk ? t : 0; // a walk-in's ceiling lies on its front wall too; a reach-in's ends where the bedroom's begins
    if (custom) cells.forEach((c, i) => B({ unit: cap, key: `cap${i}`, ...between([c[0], c[2]], [ceil, ceil + 2], [c[1], c[3]]), r: 0, skin: SKIN.wall, color: white, spot: 2 }));
    else if ((walk || s) && x1 > x0 && z1 > z0) B({ unit: cap, key: "cap", ...between([x0 - (x0 > 0 ? 0 : t), x1 + (x1 < W ? 0 : t)], [ceil, ceil + 2], [z0 - (z0 > 0 ? 0 : t), z1 + over]), r: 0, skin: SKIN.wall, color: white, spot: 2 });
    if (s) { // its sloped part. Over a reach-in, whose end is seen from the bedroom, it is as thick as the attic space above it
      const run = Math.min(s.run, s.wall === "back" ? D : W), rise = ((ceil - s.knee) * run) / s.run, long = Math.hypot(run, rise), a = Math.atan2(rise, run), half = walk ? 1 : Math.max(1, (rise * Math.cos(a)) / 2), y = s.knee + rise / 2 + Math.cos(a) * half, off = Math.sin(a) * half, deep = [(D + over - t) / 2, (D + over + t) / 2];
      const [c, h, q] = s.wall === "back" ? [[W / 2, y, run / 2 - off], [W / 2 + t, half, long / 2 + (walk ? 2 : 0)], [-Math.sin(a / 2), 0, 0, Math.cos(a / 2)]]
        : s.wall === "left" ? [[run / 2 - off, y, deep[0]], [long / 2 + 2, half, deep[1]], [0, 0, Math.sin(a / 2), Math.cos(a / 2)]] : [[W - run / 2 + off, y, deep[0]], [long / 2 + 2, half, deep[1]], [0, 0, -Math.sin(a / 2), Math.cos(a / 2)]];
      B({ unit: cap, key: "slope", c, h, q, r: 0, skin: SKIN.wall, color: walk ? white : paint, spot: walk ? 2 : 0.8 });
    }
    if (walk) lamps = lampsOf(design, cells, custom ? view._insidePoint(design) : null);
    else {
      const X = [-80, W + 80], Z = D + 140, head = Math.min(ceil, 92, s?.wall === "back" ? ceilingAt(design, W / 2, D) : ceil), wall = (key, x, y, z) => B({ unit: cap, key, ...between(x, y, z), r: 0, skin: SKIN.wall, color: paint, spot: 2 });
      B({ unit: cap, key: "room", ...between([X[0] - t, X[1] + t], [ceil, ceil + 2], [s ? D : -t, Z + t]), r: 0, skin: SKIN.wall, color: white, spot: 2.5 });
      wall("bl", [X[0], 0], [0, ceil], [D, D + t]); wall("br", [W, X[1]], [0, ceil], [D, D + t]); if (ceil > head) wall("bh", [0, W], [head, ceil], [D, D + t]);
      wall("sl", [X[0] - t, X[0]], [0, ceil], [D, Z]); wall("sr", [X[1], X[1] + t], [0, ceil], [D, Z]); wall("far", [X[0] - t, X[1] + t], [0, ceil], [Z, Z + t]);
      lay(X[0], D + t, X[1], Z); lay(0, D, W, D + t);
      const half = Math.min(52, W * 0.4), [wx0, wx1, wy0, wy1] = [W / 2 - half, W / 2 + half, 26, Math.min(ceil - 10, 84)];
      B({ unit: cap, key: "view", ...between([wx0, wx1], [wy0, wy1], [Z - 0.4, Z - 0.2]), r: 0, skin: SKIN.outdoors, casts: false });
      for (const [k, x, y] of [["wl", [wx0 - 3, wx0], [wy0 - 3, wy1 + 3]], ["wr", [wx1, wx1 + 3], [wy0 - 3, wy1 + 3]], ["wt", [wx0, wx1], [wy1, wy1 + 3]], ["wb", [wx0, wx1], [wy0 - 3, wy0]], ["wm", [W / 2 - 1, W / 2 + 1], [wy0, wy1]]]) B({ unit: cap, key: k, ...between(x, y, [Z - 1.1, Z]), r: 0.12, skin: SKIN.trim, color: TRIM });
      real.windows.push({ at: [wx1, wy0, Z - 0.5], u: [wx0 - wx1, 0, 0], h: wy1 - wy0, n: [0, 0, -1], area: (wx1 - wx0) * (wy1 - wy0), k: "far" });
      const trim = (key, x, y, z) => B({ unit: cap, key, ...between(x, y, z), r: 0.12, skin: SKIN.trim, color: TRIM });
      trim("cl", [-3, 0], [0, head + 3], [D + t, D + t + 0.7]); trim("cr", [W, W + 3], [0, head + 3], [D + t, D + t + 0.7]); trim("ch", [-3.2, W + 3.2], [head, head + 3.2], [D + t, D + t + 0.8]);
      trim("b1", [X[0], -3], [0, 4.6], [D + t, D + t + 0.55]); trim("b2", [W + 3, X[1]], [0, 4.6], [D + t, D + t + 0.55]);
      lamps = [[W / 2 - 14, D + 34, W / 2 + 14, D + 62]];
    }
    lamps.forEach(([l0, n0, l1, n1, y = ceil], i) => {
      B({ unit: cap, key: `lamp${i}`, ...between([l0, l1], [y - 2.4, y - 0.2], [n0, n1]), r: 1, skin: SKIN.glow, color: [1, 0.95, 0.87], set: "round", casts: false });
      B({ unit: cap, key: `rim${i}`, ...between([l0 - 0.4, l1 + 0.4], [y - 0.8, y], [n0 - 0.4, n1 + 0.4]), r: 0.3, skin: SKIN.metal, color: DARK, casts: false });
    });
  }

  // ---- cabinets: every box of the 3D view becomes a board
  const tint = wood.grain ? (wood.stock ? [0.45, 0.3907, 0.3157] : linear(wood.color)) : linear(wood.color), M = view.mat;
  const skins = new Map([[M.oakV, wood.grain ? SKIN.woodUp : SKIN.plain], [M.oakH, wood.grain ? SKIN.woodLong : SKIN.plain], [M.black, SKIN.metal], [M.shoeShelf, wood.grain ? SKIN.woodLong : SKIN.plain], [M.counter, SKIN.gloss], [M.chrome, SKIN.metal]]);
  const v = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), rot = new THREE.Matrix4(), turn = new THREE.Quaternion();
  const place = (m) => { // a turned, maybe mirrored, box: a mirror image of a box is a box
    m.extractBasis(X, Y, Z); const s = [X.length(), Y.length(), Z.length()]; X.normalize(); Y.normalize(); Z.crossVectors(X, Y);
    return { s, q: turn.setFromRotationMatrix(rot.makeBasis(X, Y, Z)).toArray() };
  };
  const take = (o, m, unit, name, swing) => {
    const g = o.geometry, p = g.parameters, skin = skins.get(o.material);
    if (o.userData.proxy) return;
    const crown = g.userData.crown;
    if (crown) { // a board on the cabinets' tops; one that turns a corner stops short of the one in front. Sharp ends: over a row of cabinets it is one long board
      const { L, h, back } = crown, a = back === "a" ? T : 0, b = back === "b" ? T : 0, c = v.set((a + L - b) / 2, h / 2 - (back ? 0.02 : 0), -T / 2).applyMatrix4(m), { q } = place(m);
      B({ unit, key: "crown", c: c.toArray(), h: [(L - a - b) / 2, h / 2, T / 2], q, r: 0, skin: skins.get(M.oakH), color: tint, shift: -1 - X.dot(c) / 1000 }); // how far along its wall it is: the grain runs on from board to board
      return;
    }
    if (g.type === "CylinderGeometry") {
      const { q } = place(m); v.setFromMatrixPosition(m);
      B({ unit, key: "rod", c: v.toArray(), h: [0.55, p.height / 2, 0.55], q, r: 0.55, skin: SKIN.metal, color: GUN, set: "round" });
      return;
    }
    if (g.type !== "BoxGeometry") return;
    const { s, q } = place(m), h = [(p.width * s[0]) / 2, (p.height * s[1]) / 2, (p.depth * s[2]) / 2];
    v.setFromMatrixPosition(m);
    const c = v.toArray(), thin = Math.min(...h);
    if (o.material === M.glass) { B({ unit, c, h, q, r: 0, skin: SKIN.gloss, color: [0.3, 0.33, 0.35], swing, set: "glass" }); return; }
    if (!skin) return;
    const metal = o.material === M.black, bar = metal && Math.max(...h) > 2 && h.filter((a) => a < 0.27).length === 2;
    B({ unit, key: `${name}|${o.userData.key ?? ""}`, c, h, q, swing, r: bar ? 0.24 : metal ? 0.04 : o.material === M.counter ? 0.12 : Math.min(0.055, thin), skin, set: bar ? "round" : "flat", casts: !(metal && thin < 0.27),
      color: metal ? DARK : o.material === M.counter ? linear("#efece6") : tint, shift: o.userData.front ? hash(name) : hash(`${name}${c.map((a) => a.toFixed(1))}`) });
  };
  const visit = (o, m, unit, name, swing, frame) => {
    if (o.isMesh) take(o, m, unit, name, swing);
    if (things && o.userData.fill) things.fill(real, o.userData.fill, m, unit, name);
    for (const c of o.children) {
      c.updateMatrix();
      const s = c.userData.swing, next = new THREE.Matrix4();
      if (s) { // a door is taken closed; the picture swings it
        next.makeTranslation(c.position.x, c.position.y, c.position.z).premultiply(m);
        v.setFromMatrixPosition(next);
        visit(c, next, unit, name, [v.x, v.z, s], frame);
      } else visit(c, next.multiplyMatrices(m, c.matrix), unit, name, swing, frame);
    }
  };
  for (const o of view.root.children) {
    const pick = o.userData.pick;
    if (!pick || !o.isGroup) continue;
    // where it will stand once it has got there (it may still be on its way), and who it is (lifelike.js)
    const name = o.userData.uid, home = o.userData.home, unit = real.unit(name);
    out.units.set(name, unit);
    o.position.set(home.x, 0, home.z); o.rotation.y = home.r; o.updateMatrix();
    visit(o, o.matrix.clone(), unit, name, null, null);
  }
  out.soft = real.unit("furniture");
  if (things) for (const o of view.root.children) if (o.userData.furnish) things.furnish(real, o.userData.furnish, out.soft);

  // ---- light
  const H = Math.max(ceil, 92);
  const base = { middle: [W / 2, H * 0.46, D / 2], reach: Math.hypot(W + 2 * t, D + 2 * t, H) / 2, box: [W / 2, H / 2, D / 2], eye: [W / 2, 52, walk ? D * 0.6 : D + 8] };
  let light = { ...base, sunWay: sunFor(face, face.turn), sun: [1.5, 1.43, 1.32], sky: [0.76, 0.77, 0.79], fill: [0.034, 0.032, 0.03] };
  if (inside) {
    const big = walk ? base : { ...base, middle: [W / 2, H / 2, (D + 140) / 2], reach: Math.hypot(W + 170, D + 150, H) / 2, eye: [W / 2, 56, D + 40] };
    const w = real.windows.find((o) => o.k !== "far"); let sunWay = [0, -1, 0];
    if (w) { const a = 0.5, e = 0.62; sunWay = [w.n[0] * Math.cos(a) - w.n[2] * Math.sin(a), 0, w.n[2] * Math.cos(a) + w.n[0] * Math.sin(a)].map((c) => c * Math.cos(e)); sunWay[1] = -Math.sin(e); }
    const area = cells.reduce((a, [x0, z0, x1, z1]) => a + (x1 - x0) * (z1 - z0), 0), round = walls.reduce((a, w) => a + w.len, 0);
    const size = walk ? Math.max(0.75, (2 * area + round * ceil) / 70000) : 0.75; // a lamp lights the walls and the ceiling too, not the floor alone
    light = { ...big, inside: true, sunWay, sun: w ? [4.2, 3.9, 3.5] : [0, 0, 0], sky: walk ? [9.5, 9.9, 10.4] : [11, 11.4, 11.9], fill: [0.05, 0.048, 0.045], balance: walk && w ? [0.97, 1, 1.07] : [1, 1, 1.01],
      windows: real.windows.map((o) => ({ ...o, sun: o === w })), lampAt: lamps, lampY: ceil - 3, lamp: [1, 0.965, 0.91].map((c) => c * (walk ? 105000 : 60000) * size) };
  }
  if (inside) out.gain = !walk ? 1.7 : real.windows.length ? 1 : 1.2; // a reach-in lies deep in its wall, a walk-in without a window has its lamp only: their pictures are taken brighter
  for (const w of Object.values(out.walls)) if (!w.solid) real.lit.image.data[(UNITS + w.unit) * 4 + 3] = CURB;
  for (const d of out.doors) if (!inside) real.lit.image.data[(UNITS + d.unit) * 4] = 0;
  for (const p of out.posts.values()) if (!inside && p.beam && !p.wall) real.lit.image.data[(UNITS + p.unit) * 4] = 0; // not drawn
  real.end({ cells: cells.map(([x0, z0, x1, z1]) => [x0 - t, z0 - t, x1 + t, z1 + t]), open: !inside, light });
  return out;
}
