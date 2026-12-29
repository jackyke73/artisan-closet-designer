// Guided start: turns a few plain answers (closet shape, size, what is kept in it, doors) into a
// finished closet that the customer can then change. Plain data in, a design out, so it is tested
// on its own (test/guide.test.js).
import { HEIGHT, CROWNS, DEPTHS, allowedWidths, styleById } from "./catalog.js";
import { defaultDesign, applyPreset, activeWalls, addFillers, fillerPlan, clashSet, isWalk, PRESETS, fixPlaces, fitOpenings } from "./design.js";
import { WALKWAY } from "./kitchen.js";

// What people keep, in the order the cabinets go along a wall.
export const KEEP = [
  { id: "long", name: "Long hanging", said: "long hanging", hint: "Dresses, coats, long pants" },
  { id: "double", name: "Shirts and jackets", said: "shirts and jackets", hint: "Two rods, one above the other" },
  { id: "drawers", name: "Drawers", said: "drawers", hint: "Underwear, socks, accessories" },
  { id: "folded", name: "Folded and bags", said: "folded clothes and bags", hint: "Sweaters, jeans, handbags" },
  { id: "shoes", name: "Shoes", said: "shoes", hint: "Slanted shoe shelves" },
];
export const AMOUNTS = ["None", "A little", "Some", "A lot"];
export const DOORS = { open: "Open, no doors", solid: "Solid doors", glass: "Glass doors" };

export const defaultAnswers = () => ({
  layout: "reach",
  width: 96,       // the back wall, or the whole closet for a reach-in
  depth: 72,       // a walk-in's side walls
  ceiling: 96,
  keep: { long: 1, double: 2, drawers: 1, folded: 2, shoes: 1 },
  doors: "open",
  deep: false,     // 23.75" cabinets instead of 15"
  crown: null,
});

// The catalog style for each thing kept, with the doors asked for where the catalog has them.
// Doors over hanging clothes only come 23.75" deep; long hanging and shoes have no doors.
function styleFor(need, doors, depth) {
  if (need === "long") return "1lhr";
  if (need === "shoes") return "shoe";
  if (need === "folded") return { open: "5s", solid: "door", glass: "glass" }[doors];
  if (need === "drawers") return doors === "glass" ? "3gdr" : "3dr";
  if (doors === "open" || depth !== "D") return "2hr";
  return doors === "glass" ? "glasshr" : "door2hr";
}
const depthFor = (style, depth) => (style === "shoe" ? "S" : depth); // shoe racks are 15" deep only

// Which walls of a closet get cabinets, and how deep: { left, back, right } as far as the shape has them, each "S", "D" or
// null for a wall left empty. Nothing is built that can't be walked up to. Deep cabinets become 15" ones on the walls
// where they would leave less than 30" before them (WALKWAY), and where not even 24" would be left between two facing
// runs, the right wall stays empty. So does a back wall with no room for a cabinet between the ones at its sides.
// `slim`: walls that get 15" cabinets in any case.
const SQUEEZE = 24, inches = (z) => (z ? DEPTHS[z].inches : 0);
function wallsFor(on, width, depth, deep, slim) {
  const sides = ["left", "right"].filter((k) => on.includes(k)), out = {}, between = () => width - inches(out.left) - inches(out.right);
  const how = (k, clear) => (deep && !slim.has(k) && clear >= WALKWAY ? "D" : "S"); // `clear`: what deep ones would leave before them
  for (const k of sides) out[k] = how(k, width - DEPTHS.D.inches * sides.length);
  if (sides.length > 1 && between() < SQUEEZE) out.right = null;
  if (on.includes("back")) out.back = sides.length && between() < Math.min(...allowedWidths("5s", "S")) ? null : how("back", depth - DEPTHS.D.inches);
  return out;
}

export const MIN_CEILING = HEIGHT; // the cabinets are 90" tall
export const crownFits = (ceiling, crown) => !crown || (CROWNS[crown] && ceiling >= HEIGHT + CROWNS[crown].h);

// How much of this wall has to stay free for the kinds that have no cabinet yet, each in its narrowest size: what
// the walls still to come (`later`, the length of each) can't take.
function keepFree(kinds, later) {
  const room = [...later];
  let inches = 0;
  for (const least of kinds.map((n) => Math.min(...n.widths)).sort((a, b) => b - a)) {
    const i = room.findIndex((r) => r >= least - 1e-6);
    if (i < 0) inches += least; else room[i] -= least;
  }
  return inches;
}

