// Artisan's frameless kitchen cabinets, used in two places in Pro mode: stackers on top of the
// 90" closets, and an island in the middle of the room. Part lists follow
// ARTISAN-FRAMELESS CABINET-PRICELIST-0903.xlsx ("CABINET" and "SLAB OAK DOOR" tabs), sent by
// Artisan for this. A cabinet there is a birch plywood box (B ...) plus its Slab Oak doors or
// drawer faces (SO ...). Base cabinets and the bridge and fridge boxes come with their hinges.
import { DEPTHS } from "./catalog.js";

// ---- stackers ---------------------------------------------------------------------------------
export const STACK_HEIGHTS = [15, 18];
const FRIDGE_WIDTHS = [30, 36]; // the only widths Artisan lists 23.75" deep; the rest are 14" deep
// How deep the stacker on a cabinet `w` wide and `depth` ("S" or "D") deep is. It stands against the wall.
export const stackDepth = (w, depth) => (depth === "D" && FRIDGE_WIDTHS.includes(w) ? DEPTHS.D.inches : 14);
export const stackDoors = (w) => (w >= 24 ? 2 : 1); // as on the list: a pair of doors from 24" wide
// The stacker on a cabinet, or null: { h, d, doors, code, name, parts }.
export function stackerOf(m) {
  if (!STACK_HEIGHTS.includes(m?.stack) || m.style === "filler") return null;
  const d = stackDepth(m.w, m.depth), deep = d > 14;
  const code = `W${m.w}${m.stack}`, doors = stackDoors(m.w);
  return {
    h: m.stack, d, doors, code: `${code}${deep ? "24" : ""}`,
    name: `Stacker, ${m.w}" × ${m.stack}" high, ${doors === 1 ? "1 door" : "2 doors"}${deep ? ', 23.75" deep' : ""}`,
    parts: [[`B ${code}${deep ? "24" : ""}`, 1], [`SO ${code}`, 1]],
  };
}

// ---- the island -------------------------------------------------------------------------------
export const ISLAND_WIDTHS = [12, 15, 18, 21, 24, 27, 30, 33, 36];
export const ISLAND_H = 34.5;      // Artisan's base cabinets and panels
export const ISLAND_TOP = 36;      // with a countertop, which Artisan's list does not have: drawn, never priced
export const ISLAND_MAX = 6;       // cabinets along one side
export const WALKWAY = 30;         // least room to walk between the island and anything else
const BOX = 23.75, FRONT = 0.75, PANEL = 0.75;
const LONG = 96;                   // length of the back panel and of a toe kick piece
// How deep the island is: fronts on one side and a panel on the back, or fronts on both sides.
export const islandDepth = (two) => (two ? 2 * (BOX + FRONT) : BOX + FRONT + PANEL);
// Its length: the cabinets and a panel at each end.
export const islandLength = (units) => units.reduce((a, u) => a + u.w, 0) + 2 * PANEL;

const RAIL = "Z KITCHEN RAIL";
export const ISLAND_STYLES = [
  {
    id: "3dr", name: "3 drawers", drawers: 3, shelves: 0, fronts: [6, 12, 12],
    code: (w) => `DB${w}-3`,
    parts: (w) => [[`B DB${w}`, 1], [`SO DB${w}-3`, 1], [`B ${w}T DRAWER`, 1], [`B ${w}M/B DRAWER`, 2], [RAIL, 3]],
  },
  {
    id: "2dr", name: "2 deep drawers", drawers: 2, shelves: 0, fronts: [15, 15],
    code: (w) => `DB${w}-2`,
    parts: (w) => [[`B DB${w}`, 1], [`SO DB${w}-2`, 1], [`B ${w}M/B DRAWER`, 2], [RAIL, 2]],
  },
  {
    id: "drd", name: "Drawer over door", drawers: 1, shelves: 1, fronts: [6], door: 24,
    code: (w) => `B${w}`,
    parts: (w) => [[`B B${w}FD`, 1], [`SO B${w}`, 1], [`B ${w}T DRAWER`, 1], [RAIL, 1]],
  },
  {
    id: "door", name: "Door, 1 shelf", drawers: 0, shelves: 1, fronts: [], door: 30,
    code: (w) => `B${w}FD`,
    parts: (w) => [[`B B${w}FD`, 1], [`SO W${w}30`, 1]],
  },
];
export const islandStyle = Object.fromEntries(ISLAND_STYLES.map((s) => [s.id, s]));
export const islandDoors = (w) => (w >= 24 ? 2 : 1);

// The panels that finish the island and its toe kick.
export function islandPanels(units, two) {
  const run = units.reduce((a, u) => a + u.w, 0);
  return [
    ...(two ? [["SO PNL49 x 34.5", 2]] : [["SO BEP26", 2], ["SO TEP9634", Math.ceil(islandLength(units) / LONG)]]),
    ["SO TK8", Math.ceil((run * (two ? 2 : 1)) / LONG)],
  ];
}
