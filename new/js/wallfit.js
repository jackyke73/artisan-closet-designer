// The wall on the landing page: which closet goes on a wall of a given width, and what the visitor changed in
// it. Built on the same rules as the designer (js/demo.js picks the sizes, js/design.js prices them), so the
// page never shows a closet the designer would not open. Pure data and math, no DOM.
import { yourWall } from "./demo.js";
import { STYLES, styleById } from "./catalog.js";
import { moduleInfo, wallGeometry } from "./design.js";

const isFiller = (m) => !!styleById[m.style].filler;

// What can stand in a space this wide: every 15" deep style Artisan makes in that width.
export const choices = (w) => STYLES.filter((s) => !s.filler && s.depths.includes("S") && s.widths.includes(w)).map((s) => s.id);
// the one after it, going round
export const nextStyle = (style, w) => { const all = choices(w); return all[(all.indexOf(style) + 1) % all.length]; };

// The closet for a wall `width` inches wide, or null for a width the designer cannot take. `swaps` says what the
// visitor put in the first, second... cabinet; a swap waits while its cabinet has a width that style does not
// come in. `crown` fills the 6" between the cabinets and an 8 ft ceiling.
export function wallFor(width, { swaps = {}, crown = true } = {}) {
  const d = yourWall(width);
  if (!d) return null;
  let i = 0;
  for (const m of d.walls.back.modules) {
    if (isFiller(m)) continue;
    const to = swaps[i++];
    if (to && choices(m.w).includes(to)) m.style = to;
  }
  d.crown = crown ? "flat6" : null;
  return d;
}

// The wall as a row, left to right: { key, x, w, style, filler, name, code, price }. Cabinets are c0, c1...,
// filler strips f0, f1..., so the same cabinet can be followed from one width to the next.
export function rowOf(design) {
  const xs = wallGeometry(design).back.xs;
  let c = 0, f = 0;
  return design.walls.back.modules.map((m, i) => {
    const { name, code, price } = moduleInfo(m), filler = isFiller(m);
    return { key: filler ? `f${f++}` : `c${c++}`, x: xs[i], w: m.w, style: m.style, filler, name: filler ? "Filler strip" : name, code, price };
  });
}

// The picture of each one in a row (img/wall/<name>.webp). The second hanging or shelf cabinet on a wall gets the
// picture with other things in it, so the two are not twins. A filler strip is cut from one 12" board.
export const TWICE = ["2hr", "5s"];
export function picturesOf(row) {
  const had = {};
  return row.map((m) => {
    if (m.filler) return "filler-12";
    const n = (had[m.style] = (had[m.style] || 0) + 1);
    return `${m.style}-${m.w}${TWICE.includes(m.style) && n % 2 === 0 ? "b" : ""}`;
  });
}

// One frame's step from `now` to `to`. The last bit is taken in one go, so a price that counts up comes to rest on
// the price itself: stopping just short of it could show it a dollar off.
export const toward = (now, to, pull, close) => (Math.abs(to - now) > close ? now + (to - now) * pull : to);

// 118.5 is "9 ft 10½ in", as a tape measure reads
export function feet(inches) {
  const ft = Math.floor(inches / 12), rest = inches - ft * 12, whole = Math.floor(rest), part = ["", "¼", "½", "¾"][Math.round((rest - whole) * 4) % 4];
  return [ft && `${ft} ft`, (whole || part) && `${whole || ""}${part} in`].filter(Boolean).join(" ");
}