// Fill one wall: each kind of storage gets about its share of the whole closet (`left` carries
// what is still owed across walls), biggest shortfall first, in the widths the catalog makes.
// A kind with no cabinet anywhere yet (`got` lists the ones that have) goes before the others, and the
// first cabinet of a kind is never so wide that another kind is left without one: what was asked for is all there
// where the walls have room for it.
// `spare` (shelves) takes a space too narrow for anything asked for.
function fillWall(space, needs, left, spare, got, later) {
  const pieces = [];
  let rem = space;
  const fits = (n) => n.widths.filter((w) => w <= rem + 1e-6);
  for (;;) {
    const owed = needs.filter((n) => left[n.id] > 0 && fits(n).length).sort((a, b) => got.has(a.id) - got.has(b.id) || left[b.id] - left[a.id]);
    const n = owed[0] || needs.filter((x) => fits(x).length).sort((a, b) => b.weight - a.weight)[0] || (fits(spare).length ? spare : null);
    if (!n) break;
    const most = rem - keepFree(needs.filter((x) => x !== n && !got.has(x.id)), later);
    const narrow = fits(n).filter((w) => w <= most + 1e-6), ws = narrow.length ? narrow : fits(n).slice(0, 1);
    const want = Math.max(left[n.id] ?? 0, Math.min(...ws));
    const w = ws.filter((x) => x <= want + 1e-6).pop() ?? ws[0];
    pieces.push({ need: n, w });
    if (n.id in left) left[n.id] -= w;
    got.add(n.id);
    rem -= w;
  }
  const grow = () => { // make cabinets one size wider, where the catalog has that size
    for (let grew = true; grew;) {
      grew = false;
      for (const p of pieces) {
        const next = p.need.widths.find((w) => w > p.w && w - p.w <= rem + 1e-6);
        if (next) { rem -= next - p.w; p.w = next; grew = true; }
      }
    }
  };
  grow();
  // Still a gap a filler can't close: make one cabinet narrower so one more fits.
  if (rem > 6) {
    const kinds = [...needs, spare];
    swap: for (const p of pieces) {
      for (const w2 of [...p.need.widths].reverse().filter((w) => w < p.w)) {
        const room = rem + p.w - w2;
        const n = kinds.find((k) => k.widths.some((w) => w <= room + 1e-6));
        if (!n) continue;
        const w = n.widths.filter((x) => x <= room + 1e-6).pop();
        rem = room - w; p.w = w2;
        pieces.push({ need: n, w });
        break swap;
      }
    }
    grow();
  }
  const order = KEEP.map((k) => k.id);
  return pieces.sort((a, b) => order.indexOf(a.need.id) - order.indexOf(b.need.id));
}

// The sizes the questions accept. The builder holds its answers to them too, whoever calls it:
// a size that is no number becomes the starting answer, one out of range the nearest limit.
export const SIZES = { width: [24, 400], depth: [36, 400], ceiling: [MIN_CEILING, 144] };
function sized(v, [lo, hi], def) {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
}

