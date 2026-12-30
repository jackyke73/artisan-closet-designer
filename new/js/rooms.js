// The finished walk-in of the Slab Oak page (slab-oak.html) as a design. Pure data, no DOM.
import { defaultDesign } from "./design.js";

// 12 ft by 11 ft, cabinets on three walls, turned corners and a flat crown up to the ceiling. tools/room.html
// renders it, and the names on the page's floor plan are read from it (js/roomlabels.js).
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
