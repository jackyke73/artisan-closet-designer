// Standing inside the closet: where the eye is for every way one can face. You always have your back to what is behind
// you, as far from what you look at as the room lets you stand. In a small closet that is the only way to see a cabinet
// whole, and turning round never ends with your nose on a wall. All sizes are inches; a way to face is an angle that is
// 0 looking at the back wall and grows turning left.
import { doorLeaves } from "./catalog.js";
import { activeWalls, bestMiddle, boxInShape, ceilingAt, cornerOn, footprints, insideShape, isCustom, isWalk, moduleInfo, obstaclePart, roomDepth, shapeBox, shapeWalls, standingSpot, wallFrame } from "./design.js";

const WAYS = 72;          // ways to face that are worked out; in between it is read off
const WALL = 9, CAB = 6;  // how near a wall, or a cabinet's front, the back of your head may come
const NOSE = 22;          // how near you can step to what you look at
const OUT = 144;          // how far you can back out of the room, to take in all of it
const EYE = 63, HEAD = 5; // standing eye height, and the room it needs above it
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// The wall that is faced first, a spot in the middle of the floor before it, and how deep its cabinets are.
function before(design, W, D) {
  if (isCustom(design)) {
    const s = standingSpot(design), b = shapeBox(design);
    if (!s) {
      const mid = [b.x0 + b.W / 2, b.z0 + b.D / 2], f = shapeWalls(design).reduce((a, w) => (w.len > a.len ? w : a));
      return { way: 0, spot: insideShape(design.shape.pts, ...mid) ? mid : [f.A[0] + (f.u[0] * f.len) / 2 + f.n[0] * 30, f.A[1] + (f.u[1] * f.len) / 2 + f.n[1] * 30] };
    }
    const step = Math.max(0, (s.far - 24) / 2); // half way from there to the cabinets
    return { way: s.way, spot: [s.x - Math.sin(s.way) * step, s.z - Math.cos(s.way) * step] };
  }
  const on = activeWalls(design), corner = (k) => !!cornerOn(design, k), full = (k) => (on.includes(k) && design.walls[k].modules.length > 0) || (k !== "back" && corner(k));
  const deep = Object.fromEntries(["back", "left", "right"].map((k) => [k, 0]));
  for (const b of footprints(design)) {
    if (b.wall === "back" || b.wall[0] === "c") deep.back = Math.max(deep.back, b.wall === "back" ? b.z[1] : Math.min(b.z[1], 24));
    if (b.wall === "left") deep.left = Math.max(deep.left, b.x[1]);
    if (b.wall === "right") deep.right = Math.max(deep.right, W - b.x[0]);
  }
  const runs = (k, i) => footprints(design).filter((b) => (b.on || b.wall) === k).map((b) => b[i]); // what stands on wall k, from where to where along it
  const left = full("left"), right = full("right"), k = full("back") || corner("left") || corner("right") || left === right ? "back" : left ? "left" : "right";
  if (k === "back") {
    const x0 = deep.left, x1 = W - deep.right, on = runs("back", "x"), mid = (x0 + x1) / 2;
    // before the middle of the floor; or, where that is a bare piece of a wide wall and nothing stands at the sides, before its cabinets
    const bare = !left && !right && on.length && x1 - x0 > 96 && on.every(([a, b]) => b < mid - 18 || a > mid + 18);
    return { way: 0, spot: [bare ? clamp(bestMiddle(on), x0 + 30, x1 - 30) : mid, (deep.back + D) / 2] };
  }
  const mid = bestMiddle(runs(k, "z")), z = D < 48 ? D / 2 : clamp(mid, 24, D - 24);
  return k === "left" ? { way: Math.PI / 2, spot: [(deep.left + W) / 2, z] } : { way: -Math.PI / 2, spot: [(W - deep.right) / 2, z] };
}

// What stands on the floor, with the doors that stand open before it: a door right beside your head would be all you see.
function standingOn(design, doorsOpen) {
  return footprints(design).map((b) => {
    const m = b.index == null ? null : design.walls[b.wall].modules[b.index], look = doorsOpen && m && moduleInfo(m).look;
    if (!look?.doors) return b;
    const [nx, nz] = wallFrame(design, b.wall).n, out = m.w / doorLeaves(m.w, look.drawers), to = ([lo, hi], n) => [n < -0.5 ? lo - out : lo, n > 0.5 ? hi + out : hi];
    return { ...b, x: to(b.x, nx), z: to(b.z, nz) };
  });
}