export function buildFromAnswers(answers) {
  const a = { ...answers }, start = defaultAnswers();
  for (const [key, lim] of Object.entries(SIZES)) a[key] = sized(a[key], lim, start[key]);
  const d = defaultDesign();
  for (const k of Object.keys(d.walls)) d.walls[k].modules = [];
  // sizes first: a walk-in's entry door is centred on the back wall's width when the preset is applied
  d.walls.back.width = a.width;
  d.walls.left.width = d.walls.right.width = a.depth;
  applyPreset(d, Object.hasOwn(PRESETS, a.layout) ? a.layout : "reach");
  fitOpenings(d); // a walk-in narrower than its entry door: the door is cut to its wall now, as a reload would
  if (!isWalk(d)) d.walls.left.width = d.walls.right.width = 72;
  d.ceiling = a.ceiling;
  d.crown = crownFits(a.ceiling, a.crown) ? a.crown : null;
  const keep = KEEP.map((k) => ({ id: k.id, weight: Math.max(0, Math.min(3, +a.keep?.[k.id] || 0)) })).filter((k) => k.weight > 0);
  if (!keep.length) keep.push({ id: "folded", weight: 1 });
  const doors = Object.hasOwn(DOORS, a.doors) ? a.doors : "open";
  const kinds = (depth) => { // what is kept, in cabinets of this depth; `spare`: shelves for a space too narrow for any of it
    const kind = (id, weight) => {
      const style = styleFor(id, doors, depth);
      return { id, weight, style, depth: depthFor(style, depth), widths: allowedWidths(style, depthFor(style, depth)) };
    };
    return { needs: keep.map((k) => kind(k.id, k.weight)), spare: kind("folded", 0) };
  };
  // Where the entry door swings before all of a wall, nothing is left on it. It is tried again with 15" cabinets if they were
  // deep; a wall that stays empty takes no room from the others either, so then those are laid out again without it.
  const slim = new Set();
  for (let on = activeWalls(d); ;) {
    const deep = layOut(d, a, on, slim, keep, kinds), bare = on.filter((k) => !d.walls[k].modules.length), again = bare.filter((k) => deep[k] === "D");
    if (!bare.length || (bare.length === on.length && !again.length)) return d;
    if (again.length) for (const k of again) slim.add(k); else on = on.filter((k) => !bare.includes(k));
  }
}
// Fill these walls of `d`, a closet without cabinets otherwise. Returns how deep the cabinets on each are (wallsFor).
function layOut(d, a, on, slim, keep, kinds) {
  for (const k of activeWalls(d)) d.walls[k].modules = [];
  const deep = wallsFor(on, a.width, isWalk(d) ? a.depth : Infinity, a.deep, slim), spares = {};
  // A run stops short of the ones beside it: the sides begin in front of the back wall's cabinets, and the back wall's
  // stand between the sides, not behind them, where nobody could reach them. (A corner unit is what would use the corner.)
  const run = { back: [inches(deep.left), a.width - inches(deep.right)], left: [inches(deep.back), a.depth], right: [inches(deep.back), a.depth] };
  const walls = on.filter((k) => deep[k]), length = (k) => run[k][1] - run[k][0];
  const total = walls.reduce((s, k) => s + length(k), 0);
  const weight = keep.reduce((s, n) => s + n.weight, 0);
  const left = Object.fromEntries(keep.map((n) => [n.id, (total * n.weight) / weight]));
  const got = new Set();
  const longest = [...walls].sort((x, y) => length(y) - length(x));
  for (const [n, k] of longest.entries()) {
    const { needs, spare } = kinds(deep[k]);
    spares[k] = spare;
    const pieces = fillWall(length(k), needs, left, spare, got, longest.slice(n + 1).map(length));
    const mods = d.walls[k].modules = pieces.map((p, i) => ({ style: p.need.style, w: p.w, depth: p.need.depth, hinge: i < pieces.length / 2 ? "L" : "R" }));
    if (k !== "back" || !mods.length || !(deep.left || deep.right)) continue;
    // against the run at its side; between two of them what is left over is closed with fillers, as at the end of a wall
    const over = length(k) - pieces.reduce((s, p) => s + p.w, 0);
    if (deep.left && deep.right) for (const w of fillerPlan(over) || []) mods.push({ style: "filler", w, depth: deep[k], hinge: "L" });
    mods[0].pos = run.back[0] + (deep.left ? 0 : over);
  }
  // A cabinet in the way of something (the entry door's swing, another run) is made narrower, or
  // becomes the spare shelf unit, until it stands clear; it comes out only when no size does. Last
  // one first, the back wall before the sides (their runs start in front of its cabinets). Every
  // cabinet keeps its place meanwhile, so the next one never slides into the same spot.
  const clear = () => {
    fixPlaces(d);
    for (let guard = 0; guard < 400; guard++) {
      const hit = [...clashSet(d)].filter((key) => !key.startsWith("corner:")).map((key) => key.split(":"))
        .sort((x, y) => (y[0] === "back") - (x[0] === "back") || y[1] - x[1])[0];
      if (!hit) return;
      const k = hit[0], i = +hit[1], m = d.walls[k].modules[i], spare = spares[k];
      const was = { ...m, pos: m.pos || 0 };
      const sizes = styleById[was.style].filler ? [] : [
        ...allowedWidths(was.style, was.depth).filter((w) => w < was.w).reverse().map((w) => ({ w })),
        ...spare.widths.filter((w) => w <= was.w).reverse().map((w) => ({ style: spare.style, depth: spare.depth, w })),
      ];
      // each size against the neighbour before it, then against the one after it
      const fits = sizes.flatMap((size) => [{ ...size, pos: was.pos }, { ...size, pos: was.pos + was.w - size.w }])
        .some((size) => { Object.assign(m, was, size); return !clashSet(d).has(`${k}:${i}`); });
      if (!fits) d.walls[k].modules.splice(i, 1);
    }
  };
  clear();
  for (const k of walls) addFillers(d, k);
  clear(); // a filler can land in a door swing too
  return deep;
}

// What was asked for but is not in the closet that was built, because there was no room for it. The last question says so.
export function leftOut(answers, design) {
  const doors = Object.hasOwn(DOORS, answers.doors) ? answers.doors : "open";
  const has = new Set(activeWalls(design).flatMap((k) => design.walls[k].modules.map((m) => m.style)));
  return KEEP.filter((k) => answers.keep?.[k.id] > 0 && !["S", "D"].some((depth) => has.has(styleFor(k.id, doors, depth))));
}
// The walls whose cabinets are 15" deep though deep ones were asked for: those would leave too little room to walk.
export function notDeep(answers, design) {
  return !answers.deep ? [] : activeWalls(design).filter((k) => design.walls[k].modules.some((m) => m.depth === "S" && !styleById[m.style].filler && styleById[m.style].depths.includes("D")));
}
