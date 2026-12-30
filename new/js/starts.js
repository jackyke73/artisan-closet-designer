// The three closets at the bottom of the landing page that a visitor can open and change. The pictures
// (js/startshot.js draws them) and the links on the page (index.html) are both made from these designs, so what
// is in the picture is what opens. Pure data, no DOM.
import { defaultDesign } from "./design.js";

const m = (style, w, more) => ({ style, w, depth: "S", hinge: "L", ...more });
const closet = (more) => ({ ...defaultDesign(), crown: "flat6", ...more });

export const STARTS = [
  {
    id: "reach", name: "Reach-in", size: "9 ft wide",
    design: () => closet({
      walls: { back: { width: 108, modules: [m("3gdr", 24), m("2hr", 36), m("5s", 24), m("shoe", 24)] }, left: { width: 72, modules: [] }, right: { width: 72, modules: [] } },
      room: { wall: "greige", floor: "oak", decor: true },
    }),
  },
  {
    id: "l", name: "L-shape walk-in", size: "10 × 8 ft",
    design: () => closet({
      type: "walk", cab: { left: true, back: true, right: false },
      walls: { back: { width: 120, modules: [m("glass", 30), m("3dr", 30), m("shoe", 24)] }, left: { width: 96, modules: [m("2hr", 30), m("1lhr", 30)] }, right: { width: 96, modules: [] } },
      corners: { left: { code: "ER3690", interior: "5s" }, right: null },
      room: { wall: "sage", floor: "oak", decor: true },
      openings: [{ wall: "front", kind: "door", at: 76, w: 32, h: 80, sill: 0, swing: "out" }],
    }),
  },
  {
    id: "u", name: "U-shape walk-in", size: "11 × 8 ft",
    design: () => closet({
      type: "walk", cab: { left: true, back: true, right: true },
      walls: { back: { width: 132, modules: [m("5s", 15), m("3gdr", 30), m("5s", 15)] }, left: { width: 96, modules: [m("5s", 30), m("2hr", 30)] }, right: { width: 96, modules: [m("shoe", 30), m("1lhr", 30)] } },
      corners: { left: { code: "ER3690", interior: "2hr" }, right: { code: "ER3690", interior: "2hr" } },
      room: { wall: "white", floor: "walnut", decor: true },
      openings: [{ wall: "front", kind: "door", at: 50, w: 32, h: 80, sill: 0, swing: "out" }],
    }),
  },
];
