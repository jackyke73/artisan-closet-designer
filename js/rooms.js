// Designs the features page (closets.html) opens in the designer: the finished room at its top, and one
// closet from each card in its collection. Pure data, no DOM.
import { defaultDesign } from "./design.js";

// The finished walk-in at the top of the features page: 12 ft by 11 ft, cabinets on three walls,
// turned corners and a flat crown up to the ceiling. tools/room.html renders it, and the page's link
// opens the very same design in the designer.
export function finishedRoom() {
  const m = (style, w) => ({ style, w, depth: "S", hinge: "L" });
  const d = defaultDesign();
  d.type = "walk";
  d.cab = { left: true, back: true, right: true };
  d.walls = {
    back: { width: 144, modules: [m("3gdr", 36), m("3gdr", 36)] },
    left: { width: 132, modules: [m("2hr", 36), m("1lhr", 24), m("5s", 36)] },
    right: { width: 132, modules: [m("shoe", 36), m("glass", 24), m("2hr", 36)] },
  };
  d.corners = { left: { code: "ER3690", interior: "2hr" }, right: { code: "ER3690", interior: "5s" } };
  d.crown = "flat6";
  d.room = { ...d.room, wall: "greige", floor: "walnut" }; // the nearest to the pictures
  d.openings = [{ wall: "front", kind: "door", at: 42, w: 60, h: 84, sill: 0, swing: "in" }];
  return d;
}

// The closets in the features page's collection, by card, as the designer sells them. The hampers are
// left out: the designer has no hamper module.
const CARDS = {
  "c01-open": { style: "open", w: 24 },
  "c02-2hr": { style: "2hr", w: 30 },
  "c02-1lhr": { style: "1lhr", w: 30 },
  "c02-er-2hr": { corner: "ER3690", interior: "2hr" },
  "c03-5s": { style: "5s", w: 24 },
  "c03-er-5s": { corner: "ER3090", interior: "5s" },
  "c04-door": { style: "door", w: 30 },
  "c04-door2hr": { style: "door2hr", w: 36, depth: "D" },
  "c04-er-2d2hr": { corner: "ER4290", interior: "2d2hr" },
  "c05-glass": { style: "glass", w: 24 },
  "c05-glasshr": { style: "glasshr", w: 30, depth: "D" },
  "c06-3dr": { style: "3dr", w: 24 },
  "c07-3gdr": { style: "3gdr", w: 24 },
  "c07-3gdrhr": { style: "3gdrhr", w: 30, depth: "D" },
  "c08-shoe": { style: "shoe", w: 24 },
};

// A new design with just that closet in it: an 8 ft reach-in, or an L-shaped walk-in for a corner.
export function startWith(id) {
  const c = CARDS[id];
  if (!c) return null;
  const d = defaultDesign();
  d.walls.back = { width: 96, modules: [] };
  if (c.corner) {
    d.type = "walk";
    d.cab = { left: true, back: true, right: false };
    d.walls.left.width = 96;
    d.corners.left = { code: c.corner, interior: c.interior };
  } else d.walls.back.modules.push({ depth: "S", hinge: "L", ...c });
  return d;
}
