// The facts about a cabinet, in words: for the card that appears when a style is pointed at
// (a few facts) and the panel that opens when it is picked (all of them). Plain data, no DOM.
import { STYLES, styleById, DEPTHS, HEIGHT, T, TOE, DRAWER_TOP, INSIDE_H, doorLeaves } from "./catalog.js";
import { defaultDesign, moduleInfo, storageSummary } from "./design.js";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const feet = (inches) => `${+(inches / 12).toFixed(1)} ft`;

// What is inside, from a cabinet's look: ["2 hanging rods", "2 shelves", …].
// `wMax` is the widest size when the words are for a whole style (the narrowest is `w`).
export function insideWords(look, w, wMax = w) {
  if (look.filler) return ["A plain strip in the cabinet finish"];
  const out = [];
  const rods = (look.rods || []).length;
  const shelves = (look.shelves || []).filter((y) => !(look.drawers && y === DRAWER_TOP)).length;
  if (rods) out.push(count(rods, "hanging rod", "hanging rods"));
  if (shelves) out.push(count(shelves, "shelf", "shelves"));
  if (look.drawers) out.push("3 drawers");
  if (look.shoe) out.push("Shoe rack with 5 slanted shelves");
  if (look.doors) {
    const n = doorLeaves(w, look.drawers), most = doorLeaves(wMax, look.drawers); // one door or a pair
    const door = look.doors === "glass" ? "glass door" : "solid oak door";
    out.push(`${n === most ? count(n, door, `${door}s`) : `${n} or ${most} ${door}s`}${look.drawers ? " above the drawers" : ""}`);
  }
  return out.length ? out : ["Open, no shelves"];
}

// What one cabinet holds, as short lines.
export function holdsWords(m) {
  const d = defaultDesign();
  d.walls.back = { width: m.w, modules: [m] };
  const s = storageSummary(d);
  const out = [];
  if (s.rods) out.push(`${feet(s.hangIn)} of hanging`);
  if (s.shelves) out.push(`${feet(s.shelfIn)} of shelf`);
  if (s.drawers) out.push(count(s.drawers, "drawer", "drawers"));
  if (s.shoePairs) out.push(`about ${s.shoePairs} pairs of shoes`);
  return out;
}

// Everything about one cabinet as it would be added: m = { style, w, depth, hinge, custom? }.
export function moduleSpecs(m) {
  const info = moduleInfo(m);
  const depth = DEPTHS[m.depth].inches;
  const filler = !!styleById[m.style].filler;
  return {
    code: info.code,
    name: info.name,
    price: info.price,
    size: `${m.w}" wide × ${depth}" deep × ${HEIGHT}" high`,
    opening: filler ? "" : `${+(m.w - 2 * T).toFixed(2)}" wide × ${+(depth - T).toFixed(2)}" deep × ${INSIDE_H}" high inside`,
    toe: filler ? "" : `${TOE}" flush toe kick, ${T}" panels`,
    inside: insideWords(info.look, m.w),
    holds: filler ? [] : holdsWords(m),
    parts: info.parts.map(([part, qty]) => ({ part, qty })),
  };
}

// A style at a glance, across its sizes: for the card shown when the style is pointed at.
export function styleSummary(styleId, depth) {
  const s = styleById[styleId];
  if (!s || s.filler) return null;
  const at = s.depths.includes(depth) ? depth : s.depths[0];
  const prices = s.widths.map((w) => moduleInfo({ style: styleId, w, depth: at, hinge: "L" }).price);
  return {
    name: s.name,
    group: s.group,
    inside: insideWords(s.look(), s.widths[0], s.widths[s.widths.length - 1]),
    widths: s.widths,
    depths: s.depths.map((k) => DEPTHS[k].label),
    from: Math.min(...prices),
    to: Math.max(...prices),
    onlyDeep: s.depths.length === 1 && s.depths[0] === "D",
    onlyShallow: s.depths.length === 1 && s.depths[0] === "S",
  };
}

export const STYLE_IDS = STYLES.map((s) => s.id);
