// Rules for the designer's keyboard shortcuts and typed numbers, kept apart from js/app.js so they can be
// tested in node. js/app.js decides where the keyboard is and draws the controls; these say what follows.
import { FILLER_MIN, FILLER_MAX, HEIGHT, TOE, T, MIN_GAP, SNAP, INSIDE_FLOOR, DRAWER_TOP, SHOE_TOP, ROD_DROP, normalizeCustom, customProblems } from "./catalog.js";

// The two move buttons of a cabinet, in the order they are drawn, with the arrow each one shows. "left" moves
// it toward the start of its wall's run, "right" toward the end. Seen from inside the room, the left wall of a
// box room runs from its back corner on the right to the front on the left (the Left wall drawing shows it so),
// so there the button that moves it toward the front points left.
export const turnedWall = (custom, wall) => !custom && wall === "left";
export const moveArrows = (turned) => (turned
  ? [{ act: "right", glyph: "‹" }, { act: "left", glyph: "›" }]
  : [{ act: "left", glyph: "‹" }, { act: "right", glyph: "›" }]);

// What a key does to the picked cabinet: "remove", "dup", "left", "right", or null for nothing.
// `where` is where the keyboard is: "page" (nothing has it, which is where a click in a picture leaves it, or a
// picture's own control), "panel" (the side panel itself, after a click on a row), "list" (a control in the
// cabinet list) or "menu" (the cabinet's own More… menu). Anywhere else (the tool bars over the pictures, the
// top bar, the price panel, the room fields) the customer is working something else: an arrow there belongs to
// that control, and Delete or D must not remove or copy a cabinet they are not looking at.
export const CABINET_KEY_PLACES = ["page", "panel", "list", "menu"];
export function cabinetKey(key, where, turned = false) {
  if (!CABINET_KEY_PLACES.includes(where)) return null;
  const k = String(key).toLowerCase();
  if (k === "delete" || k === "backspace") return "remove";
  if (k === "d") return "dup";
  const glyph = { arrowleft: "‹", arrowright: "›" }[k];
  return glyph ? moveArrows(turned).find((b) => b.glyph === glyph).act : null; // the arrow key does what the button with its arrow does
}

// Whether Cmd/Ctrl+Z (or +Y) pressed in a field goes to the designer's Undo instead of the field.
// A drop-down, tick box, radio button or slider has no undo of its own. A text or number field that still
// shows what it was drawn with has nothing to undo either: every accepted change redraws the panel, so the
// field under the keyboard is a new one. A field with typing in it keeps the browser's own undo.
export function undoFromField({ tagName = "", type = "", value = "", defaultValue = "" }) {
  const tag = tagName.toLowerCase();
  if (tag === "select") return true;
  if (tag === "input" && ["checkbox", "radio", "range"].includes(type.toLowerCase())) return true;
  return (tag === "input" || tag === "textarea") && value === defaultValue;
}

// Where shelves and rods may go in a custom interior, as heights from the room's floor. The same rules as
// customProblems() in js/catalog.js: 2" clear of the cabinet's floor (or of the shelf over the drawers) and of its top,
// the bottom 72" kept clear over a shoe rack, and a rod's hanging space below it.
export const heightRange = (c, what = "shelf") => {
  const floor = c.drawers ? DRAWER_TOP : c.shoe ? SHOE_TOP : TOE + T;
  const hi = HEIGHT - T - MIN_GAP;
  const lo = what === "rod" ? floor + ROD_DROP : c.shoe ? SHOE_TOP : floor + MIN_GAP;
  return { lo: Math.min(lo, hi), hi };
};
const inside = (y) => +(y - INSIDE_FLOOR).toFixed(2);

// A height typed in the interior editor (inches up from the cabinet's floor). Returns { y, note, range }: y is the
// height from the room's floor, or null when the field was emptied (the old height stays, as in the side panel).
// A typed height goes to the nearest quarter inch inside the cabinet: the catalog's own heights are whole inches
// inside for some cabinets and quarters for others, so any catalog height can be typed back. A height outside the
// range becomes the nearest one the editor accepts, and `note` says so (`range` is its first half): a slip such as 400 for 40 must not take
// the shelf out of the cabinet, nor leave it where "Use this interior" is turned off.
export function typedHeight(raw, c, what = "shelf") {
  const text = String(raw ?? "").trim();
  if (text === "" || !Number.isFinite(+text)) return { y: null, note: null, range: "" };
  const { lo, hi } = heightRange(c, what);
  const grid = Math.round(+text / (SNAP / 2)) * (SNAP / 2) + INSIDE_FLOOR;
  const y = Math.max(lo, Math.min(hi, grid));
  const range = `A ${what} goes between ${inside(lo)}" and ${inside(hi)}" up from the cabinet floor`;
  return { y, note: y === grid ? null : `${range}, so it is set to ${inside(y)}".`, range };
}

// Two shelves (or two rods) at one height would be merged into one by normalizeCustom(), and one part taken
// off the order. True when putting number i of the list at y would do that.
export const sameHeight = (list, i, y) => list.some((v, j) => j !== i && v === y);

// Where "+ Shelf" or "+ Rod" puts a new one: in the biggest open space that can take it, on the same
// half-inch steps inside the cabinet as the heights the editor shows. Returns the new interior, or null if none can.
export function addHeight(c, k, w, depth) {
  const lo = c.drawers ? DRAWER_TOP : c.shoe ? SHOE_TOP : TOE + T;
  const marks = [lo, ...c.shelves, ...c.rods, HEIGHT - T].filter((y) => y >= lo).sort((a, b) => a - b);
  const snap = (v) => Math.round((v - INSIDE_FLOOR) / SNAP) * SNAP + INSIDE_FLOOR; // inside the cabinet, as typed heights are
  const count = customProblems(w, depth, c).length;
  const gaps = [];
  for (let i = 1; i < marks.length; i++) if (marks[i] > marks[i - 1]) gaps.push([marks[i - 1], marks[i]]);
  gaps.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
  for (const [a, b] of gaps) {
    // clothes on a rod above need their hanging space, so stay below it
    const top = c.rods.includes(b) ? b - ROD_DROP : b;
    const y = k === "rods" ? snap(Math.min(top, b - 3)) : snap((a + top) / 2);
    if (y - a < MIN_GAP || b - y < MIN_GAP) continue;
    const trial = normalizeCustom({ ...c, [k]: [...c[k], y] });
    if (trial[k].length === c[k].length || customProblems(w, depth, trial).length > count) continue;
    return trial;
  }
  return null;
}

// What to say when a typed filler width was changed: fillers are FILLER_MIN to FILLER_MAX inches, in quarter
// inches (clampFiller in js/catalog.js). Empty when it was kept as typed.
export function fillerNote(typed, w) {
  const text = String(typed ?? "").trim();
  const n = +text;
  if (text === "" || n === w) return "";
  return !Number.isFinite(n) || n < FILLER_MIN || n > FILLER_MAX
    ? `A filler can be ${FILLER_MIN}" to ${FILLER_MAX}" wide, so it is set to ${w}".`
    : `Fillers go in quarter inches, so it is set to ${w}".`;
}
