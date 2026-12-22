// Guided start: turns a few plain answers (closet shape, size, what is kept in it, doors) into a
// finished closet that the customer can then change. Plain data in, a design out, so it is tested
// on its own (test/guide.test.js).
import { HEIGHT, CROWNS, allowedWidths, styleById } from "./catalog.js";
import { defaultDesign, applyPreset, activeWalls, wallGeometry, addFillers, clashSet, isWalk, PRESETS, fixPlaces, fitOpenings } from "./design.js";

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
  const depth = a.deep ? "D" : "S";
  const keep = KEEP.map((k) => ({ id: k.id, weight: Math.max(0, Math.min(3, +a.keep?.[k.id] || 0)) })).filter((k) => k.weight > 0);
  if (!keep.length) keep.push({ id: "folded", weight: 1 });
  const doors = Object.hasOwn(DOORS, a.doors) ? a.doors : "open";
  const kind = (id, weight) => {
    const style = styleFor(id, doors, depth);
    return { id, weight, style, depth: depthFor(style, depth), widths: allowedWidths(style, depthFor(style, depth)) };
  };
  const needs = keep.map((k) => kind(k.id, k.weight));
  const spare = kind("folded", 0);
  const walls = activeWalls(d);
  // Side walls start after the back wall's cabinets, so put a cabinet's depth there first.
  for (const k of walls) d.walls[k].modules = [{ style: "5s", w: 24, depth, hinge: "L" }];
  const geo = wallGeometry(d);
  for (const k of walls) d.walls[k].modules = [];
  const total = walls.reduce((s, k) => s + geo[k].end - geo[k].start, 0);
  const weight = needs.reduce((s, n) => s + n.weight, 0);
  const left = Object.fromEntries(needs.map((n) => [n.id, (total * n.weight) / weight]));
  const got = new Set();
  const length = (k) => geo[k].end - geo[k].start;
  const longest = [...walls].sort((x, y) => length(y) - length(x));
  for (const [n, k] of longest.entries()) {
    const pieces = fillWall(length(k), needs, left, spare, got, longest.slice(n + 1).map(length));
    d.walls[k].modules = pieces.map((p, i) => ({ style: p.need.style, w: p.w, depth: p.need.depth, hinge: i < pieces.length / 2 ? "L" : "R" }));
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
      const k = hit[0], i = +hit[1], m = d.walls[k].modules[i];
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
  return d;
}

// What was asked for but is not in the closet that was built, because there was no room for it. The last question says so.
export function leftOut(answers, design) {
  const doors = Object.hasOwn(DOORS, answers.doors) ? answers.doors : "open", depth = answers.deep ? "D" : "S";
  const has = new Set(activeWalls(design).flatMap((k) => design.walls[k].modules.map((m) => m.style)));
  return KEEP.filter((k) => answers.keep?.[k.id] > 0 && !has.has(styleFor(k.id, doors, depth)));
}
