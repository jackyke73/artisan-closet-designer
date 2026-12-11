// Guided start: turns a few plain answers (closet shape, size, what is kept in it, doors) into a
// finished closet that the customer can then change. Plain data in, a design out, so it is tested
// on its own (test/guide.test.js).
import { HEIGHT, CROWNS, allowedWidths } from "./catalog.js";
import { defaultDesign, applyPreset, activeWalls, wallGeometry, addFillers, clashSet, isWalk, PRESETS } from "./design.js";

// What people keep, in the order the cabinets go along a wall.
export const KEEP = [
  { id: "long", name: "Long hanging", hint: "Dresses, coats, long pants" },
  { id: "double", name: "Shirts and jackets", hint: "Two rods, one above the other" },
  { id: "drawers", name: "Drawers", hint: "Underwear, socks, accessories" },
  { id: "folded", name: "Folded and bags", hint: "Sweaters, jeans, handbags" },
  { id: "shoes", name: "Shoes", hint: "Slanted shoe shelves" },
];
export const AMOUNTS = ["None", "A little", "Some", "A lot"];
export const DOORS = { open: "Open, no doors", solid: "Solid oak doors", glass: "Glass doors" };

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

// Fill one wall: each kind of storage gets about its share of the whole closet (`left` carries
// what is still owed across walls), biggest shortfall first, in the widths the catalog makes.
// `spare` (shelves) takes a space too narrow for anything asked for.
function fillWall(space, needs, left, spare) {
  const pieces = [];
  let rem = space;
  const fits = (n) => n.widths.filter((w) => w <= rem + 1e-6);
  for (;;) {
    const owed = needs.filter((n) => left[n.id] > 0 && fits(n).length).sort((a, b) => left[b.id] - left[a.id]);
    const n = owed[0] || needs.filter((x) => fits(x).length).sort((a, b) => b.weight - a.weight)[0] || (fits(spare).length ? spare : null);
    if (!n) break;
    const ws = fits(n);
    const want = Math.max(left[n.id] ?? 0, Math.min(...ws));
    const w = ws.filter((x) => x <= want + 1e-6).pop() ?? ws[0];
    pieces.push({ need: n, w });
    if (n.id in left) left[n.id] -= w;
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

export function buildFromAnswers(a) {
  const d = defaultDesign();
  for (const k of Object.keys(d.walls)) d.walls[k].modules = [];
  // sizes first: a walk-in's entry door is centred on the back wall's width when the preset is applied
  d.walls.back.width = a.width;
  d.walls.left.width = d.walls.right.width = a.depth;
  applyPreset(d, PRESETS[a.layout] ? a.layout : "reach");
  if (!isWalk(d)) d.walls.left.width = d.walls.right.width = 72;
  d.ceiling = a.ceiling;
  d.crown = crownFits(a.ceiling, a.crown) ? a.crown : null;
  const depth = a.deep ? "D" : "S";
  const keep = KEEP.map((k) => ({ id: k.id, weight: Math.max(0, Math.min(3, +a.keep?.[k.id] || 0)) })).filter((k) => k.weight > 0);
  if (!keep.length) keep.push({ id: "folded", weight: 1 });
  const doors = a.doors in DOORS ? a.doors : "open";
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
  for (const k of [...walls].sort((x, y) => (geo[y].end - geo[y].start) - (geo[x].end - geo[x].start))) {
    const pieces = fillWall(geo[k].end - geo[k].start, needs, left, spare);
    d.walls[k].modules = pieces.map((p, i) => ({ style: p.need.style, w: p.w, depth: p.need.depth, hinge: i < pieces.length / 2 ? "L" : "R" }));
  }
  // A cabinet in the way of something (the entry door's swing, another run) comes out, last one first.
  const clear = () => {
    for (let guard = 0; guard < 80; guard++) {
      const hit = [...clashSet(d)].filter((key) => !key.startsWith("corner:")).map((key) => key.split(":")).sort((x, y) => y[1] - x[1])[0];
      if (!hit) return;
      d.walls[hit[0]].modules.splice(+hit[1], 1);
    }
  };
  clear();
  for (const k of walls) addFillers(d, k);
  clear(); // a filler can land in a door swing too
  return d;
}
