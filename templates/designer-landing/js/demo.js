// The designs the landing page plays through. Everything here is made with the designer's own
// functions (same catalog, same fit checks, same prices), so the page never shows a closet the
// designer couldn't produce. Pure data and math, no DOM.
import { defaultDesign, addFillers, wallGeometry, problems, collisions, lineItems, totalPrice, storageSummary, describeDesign, moduleInfo } from "./design.js";
import { styleById } from "./catalog.js";
import { buildFromAnswers, defaultAnswers, SIZES } from "./guide.js";

export const MIN_WALL = 60, MAX_WALL = 168; // the wall widths the page can refit, inches
// The widths "How wide is your wall?" takes: any reach-in the designer's guided start takes.
export const [MIN_YOURS, MAX_YOURS] = SIZES.width;

// What goes on a wall, in order, and the width each style looks best at.
const RECIPE = [
  { style: "3gdr", ideal: 24 },
  { style: "2hr", ideal: 33 },
  { style: "5s", ideal: 24 },
  { style: "shoe", ideal: 24 },
  { style: "2hr", ideal: 30 },
  { style: "open", ideal: 27 },
];
const widthsOf = (id) => styleById[id].widths.filter(() => styleById[id].depths.includes("S"));

// The best widths for the first n recipe entries on a wall `width` wide: as full as possible,
// and among equally full answers the one closest to each style's ideal width.
function bestWidths(n, width) {
  const lists = RECIPE.slice(0, n).map((r) => widthsOf(r.style));
  let best = null;
  const pick = new Array(n);
  const walk = (i, sum, off) => {
    if (sum > width) return;
    if (i === n) {
      const score = sum * 100 - off;
      if (!best || score > best.score) best = { score, sum, widths: pick.slice() };
      return;
    }
    for (const w of lists[i]) { pick[i] = w; walk(i + 1, sum + w, off + Math.abs(w - RECIPE[i].ideal)); }
  };
  walk(0, 0, 0);
  return best;
}

const cache = new Map();
// A reach-in closet that fills a wall of this width: cabinets from the recipe, then filler
// strips for whatever is left. `crown` is a crown moulding id or null.
export function fitWall(width, { crown = null } = {}) {
  const W = Math.max(MIN_WALL, Math.min(MAX_WALL, Math.round(+width * 4) / 4 || MIN_WALL));
  const key = `${W}|${crown || ""}`;
  if (cache.has(key)) return JSON.parse(cache.get(key));
  let found = null;
  const start = Math.max(2, Math.min(RECIPE.length, Math.round(W / 28)));
  for (let n = start; n <= RECIPE.length && !found; n++) {
    const b = bestWidths(n, W);
    if (b && W - b.sum <= 12) found = b;
  }
  if (!found) for (let n = start - 1; n >= 2 && !found; n--) { const b = bestWidths(n, W); if (b && W - b.sum <= 12) found = b; }
  if (!found) found = bestWidths(start, W);
  const d = defaultDesign();
  d.walls.back = { width: W, modules: found.widths.map((w, i) => ({ style: RECIPE[i].style, w, depth: "S", hinge: i === 0 ? "R" : "L" })) };
  d.crown = crown;
  addFillers(d, "back");
  cache.set(key, JSON.stringify(d));
  return d;
}

// The closet the designer opens for a wall the visitor typed, or null for a width it can't take.
// A tape reading such as 95 7/8" goes down to the quarter inch (95 3/4"), never up: the closet must
// fit the wall. Between MIN_WALL and MAX_WALL it is the wall the page has been showing; outside
// them, the closet the designer's guided start builds for that width with its starting answers.
export function yourWall(width) {
  const W = Math.floor(+width * 4 + 1e-9) / 4;
  if (!(W >= MIN_YOURS && W <= MAX_YOURS)) return null;
  return W >= MIN_WALL && W <= MAX_WALL ? fitWall(W) : buildFromAnswers({ ...defaultAnswers(), width: W });
}

// What the page shows beside a design: price, cabinets, storage and anything wrong with it.
export function ledger(design) {
  const items = lineItems(design);
  const cabinets = items.filter((it) => !it.crown && !(it.module && styleById[it.module.style].filler));
  const fillers = items.filter((it) => it.module && styleById[it.module.style].filler);
  return {
    total: totalPrice(design),
    items,
    cabinets: cabinets.length,
    fillers: fillers.map((it) => it.module.w),
    free: +wallGeometry(design).back.free.toFixed(2),
    storage: storageSummary(design),
    problems: problems(design),
    words: describeDesign(design).short,
  };
}

// The build the page plays cabinet by cabinet on an 8 ft wall, including the one that doesn't fit.
// Each step is { design, title, note, tone } where tone is "", "bad" or "good".
export function buildSteps() {
  const m = (style, w, hinge = "L") => ({ style, w, depth: "S", hinge });
  const wall = (mods) => { const d = defaultDesign(); d.walls.back = { width: 96, modules: mods }; return d; };
  const name = (mod) => `${moduleInfo(mod).name}, ${mod.w}"`;
  const a = m("3gdr", 24, "R"), b = m("2hr", 30), c = m("5s", 24), wide = m("shoe", 24), fits = m("shoe", 18);
  const over = wall([a, b, c, wide]);
  const steps = [
    { design: wall([]), title: "Back wall, 96\" wide", note: "An empty 8 ft wall.", tone: "" },
    { design: wall([a]), title: name(a), note: "Drawers below, glass doors above.", tone: "" },
    { design: wall([a, b]), title: name(b), note: "Two rods, one over the other.", tone: "" },
    { design: wall([a, b, c]), title: name(c), note: "18\" of wall left.", tone: "" },
    { design: over, title: name(wide), note: `Not placed: ${collisions(over)[0]}`, tone: "bad" },
    { design: wall([a, b, c, fits]), title: name(fits), note: "The 18\" one fits. The wall is full.", tone: "good" },
  ];
  return steps;
}
