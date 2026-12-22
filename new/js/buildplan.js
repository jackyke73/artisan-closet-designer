// The closet the landing page builds: the design itself, and when each part of it stands up. The pictures
// (js/buildshot.js draws them) and the page (js/buildfilm.js plays them) both follow this file, so a name or
// a price on the page always belongs to the cabinet that is rising in the picture.
// Pure data and math, no DOM.
import { defaultDesign, lineItems, totalPrice } from "./design.js";

// A walk-in of 12 by 10 feet: a turned corner, three cabinets on the left, a window with the morning in it,
// and two more cabinets to its right. The page's link opens this very design in the designer.
export function sunRoom() {
  const m = (style, w, more) => ({ style, w, depth: "S", hinge: "L", ...more });
  const d = defaultDesign();
  d.type = "walk";
  d.cab = { left: true, back: true, right: false };
  d.walls = {
    back: { width: 144, modules: [m("3gdr", 36, { pos: 48 }), m("2hr", 24, { pos: 84 })] }, // pos: from the end of the corner cabinet
    left: { width: 120, modules: [m("shoe", 24), m("1lhr", 30), m("5s", 30)] },
    right: { width: 120, modules: [] },
  };
  d.corners = { left: { code: "ER3690", interior: "2hr" }, right: null };
  d.crown = "flat6";
  d.openings = [
    { wall: "back", kind: "window", at: 40, w: 40, h: 56, sill: 28 },
    { wall: "front", kind: "door", at: 103, w: 36, h: 80, sill: 0, swing: "in" },
  ];
  return d;
}
export const ROOM = { W: 144, D: 120, H: 96 };

// The moments, from the plan (0) through the finished room from above (HOUSE) to the view inside (1).
export const PLAN = 0, HOUSE = 0.67, INSIDE = 1;

// The order things stand up in, and when: [name, from, to]. One is in place before the next one starts, so
// the film can rest between any two with nothing left half done.
export const RISE = [
  ["walls", 0.02, 0.14],
  ["left", 0.14, 0.215], ["left0", 0.215, 0.29], ["left1", 0.29, 0.365], ["left2", 0.365, 0.44],
  ["back0", 0.44, 0.515], ["back1", 0.515, 0.59],
  ["crown", 0.59, 0.655],
];
// Where the film can come to rest: the plan, each part in its place, the finished room, the view inside.
export const BEATS = [PLAN, ...RISE.slice(0, -1).map((r) => r[2]), HOUSE, INSIDE];
export const CABINETS = ["left", "left0", "left1", "left2", "back0", "back1"];
// the large, sharp picture for each of those
export const STILLS = ["plan", "walls", ...CABINETS, "house", "inside"];
const clamp = (v) => Math.min(1, Math.max(0, v));
export const ease = (v) => { const t = clamp(v); return t * t * (3 - 2 * t); };
const span = Object.fromEntries(RISE.map(([k, a, b]) => [k, [a, b]]));
// how far a part has come at moment s: 0 still a drawing, 1 in place
export const risen = (part, s) => { const [a, b] = span[part]; return ease((s - a) / (b - a)); };

// The order as the designer prices it: one line for each cabinet in the order they rise, then the crown.
export function orderLines() {
  const d = sunRoom(), items = lineItems(d);
  const line = (k) => (k === "crown" ? items.find((i) => i.crown)
    : d.corners[k] ? items.find((i) => i.wall === "Left wall corner")
    : items.find((i) => i.wall.toLowerCase().startsWith(k.slice(0, -1)) && i.index === +k.at(-1)));
  const lines = [...CABINETS, "crown"].map((part) => {
    const i = line(part), w = d.corners[part] ? `${i.code.slice(2, 4)}" × ${i.code.slice(2, 4)}"` : i.module ? `${i.module.w}"` : "";
    return { part, name: part === "crown" ? "Flat crown moulding" : i.name, code: i.code, size: w, price: i.price };
  });
  return { lines, total: totalPrice(d) };
}

// The spot on top of each cabinet its name points at (inches from the back left corner: right, up, forward)
// and where the name itself hangs: outside the wall behind the cabinet, a little above it. Seen from above
// that is beside the plan, and it stays clear of the room as the walls stand up.
export const TOPS = { left: [15, 90, 15], left0: [15.75, 90, 48], left1: [15.75, 90, 75], left2: [15.75, 90, 105], back0: [102, 90, 15.75], back1: [132, 90, 15.75] };
export const NAME_AT = { left: [-14, 106, 20], left0: [-14, 112, 48], left1: [-14, 112, 75], left2: [-14, 112, 105], back0: [97, 112, -15], back1: [135, 112, -15] };
// How far below its place a cabinet stands at moment s, in inches: it comes up through the floor.
export const below = (part, s) => 90.5 * (1 - risen(part, s));