// { way: faced first, far: how far off the wall you face then is, at(way, back): where you stand to face that way, `back` inches
// further back (or nearer, below zero), reach(way): the least and the most that `back` can be, high: how high the eyes are }.
export function insideView(design, doorsOpen = false) {
  const custom = isCustom(design), D = roomDepth(design), W = custom ? shapeBox(design).W : design.walls.back.width, tall = Math.min(EYE, (design.ceiling || 96) - 12);
  if (!isWalk(design) && !custom) { // a reach-in is looked at from the room in front of it
    const eye = 114, at = (way, back = 0) => [clamp(W / 2 + Math.sin(way) * back, -60, W + 60), clamp(eye + Math.cos(way) * back, D + 12, D + 126)];
    return { way: 0, far: eye, high: tall, at, reach: () => [D + 12 - eye, D + 126 - eye] };
  }
  const pts = custom ? design.shape.pts : [[0, 0], [W, 0], [W, D], [0, D]];
  const solid = [...standingOn(design, doorsOpen), ...(design.obstacles || []).map((b) => obstaclePart(design, b)).filter((p) => p && p.y0 < EYE)];
  const { way, spot } = before(design, W, D);
  const over = (x, z) => (custom ? design.ceiling || 96 : ceilingAt(design, x, z));
  const clear = (x, z) => boxInShape(pts, { x: [x - WALL, x + WALL], z: [z - WALL, z + WALL] }) && !solid.some((b) => x > b.x[0] - CAB && x < b.x[1] + CAB && z > b.z[0] - CAB && z < b.z[1] + CAB);
  // Under a sloped ceiling you stand where there is room for your head: toward its high side, where the middle of the floor is
  // too low, and stooping where there is no such place.
  if (!custom && design.slope) {
    const [dx, dz] = { back: [0, 2], left: [2, 0], right: [-2, 0] }[design.slope.wall];
    while (over(...spot) < tall + HEAD + 1 && clear(spot[0] + dx, spot[1] + dz)) { spot[0] += dx; spot[1] += dz; }
  }
  const high = Math.max(Math.min(24, over(...spot) - 3), Math.min(tall, over(...spot) - HEAD - 1)), stands = (x, z) => over(x, z) >= Math.min(high + HEAD, over(...spot)), free = (x, z) => stands(x, z) && clear(x, z);
  // how far one can go from the middle, each way round
  const raw = Array.from({ length: WAYS }, (_, i) => {
    const a = (i / WAYS) * 2 * Math.PI;
    let r = 0;
    while (r < 132 && free(spot[0] + Math.sin(a) * (r + 2), spot[1] + Math.cos(a) * (r + 2))) r += 2;
    return r;
  });
  const near = (list, i, n, f) => { let v = list[i]; for (let j = -n; j <= n; j++) v = f(v, list[(i + j + WAYS) % WAYS]); return v; };
  const least = raw.map((_, i) => near(raw, i, 3, Math.min)), soft = least.map((_, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += least[(i + j + WAYS) % WAYS]; return s / 7; }); // no jumps past a corner
  const read = (list, a) => { const i = (((a / (2 * Math.PI)) % 1) + 1) % 1 * WAYS, k = Math.floor(i), f = i - k; return list[k % WAYS] * (1 - f) + list[(k + 1) % WAYS] * f; };
  const back = (a) => read(soft, a), at = (a, b = 0) => { const r = back(a) + b; return [spot[0] + Math.sin(a) * r, spot[1] + Math.cos(a) * r]; };
  const under = !custom && !!design.slope, inRoom = (x, z) => x > 0 && x < W && z > 0 && z < D;
  const reach = (a) => {
    let least = Math.min(0, -back(a) - Math.max(0, read(soft, a + Math.PI) + CAB - NOSE)), most = OUT;
    if (under) { // you don't back out through the low side of the roof, nor step under it
      for (let b = 4; b <= OUT; b += 4) { const p = at(a, b); if (inRoom(...p) && !stands(...p)) { most = b - 4; break; } }
      for (let b = -4; b >= least; b -= 4) { const p = at(a, b); if (inRoom(...p) && !stands(...p)) { least = b + 4; break; } }
    }
    return [least, most];
  };
  let far = back(way); // to the wall itself
  for (let r = 0; insideShape(pts, spot[0] - Math.sin(way) * r, spot[1] - Math.cos(way) * r) && r < 400; r += 2) far += 2;
  return { way, far, high, at, reach };
}
