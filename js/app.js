import { CROWNS, STYLES, GROUPS, DEPTHS, WIDTHS, CORNERS, CORNER_INTERIORS, cornerByCode, styleById, allowedWidths, fillWidths, HEIGHT, FILLER_MIN, FILLER_MAX, clampFiller, customFromLook, normalizeCustom, customProblems, customLook, customParts, customCode, customName, SNAP, DRAWER_TOP, SHOE_TOP, TOE, T, CUSTOM_SHOE_WIDTHS, ROD_DROP, MIN_GAP, INSIDE_FLOOR, INSIDE_H } from "./catalog.js";
import { clashSet, PRESETS, SIDES, WALL_NAMES, ROOM_WALLS, ROOM_FLOORS, defaultDesign, activeWalls, wallGeometry, lineItems, partsList, totalPrice, problems, encode, decode, moduleInfo, cornerInfo, wallDepth, setWallDepth, setModuleDepth, dropTarget, moveModule, fillerPlan, addFillers, collisions, WALL_T, CEILING, OPENING_DEFAULTS, OBSTACLE_DEFAULTS, layoutName, presetKey, applyPreset, roomDepth, isWalk, wallLength, isCustom, ROOM_SHAPES, SHAPE_ICONS, applyShape, toCustom, MIN_WALL, LIMITS, wallCrosses, closeOutline, applyOutline, shapeWalls, shapeBox, moveShapeWall, setShapeWallLength, splitShapeWall, wallRef, crownItem, cabinetTop, FINISHES, finishOf, finishText, madeToOrder, tidyOpening, tidyObstacle, fitOpenings, problemText, newProblems, describeDesign, storageSummary, mirrorWall, mirrorTarget, flipWall, setRunLead, gapFillers, dragPreview, alongWall, fixPlaces, swapPlaces, picked, cornerFree, moveCorner, cornerOn } from "./design.js";
import { priceOf } from "./pricing.js";
import { money, PRICES_ARE_SAMPLE } from "./pricing.js";
import { elevationsHtml, drawModule, wallSvg } from "./elevation.js";
import { planHtml } from "./plan.js";
import { ClosetScene, VIEWS } from "./scene.js";
import { fmtIn } from "./units.js";
import { moduleSpecs, styleSummary } from "./specs.js";
import { record, recordVisit } from "./stats.js";
import { initAuth, signedIn, SIGN_IN_REQUIRED } from "./auth.js";
import { initOnboard, showWelcome, welcomed, startTour } from "./onboard.js";
import { loadLibrary, storeLibrary, find, designOf, sameDesign, addDesign, updateDesign, renameDesign, copyDesign, forkDesign, removeDesign, cardOf, cartOf, suggestName, cleanName, MAX_DESIGNS } from "./library.js";

const SALES_EMAIL = "sales@artisancabinets.co";
const STORE_KEY = "artisan-closet-design-v1";

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- state ------------------------------------------------------------------
const fromHash = location.hash.length > 1 ? decode(location.hash.slice(1)) : null;
let saved = null;
try { saved = decode(localStorage.getItem(STORE_KEY) || ""); } catch { /* private mode */ }
// My designs: the saved closets of whoever is signed in (library.js). `lib.current` is the one open here.
let owner = signedIn()?.email || null;
let lib = loadLibrary(owner);
const openItem = find(lib, lib.current);
const ui = {
  design: fromHash || saved || designOf(openItem) || defaultDesign(),
  docId: openItem && (!fromHash || sameDesign(openItem, fromHash)) ? openItem.id : null, // the saved design being edited, if it is one
  wall: "back",
  depth: "S",
  style: "2hr",
  width: 30,
  fillerW: 3,       // width of the filler strip being added
  fillerSide: "R",  // which end of the run it goes on
  corner: { side: "left", code: "ER3090", interior: "5s" }, // the corner unit being added
  fly: false,       // the options panel beside the picker is open (for ui.style)
  selected: null,
  open: { parts: false, words: false, flyParts: false }, // which fold-out sections are open
  say: null, // what the last cabinet action did, read out once the change is accepted
  doorsOpen: false,
  view: "3d",
  look: false,
  sketch: false,
  shots: [], // extra camera angles for the PDF: { pose, sketch, doorsOpen }, drawn again when needed
  cut: true,       // 3D: hide walls between the camera and the closet
  dims: false,     // 3D: show sizes
  measure: false,  // measuring tool on
  m2: {},          // drawing measurements: { figureKey: [{ a: [x, y], b: [x, y] }] }
  m2pend: null,    // { key, a } first point of a drawing measurement
  grid: false,     // floor plan grid
  clear: true,     // floor plan walkway sizes
  vb: {},          // zoomed drawings: { figureKey: [x, y, w, h] }
};
// Standard mode keeps the panel short; Pro shows every tool. Remembered on this browser.
const MODE_KEY = "artisan-closet-mode";
try { ui.mode = ["standard", "pro"].includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : null; } catch { ui.mode = null; }
const pro = () => ui.mode === "pro";
const MAX_SHOTS = 6;
const TOUCH = matchMedia("(pointer: coarse)").matches;
if (fromHash) history.replaceState(null, "", location.pathname);
// Opening someone's link must not cost the customer their own saved design: keep it aside.
const OWN_KEY = `${STORE_KEY}-own`;
const openedLink = !!(fromHash && saved && encode(saved) !== encode(fromHash));
if (openedLink) { try { localStorage.setItem(OWN_KEY, encode(saved)); } catch { /* private mode */ } }
let viaLink = !!fromHash && !ui.docId; // looking at someone's shared design
function ownDesign() { try { return decode(localStorage.getItem(OWN_KEY) || ""); } catch { return null; } }

let dragWarned = false;
const scene = new ClosetScene($("#view3d"), {
  onPick: (p, { add = false } = {}) => {
    if (p?.corner) { ui.selected = null; ui.selCorner = p.wall; }
    else pickModule(p, add);
    render();
  },
  canDragCorner: (side) => cornerFree(D(), side === "left" ? "right" : "left"),
  onMenu: (p, x, y) => (p ? openMenu(p, x, y) : closeMenu()),
  onDrag: (from, x, z) => (from.corner ? { wall: dragCorner(from.wall, x), corner: true } : dragModule(from, x, z)),
  onDragEnd: () => { dragWarned = false; if (mdrag) endModuleDrag(); else commit(); },
  onMeasure: () => renderTools(),
  onStep: () => renderTools(),
});

// A corner unit only goes in a back corner, so dragging it moves it to whichever back corner the
// pointer is nearer: across the middle of the back wall it jumps to the other one (two swap).
function dragCorner(side, x) {
  const d = D();
  const other = side === "left" ? "right" : "left";
  const say = (text) => { if (!dragWarned) { dragWarned = true; toast(text); } };
  if (!cornerFree(d, other)) {
    say(`This corner unit can only go in the back-${side} corner. To use the back-${other} corner, turn on cabinets on the ${other} wall.`);
    return side;
  }
  const to = x < d.walls.back.width / 2 ? "left" : "right";
  if (to === side) return side;
  const trial = JSON.parse(JSON.stringify(d));
  moveCorner(trial, side, to);
  const fresh = newProblems(collisions(d), collisions(trial)); // the same test commit() makes
  if (fresh.length) { say(`No room for it in the back-${to} corner: ${fresh[0]}`); return side; }
  moveCorner(d, side, to);
  ui.corner.side = to; ui.selCorner = to;
  const c = d.corners[to];
  ui.say = `${cornerInfo(c).code} moved to the back-${to} corner.`;
  render();
  return to;
}

// ---- dragging cabinets (3D view and floor plan) -----------------------------------------------
// Like moving icons on a phone's home screen: the cabinet (or a group picked with ⌘/Ctrl/Shift)
// floats under the pointer, see-through, a pad shows where it would land, and the cabinets there
// slide aside to make room, back again once it moves on. Letting go drops it on the pad; where it
// can't go (red pad), it goes back where it was.
let mdrag = null; // { base, sel, grab, p, key }: the design as it was, what is carried, the last preview
function dragModule(from, x, z) {
  if (!mdrag) {
    const base = JSON.parse(JSON.stringify(D()));
    for (const [k, w] of Object.entries(base.walls)) w.modules.forEach((m, i) => { m._id = `${k}.${i}`; }); // so the views can slide each one
    const cur = ui.selected;
    const group = cur?.indices?.length > 1 && cur.wall === from.wall && cur.indices.includes(from.index);
    const sel = { wall: from.wall, indices: group ? cur.indices.slice() : [from.index] };
    const g = wallGeometry(base)[from.wall];
    if (!g) return from;
    mdrag = { base, sel, grab: alongWall(base, from.wall, x, z) - g.xs[Math.min(...sel.indices)], p: null, key: "" };
    closeMenu();
  }
  const p = dragPreview(mdrag.base, mdrag.sel, x, z, mdrag.grab);
  if (!p) return from;
  mdrag.p = p;
  const shown = p.design;
  ui.design = shown;
  ui.dragShow = { landing: p.landing, ghost: p.ghost, ok: p.ok, mods: p.landing.indices.map((i) => shown.walls[p.landing.wall].modules[i]) };
  const key = JSON.stringify([p.ok, p.landing, Object.values(shown.walls).map((w) => w.modules.map((m) => [m._id, m.pos]))]);
  if (key !== mdrag.key) {
    mdrag.key = key;
    const ix = p.landing.indices;
    ui.selected = { wall: p.landing.wall, index: ix[0], ...(ix.length > 1 ? { indices: ix } : {}) };
    ui.wall = p.landing.wall;
    render();
  } else drawDrag();
  return from;
}
// Between changes of where it lands, only the floating cabinet moves.
function drawDrag() {
  if (ui.view === "3d") scene.setGhost(D(), ui.dragShow);
  else if (ui.view === "plan") drawDrawings();
}
function endModuleDrag() {
  const { base, p, sel } = mdrag;
  mdrag = null;
  ui.dragShow = null;
  scene.setGhost(null);
  const strip = (d) => { for (const w of Object.values(d.walls)) for (const m of w.modules) delete m._id; return d; };
  const n = sel.indices.length;
  const what = n > 1 ? `${n} cabinets` : moduleInfo(base.walls[sel.wall].modules[sel.indices[0]]).code;
  if (p?.ok) {
    ui.design = strip(p.design);
    const ix = p.landing.indices;
    ui.selected = { wall: p.landing.wall, index: ix[0], ...(ix.length > 1 ? { indices: ix } : {}) };
    ui.wall = p.landing.wall;
    ui.say = `${what} moved${p.landing.wall !== sel.wall ? ` to ${wallRef(p.landing.wall)}` : ""}.`;
  } else {
    ui.design = strip(base);
    ui.selected = { wall: sel.wall, index: sel.indices[0], ...(n > 1 ? { indices: sel.indices } : {}) };
    ui.wall = sel.wall;
    if (p) toast(`Not moved: ${p.why || "it can’t go there."}`);
  }
  commit();
}
// Pick a cabinet. With ⌘, Ctrl or Shift held, it joins the picked group on its wall (or leaves it);
// a group drags as one.
function pickModule(p, add = false) {
  ui.selCorner = null;
  if (!p) { ui.selected = null; return; }
  const cur = ui.selected;
  if (add && cur && !cur.corner && cur.wall === p.wall) {
    const set = new Set(cur.indices?.length ? cur.indices : [cur.index]);
    if (set.has(p.index)) set.delete(p.index); else set.add(p.index);
    const ix = [...set].sort((a, b) => a - b);
    if (!ix.length) { ui.selected = null; return; }
    ui.selected = { wall: p.wall, index: set.has(p.index) ? p.index : ix[0], ...(ix.length > 1 ? { indices: ix } : {}) };
    if (ix.length > 1) announce(`${ix.length} cabinets picked. Drag one to move them together.`);
  } else {
    if (add && cur && cur.wall !== p.wall) toast("A group is picked on one wall. This starts a new one.");
    ui.selected = { wall: p.wall, index: p.index };
  }
  ui.wall = p.wall;
}

// ---- helpers ------------------------------------------------------------------
const D = () => ui.design;
// What the views highlight: the picked cabinet, or the picked corner unit.
const shownSel = () => (ui.selCorner ? { wall: ui.selCorner, corner: true } : ui.selected);
// Pick a corner unit: highlight it and open its options beside the pointer.
function pickCorner(side, x, y) {
  ui.selected = null; ui.selCorner = side;
  render();
  openMenu({ wall: side, corner: true }, x, y);
}
const walls = () => activeWalls(D());
// Words for the two ends of a wall's run (index 0 is the "lo" end). A side wall runs from the
// back corner to the front, and seen from inside the room the left wall's back corner is on the
// right, so "left" and "right" would point opposite ways on the two side walls. They say back and
// front instead, which reads the same in the plan, the drawings and the 3D view.
const ends = (k) => (!isCustom(D()) && (k === "left" || k === "right")
  ? { lo: "back", hi: "front", moveLo: "‹ Toward back", moveHi: "Toward front ›", fillLo: "+ Filler, back side", fillHi: "+ Filler, front side" }
  : { lo: "left", hi: "right", moveLo: "‹ Move left", moveHi: "Move right ›", fillLo: "+ Filler left", fillHi: "+ Filler right" });
// Every change goes through commit(). A change that makes cabinets overlap is undone.
const snap = () => JSON.stringify({ design: D(), selected: ui.selected, wall: ui.wall });
let lastGood = null;
// Room changes (walls, ceiling, windows…) are kept with a warning; cabinet changes that clash are undone.
function commit({ room = false } = {}) {
  fixPlaces(D()); // every cabinet keeps its place from now on, whatever happens to the others
  const moved = room ? fitOpenings(D()) : []; // a shorter wall keeps its windows and doors on it
  const before = lastGood ? collisions(JSON.parse(lastGood).design) : [];
  const fresh = newProblems(before, collisions(D()));
  if (room && fresh.length) toast(`Heads up: ${problemText(fresh[0])}`);
  else if (moved.length) toast(`${moved[0][0].toUpperCase()}${moved[0].slice(1)} was moved or narrowed${moved.length > 1 ? `, with ${moved.length - 1} more,` : ""} to stay on its wall.`);
  else if (lastGood && fresh.length) {
    const s = JSON.parse(lastGood);
    ui.design = s.design; // keep the wall tab the customer is on
    const sel = s.selected;
    ui.selected = sel && ui.design.walls[sel.wall]?.modules[sel.index] ? sel : null;
    render();
    ui.say = null;
    ui.refused = fresh[0]; // also shown where the change was asked for (the right-click menu)
    toast(`Not placed: ${fresh[0]}`);
    return false;
  }
  lastGood = snap();
  remember();
  try { localStorage.setItem(STORE_KEY, encode(D())); } catch { /* ignore */ }
  syncDoc();
  render();
  if (ui.say) announce(ui.say);
  ui.say = null;
  offerOriginal();
  return true;
}

// ---- keyboard focus and screen readers ------------------------------------------------
// Redrawing replaces a panel's HTML, which would drop the keyboard focus on every change.
// keepFocus() remembers which control had it and hands it back to the same control afterwards.
const FOCUS_ROOTS = ["#panel", "#summary", "#tools", "#ctx", "#ivBody", "#shotsField", "#libBody", "#fly"];
const focusSig = (el) => [el.tagName, el.id, el.name || "", ...Object.entries(el.dataset).map(([k, v]) => `${k}=${v}`).sort()].join("|");
const focusKeys = (el) => [el.tagName, ...Object.keys(el.dataset).sort()].join("|");
const canFocus = (el) => !el.disabled && el.getClientRects().length > 0;
let lastTab = null;   // a Tab press that a redraw may interrupt
let lastFocus = null; // the control that had the keyboard last
document.addEventListener("keydown", (e) => { if (e.key === "Tab") lastTab = { back: e.shiftKey, at: performance.now() }; }, true);
document.addEventListener("focusin", (e) => { lastFocus = e.target; }, true);
const tabbing = () => !!lastTab && performance.now() - lastTab.at < 80;
function focusMark() {
  let el = document.activeElement;
  const rootOf = (x) => x && FOCUS_ROOTS.map((s) => $(s)).find((r) => r && r.contains(x) && r !== x);
  if (!rootOf(el) && tabbing() && lastFocus?.isConnected) el = lastFocus; // a change that fired as Tab left the field
  const root = rootOf(el);
  if (!root) return null;
  const sig = focusSig(el), keys = focusKeys(el);
  const all = [...root.querySelectorAll(el.tagName)];
  const row = el.closest(".mods li");
  return { root, sig, keys, tag: el.tagName, n: all.filter((x) => focusSig(x) === sig).indexOf(el), m: all.filter((x) => focusKeys(x) === keys).indexOf(el), row: row ? +row.dataset.index : null };
}
function focusTarget(mark) {
  const { root } = mark;
  let scope = root;
  if (mark.row != null) { // a control in a cabinet's row follows that cabinet
    const rows = [...root.querySelectorAll(".mods li")];
    scope = root.querySelector(".mods li.sel") || rows[Math.min(mark.row, rows.length - 1)] || null;
    if (!scope) return root.querySelector("#addBtn");
  }
  const all = [...scope.querySelectorAll(mark.tag)];
  const exact = all.filter((x) => focusSig(x) === mark.sig);
  const loose = all.filter((x) => focusKeys(x) === mark.keys);
  const el = exact[Math.min(scope === root ? mark.n : 0, exact.length - 1)] || loose[Math.min(mark.m, loose.length - 1)];
  if (el && canFocus(el)) return el;
  // the same control is gone or switched off: the nearest one that works
  const pool = [...scope.querySelectorAll("button, select, input, summary")].filter(canFocus);
  if (el) {
    const after = pool.find((x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING);
    const before = pool.filter((x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_PRECEDING).pop();
    const next = after?.matches(".del, .danger") ? before || after : after || before; // never park the keyboard on Remove
    if (next) return next;
  }
  return pool[pool.length - 1] || (root.tabIndex === -1 ? root : null);
}
function focusBack(mark) {
  if (!mark || !mark.root.isConnected || mark.root.hidden) return;
  const lost = () => !document.activeElement || document.activeElement === document.body;
  if (!tabbing()) { if (lost()) focusTarget(mark)?.focus(); return; }
  // Tab was pressed: let the browser finish its move. If the control it was heading for was redrawn away, carry on from here.
  const back = lastTab.back;
  setTimeout(() => {
    if (!lost()) return;
    const el = focusTarget(mark);
    if (!el) return;
    const scope = document.querySelector("dialog[open]") || document;
    const order = [...scope.querySelectorAll("a[href], button, input, select, textarea, summary, [tabindex]")].filter((x) => x.tabIndex >= 0 && canFocus(x) && !x.closest("[inert]"));
    const i = order.indexOf(el);
    (order[i + (back ? -1 : 1)] || el).focus();
  }, 0);
}
function keepFocus(draw) {
  const mark = focusMark();
  draw();
  focusBack(mark);
}

// Spoken updates. Messages from one action are read together.
let spoken = [];
function announce(msg) {
  if (!spoken.length) setTimeout(() => { const el = $("#live"); el.textContent = ""; el.textContent = spoken.join(" "); spoken = []; }, 60);
  if (!spoken.includes(msg)) spoken.push(msg);
}

// Names and states for assistive technology, added after each redraw so the HTML templates stay readable.
const TOGGLES = "button.layout, button.tab, button.seg, button.card, button.chip, button.crown-opt, button.swatch, button[data-cam], button[data-tool]:not([data-tool=clear])";
function polish(root) {
  root.querySelectorAll(TOGGLES).forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("on")));
  root.querySelectorAll(".mods li").forEach((li) => {
    const code = li.querySelector(".meta b")?.firstChild?.textContent.trim() || "cabinet";
    if (li.classList.contains("sel")) li.setAttribute("aria-current", "true");
    li.querySelectorAll("button[data-act]").forEach((b) => b.setAttribute("aria-label", `${b.title || b.textContent.trim()}: ${code}`));
    li.querySelector('select[data-act="style"]')?.setAttribute("aria-label", `Style of ${code}`);
    li.querySelector('select[data-act="width"]')?.setAttribute("aria-label", `Width of ${code}, inches`);
  });
  root.querySelectorAll(".orow").forEach((row) => {
    const name = row.querySelector(".orow-h b")?.textContent || "";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", name);
    row.querySelector('select[data-o="wall"]')?.setAttribute("aria-label", `${name}: wall`);
    row.querySelector('select[data-slope="wall"]')?.setAttribute("aria-label", "Sloped ceiling");
    row.querySelector(".icon-btn.del")?.setAttribute("aria-label", `Remove ${name.toLowerCase()}`);
  });
  root.querySelectorAll(".swatches, .segs, .chips, .cards, .crowns, .layouts, .tool-bar .seg").forEach((g) => {
    g.setAttribute("role", "group");
    const label = g.closest(".ctx-row")?.querySelector(":scope > span")?.textContent;
    if (label && !g.hasAttribute("aria-label")) g.setAttribute("aria-label", label);
  });
  root.querySelectorAll("button[title]:not([aria-label])").forEach((b) => { if (b.textContent.trim().length <= 2) b.setAttribute("aria-label", b.title); });
  root.querySelectorAll("svg.mini, svg.ico").forEach((s) => s.setAttribute("aria-hidden", "true"));
}

// ---- undo and redo ----------------------------------------------------------------
const hist = { list: [], at: -1 };
function remember() {
  const s = JSON.stringify(D());
  if (hist.list[hist.at] === s) return;
  hist.list = hist.list.slice(0, hist.at + 1);
  hist.list.push(s);
  if (hist.list.length > 100) hist.list.shift();
  hist.at = hist.list.length - 1;
}
function travel(step) {
  const i = hist.at + step;
  if (i < 0 || i >= hist.list.length) return;
  hist.at = i;
  ui.design = JSON.parse(hist.list[i]);
  const sel = ui.selected;
  if (sel && !ui.design.walls[sel.wall]?.modules[sel.index]) ui.selected = null;
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  lastGood = snap();
  try { localStorage.setItem(STORE_KEY, encode(D())); } catch { /* ignore */ }
  syncDoc();
  closeMenu();
  render();
  toast(step < 0 ? "Undone" : "Redone");
}
$("#undoBtn").addEventListener("click", () => travel(-1));
$("#redoBtn").addEventListener("click", () => travel(1));

// ---- my designs: save, open, rename, copy, delete ---------------------------------------
const docItem = () => find(lib, ui.docId);
const blankDesign = () => { const d = defaultDesign(); d.walls.back.modules = []; return d; };
let baseline = encode(ui.design); // the design as it was opened, to tell whether it has been worked on
// A saved design saves every change by itself. So that changing it can't quietly replace what
// was saved (making "version B" out of A, say), the first change offers to keep it as it was
// opened and carry on in a copy. `kept` is the entry as opened ({ hash, updated }) until then.
const openedAs = (id) => { const it = find(lib, id); return it ? { hash: it.hash, updated: it.updated } : null; };
let kept = ui.docId ? openedAs(ui.docId) : null;
let memLib = null;                // the list, when the browser refuses to keep it (private window, storage full)
let libWarned = false;
const freshLib = () => (memLib ? JSON.parse(JSON.stringify(memLib)) : loadLibrary(owner));
// Every change re-reads the list first, so a second tab can't wipe out what this one saved.
function saveLib(change) {
  const fresh = freshLib();
  const before = JSON.stringify(fresh);
  const out = change?.(fresh);
  if (ui.docId && !find(fresh, ui.docId)) ui.docId = null; // deleted somewhere else: carry on as an unsaved design
  fresh.current = ui.docId;
  lib = fresh;
  if (JSON.stringify(fresh) === before) return out;
  if (memLib || !storeLibrary(owner, fresh)) {
    memLib = fresh;
    if (!libWarned) { libWarned = true; toast("This browser isn’t keeping saved designs (private window, or its storage is full). They last until you close this tab."); }
  }
  return out;
}
const syncDoc = () => saveLib((l) => { if (ui.docId) updateDesign(l, ui.docId, D()); });

// Leaving a design never loses it: one that has been worked on but not saved joins the list by itself.
// Returns false (and says why) only when the list is full.
let keptName = "";
function leaveDesign() {
  keptName = "";
  if (ui.docId) { syncDoc(); return true; }
  const now = encode(D());
  const worked = lineItems(D()).length > 0 && now !== encode(defaultDesign()) && (!viaLink || now !== baseline);
  if (!worked) return true;
  const item = saveLib((l) => { const it = addDesign(l, D(), suggestName(l, D())); if (it) ui.docId = it.id; return it; });
  if (!item) { libSay(`My designs is full (${MAX_DESIGNS}). Delete one to make room first.`); return false; }
  keptName = item.name;
  return true;
}
const keptNote = () => (keptName ? ` The closet you were working on is in My designs as “${keptName}”.` : "");

function loadDesign(design, id) {
  const was = openedAs(id);
  ui.design = design;
  ui.docId = id;
  ui.selected = null;
  ui.shots = []; ui.m2 = {}; ui.m2pend = null; ui.vb = {}; // views, measurements and zoom belonged to the old design
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  hist.list = []; hist.at = -1; // so does the undo history: undo must never write one design over another
  lastGood = null;              // take it as it was saved
  viaLink = false;
  closeMenu();
  kept = null;
  commit();
  baseline = encode(D());
  kept = was;
}
function offerOriginal() {
  const item = docItem();
  if (!kept || !item || encode(D()) === baseline) return;
  const was = kept;
  kept = null;
  toast(`Your changes are saving to “${item.name}”.`, { label: "Keep the original", run: () => keepOriginal(was) });
}
// Put the saved design back as it was opened, and carry on with the changes in a copy.
function keepOriginal(was) {
  const from = docItem();
  if (!from) return toast("That design is no longer in your list.");
  const copy = saveLib((l) => { const c = forkDesign(l, ui.docId, D(), was); if (c) ui.docId = c.id; return c; });
  if (!copy) return toast(`My designs is full (${MAX_DESIGNS}). Delete one to make room first.`);
  baseline = encode(D());
  render();
  if (libOpen()) renderLib();
  toast(`“${from.name}” is back as it was. Your changes are in “${copy.name}”.`);
}
// Save a copy of the open design and carry on in the copy; the one it came from stays as it is.
function saveCopy() {
  syncDoc();
  const from = docItem();
  if (!from) return;
  const copy = saveLib((l) => { const c = copyDesign(l, ui.docId); if (c) ui.docId = c.id; return c; });
  if (!copy) return toast(`My designs is full (${MAX_DESIGNS}). Delete one to make room first.`);
  kept = null;
  baseline = encode(D());
  render();
  toast(`Now working on “${copy.name}”. “${from.name}” stays as it is.`);
}
function openDesign(id) {
  if (id === ui.docId) return true;
  if (!leaveDesign()) return false;
  const item = find(lib, id);
  const design = designOf(item);
  if (!design) { libSay("That design is no longer in your list."); return false; }
  loadDesign(design, id);
  toast(`Opened “${item.name}”.${keptNote()}`);
  return true;
}
function newDesign() {
  if (!leaveDesign()) return false;
  loadDesign(blankDesign(), null);
  toast(`New design started.${keptNote()}`);
  return true;
}

// One small window asks for a name, for saving the open design or renaming a saved one.
let naming = null; // { id } to rename, {} to save the open design
function askName(what) {
  naming = what;
  const item = what.id ? find(lib, what.id) : null;
  if (what.id && !item) return;
  const f = $("#nameForm");
  $("#nameTitle").textContent = item ? "Rename this design" : "Save to My designs";
  $("#nameHelp").textContent = item ? "" : "Name it after the room it’s for. After this, your changes save by themselves.";
  $("#nameHelp").hidden = !!item;
  $("#nameOk").textContent = item ? "Rename" : "Save";
  f.name.value = item ? item.name : suggestName(lib, D());
  $("#nameDlg").showModal();
  f.name.select();
}
$("#nameForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = cleanName(e.target.name.value, "");
  if (!name || !naming) return;
  $("#nameDlg").close();
  if (naming.id) {
    const item = saveLib((l) => renameDesign(l, naming.id, name));
    libSay(item ? `Renamed to “${item.name}”.` : "That design is no longer in your list.");
  } else {
    const item = saveLib((l) => { const it = addDesign(l, D(), name); if (it) ui.docId = it.id; return it; });
    if (item) {
      viaLink = false; baseline = encode(D()); kept = null;
      record("save", { layout: layoutName(D()), total: totalPrice(D()), modules: lineItems(D()).filter(isModuleLine).length });
    }
    libSay(item ? `Saved as “${item.name}”. Your changes now save by themselves.` : `My designs is full (${MAX_DESIGNS}). Delete one to make room first.`);
  }
  naming = null;
  render();
  if ($("#libDlg").open) renderLib();
});

// The list itself.
const cart = new Set();     // the designs ticked for one request to Artisan
const thumbs = new Map();   // small pictures, by design, drawn when first needed
let libNote = "";           // what the last action in the list did
const libOpen = () => $("#libDlg").open;
function libSay(msg) {
  if (!libOpen()) return toast(msg);
  libNote = msg;
  announce(msg);
}
function openLib() {
  libNote = "";
  syncDoc();
  renderLib();
  if (!libOpen()) $("#libDlg").showModal();
}
function renderLib() { keepFocus(drawLib); }
function drawLib() {
  const cards = lib.items.map(cardOf);
  for (const id of [...cart]) if (!find(lib, id)) cart.delete(id);
  for (const h of [...thumbs.keys()]) if (!cards.some((c) => c.hash === h)) thumbs.delete(h);
  const missing = cards.filter((c) => !thumbs.has(c.hash));
  if (missing.length) {
    for (const c of missing) thumbs.set(c.hash, scene.thumbnail(c.design));
    scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // put the open design back on screen
  }
  const chosen = cartOf(lib, [...cart]);
  const n = chosen.cards.length;
  const unsaved = !ui.docId && lineItems(D()).length > 0;
  const when = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const row = (c) => {
    const now = c.id === ui.docId, name = esc(c.name);
    return `<li class="${now ? "now" : ""}">
      <input type="checkbox" data-pick="${c.id}" ${cart.has(c.id) ? "checked" : ""} ${c.modules ? "" : "disabled"} aria-label="Include ${name} in the request to Artisan" title="${c.modules ? "Include in the request to Artisan" : "Nothing in this closet yet"}">
      ${thumbs.get(c.hash) ? `<img src="${thumbs.get(c.hash)}" alt="" width="96" height="72">` : `<span class="lib-nopic"></span>`}
      <div class="lib-meta"><span class="lib-name"><b>${name}</b>${now ? `<span class="lib-tag">Open now</span>` : ""}</span>
        <i>${esc(c.layout)} · ${c.modules} module${c.modules === 1 ? "" : "s"} · saved ${when(c.updated)}</i></div>
      <em>${money(c.total)}</em>
      <div class="lib-acts">
        <button type="button" class="btn ghost sm" data-lib="open" data-id="${c.id}" ${now ? "disabled" : ""} aria-label="Open ${name}">Open</button>
        <button type="button" class="btn ghost sm" data-lib="rename" data-id="${c.id}" aria-label="Rename ${name}">Rename</button>
        <button type="button" class="btn ghost sm" data-lib="copy" data-id="${c.id}" aria-label="Duplicate ${name}">Duplicate</button>
        <button type="button" class="btn ghost sm danger" data-lib="del" data-id="${c.id}" aria-label="Delete ${name}">Delete</button>
      </div></li>`;
  };
  $("#libBody").innerHTML = `
    <p class="lib-intro">Save a closet for every room, then send the ones you want to Artisan as one request.</p>
    ${unsaved ? `<div class="lib-unsaved"><span>${viaLink ? "The shared closet on screen isn’t in your list." : "The closet you’re working on isn’t saved yet."}</span><button type="button" class="btn dark sm" data-lib="save">Save it</button></div>` : ""}
    ${cards.length ? `<ul class="lib">${cards.map(row).join("")}</ul>` : `<p class="lib-empty">No saved designs yet.${unsaved ? "" : " Add a cabinet to your closet, then save it here."}</p>`}
    <p class="lib-flash" ${libNote ? "" : "hidden"}>${esc(libNote)}</p>
    <div class="lib-foot">
      <p class="lib-sum">${n ? `<span>${n} closet${n === 1 ? "" : "s"} in this request</span><b>${money(chosen.total)}</b>` : `<span>${cards.length ? "Tick the closets you want to send together." : ""}</span>`}</p>
      <div class="dlg-actions">
        <button type="button" class="btn ghost" data-lib="new">New design</button>
        <button type="button" class="btn ghost" data-lib="close">Close</button>
        <button type="button" class="btn primary" data-lib="send" ${n ? "" : "disabled"}>${n > 1 ? `Send ${n} closets to Artisan` : "Send to Artisan"}</button>
      </div>
      <p class="lib-demo">Demo: this list is kept in this browser. With a real account it follows you to any device.</p>
    </div>`;
}
$("#libBody").addEventListener("change", (e) => {
  const id = e.target.dataset?.pick;
  if (!id) return;
  if (e.target.checked) cart.add(id); else cart.delete(id);
  libNote = "";
  renderLib();
});
$("#libBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-lib]");
  if (!b) return;
  const act = b.dataset.lib, id = b.dataset.id;
  const item = id ? find(lib, id) : null;
  libNote = "";
  if (act === "close") return $("#libDlg").close();
  if (act === "save") return askName({});
  if (act === "rename") return askName({ id });
  if (act === "send") return openSend([...cart]);
  if (act === "new") { if (newDesign()) $("#libDlg").close(); else renderLib(); return; }
  if (act === "open") { if (openDesign(id)) $("#libDlg").close(); else renderLib(); return; }
  if (act === "copy") {
    const copy = saveLib((l) => copyDesign(l, id));
    libSay(copy ? `Added “${copy.name}”.` : item ? `My designs is full (${MAX_DESIGNS}). Delete one to make room first.` : "That design is no longer in your list.");
  }
  let deletedAt = -1;
  if (act === "del" && item && confirm(`Delete “${item.name}”? This can’t be undone.`)) {
    const wasOpen = id === ui.docId;
    deletedAt = lib.items.indexOf(item);
    saveLib((l) => removeDesign(l, id));
    cart.delete(id);
    if (wasOpen) loadDesign(blankDesign(), null); // the editor doesn't keep a closet the customer just threw away
    libSay(`Deleted “${item.name}”.`);
  }
  render();
  renderLib();
  if (deletedAt >= 0) { // the keyboard moves to the next design's name button, never onto another Delete
    const rows = [...document.querySelectorAll(".lib li")];
    (rows[Math.min(deletedAt, rows.length - 1)]?.querySelector('[data-lib="rename"]') || $('#libBody [data-lib="close"]')).focus();
  }
});
$("#libBtn").addEventListener("click", openLib);

// ---- draw the room: corner by corner, on a grid ------------------------------------------
// The customer clicks corners (or types each wall's direction and length). Walls are always
// square to each other; closing the outline makes it the room (applyOutline in design.js).
const DIRS = { U: { name: "Up", arrow: "↑", v: [0, -1] }, R: { name: "Right", arrow: "→", v: [1, 0] }, D: { name: "Down", arrow: "↓", v: [0, 1] }, L: { name: "Left", arrow: "←", v: [-1, 0] } };
const SNAPS = [[12, "1 ft"], [6, '6"'], [1, '1"']];
const DRAW_VIEW = [-48, -36, 360, 240]; // the part of the floor on show at first, in inches
const draw = { pts: [], closed: null, hover: null, dir: "R", snap: 6, box: [...DRAW_VIEW], msg: "" };
const dirOf = (a, b) => (b[0] > a[0] ? "R" : b[0] < a[0] ? "L" : b[1] > a[1] ? "D" : "U");
const segLen = (a, b) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);

function openDraw() {
  Object.assign(draw, { pts: [], closed: null, hover: null, dir: "R", box: [...DRAW_VIEW], msg: "" });
  $("#drawDlg").showModal();
  renderDraw();
}
// Keep everything drawn on show, with room to carry on; the view only ever grows.
function fitDraw() {
  const all = draw.closed || draw.pts;
  if (!all.length) return;
  const pad = 60, [bx, bz, bw, bh] = draw.box;
  const x0 = Math.min(bx, ...all.map((p) => p[0] - pad)), z0 = Math.min(bz, ...all.map((p) => p[1] - pad));
  const x1 = Math.max(bx + bw, ...all.map((p) => p[0] + pad)), z1 = Math.max(bz + bh, ...all.map((p) => p[1] + pad));
  let w = x1 - x0, h = z1 - z0;
  if (w / h < 1.5) w = h * 1.5; else h = w / 1.5; // the drawing area is 3 wide by 2 high
  draw.box = [x0 - (w - (x1 - x0)) / 2, z0 - (h - (z1 - z0)) / 2, w, h];
}
// Where a click at floor position (x, z) puts the next corner: square to the last wall, on the
// snap grid, and in line with an earlier corner when it is close to one.
function drawTarget(x, z) {
  const g = draw.snap, grid = (v) => Math.round(v / g) * g;
  if (!draw.pts.length) return [grid(x), grid(z)];
  const last = draw.pts[draw.pts.length - 1];
  const tol = draw.box[2] / 55; // about a dozen pixels
  const near = (v, axis) => {
    let best = grid(v);
    for (const p of draw.pts) if (Math.abs(p[axis] - v) < tol && Math.abs(p[axis] - v) < Math.abs(best - v) + tol / 2) best = p[axis];
    return best;
  };
  return Math.abs(x - last[0]) >= Math.abs(z - last[1]) ? [near(x, 0), last[1]] : [last[0], near(z, 1)];
}
// Why a wall to `p` can't be added, or "" when it can. `base` is the corners it would follow.
function drawRefusal(base, p) {
  const last = base[base.length - 1];
  const len = segLen(last, p);
  if (len < MIN_WALL) return `A wall has to be at least ${MIN_WALL}" long.`;
  if (len > LIMITS.wall[1]) return `A wall can be ${LIMITS.wall[1]}" at most.`;
  if (base.length >= LIMITS.shapeWalls) return `That is the most walls a room can have (${LIMITS.shapeWalls}).`;
  if (wallCrosses(base, p)) return "That wall would cross one you already drew.";
  return "";
}
// Add a corner. A wall that carries straight on from the last one just makes that wall longer.
function drawAddPoint(p) {
  if (draw.closed) return false;
  if (!draw.pts.length) { draw.pts.push(p); draw.msg = "First corner placed. Now the next one."; return true; }
  const n = draw.pts.length, last = draw.pts[n - 1], prev = draw.pts[n - 2];
  if (p[0] === last[0] && p[1] === last[1]) return false;
  const straight = prev && dirOf(prev, last) === dirOf(last, p);
  const back = prev && ((prev[0] === last[0] && last[0] === p[0]) || (prev[1] === last[1] && last[1] === p[1])) && !straight;
  if (back) { draw.msg = "That goes back over the last wall. Use Undo to shorten it."; return false; }
  const base = straight ? draw.pts.slice(0, -1) : draw.pts;
  const why = drawRefusal(base, p);
  if (why) { draw.msg = why; return false; }
  if (straight) draw.pts[n - 1] = p; else draw.pts.push(p);
  draw.dir = { R: "D", D: "L", L: "U", U: "R" }[dirOf(draw.pts[draw.pts.length - 2], p)]; // most rooms turn right next
  draw.msg = `Wall ${draw.pts.length - 1}: ${fmtIn(segLen(draw.pts[draw.pts.length - 2], p))}.`;
  fitDraw();
  return true;
}
function drawShut() {
  if (draw.closed) return;
  const out = closeOutline(draw.pts);
  if (!out) { draw.msg = draw.pts.length < 3 ? "Place at least three corners first." : "Those corners don’t close into a room. Undo the last one, or add a wall that leads back to the start."; return; }
  draw.closed = out;
  draw.hover = null;
  draw.msg = `Room closed: ${out.length} walls. Use it, or Undo to keep drawing.`;
  fitDraw();
}
function renderDraw() {
  const svg = $("#drawSvg");
  const [bx, bz, bw, bh] = draw.box;
  const px = bw / (svg.clientWidth || 640); // inches per screen pixel
  const fs = 12.5 * px;
  const label = (a, b, cls = "") => {
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, horiz = a[1] === b[1];
    const text = `${+segLen(a, b).toFixed(2)}"`;
    const w = text.length * fs * 0.62 + fs * 0.7;
    const tx = horiz ? mx : mx + w / 2 + 5 * px, tz = horiz ? mz - 11 * px : mz;
    return `<g class="dlab ${cls}"><rect x="${tx - w / 2}" y="${tz - fs * 0.75}" width="${w}" height="${fs * 1.5}" rx="${fs * 0.3}"/><text x="${tx}" y="${tz}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${text}</text></g>`;
  };
  const pts = draw.closed || draw.pts;
  const n = pts.length;
  const segs = [];
  for (let i = 0; i + 1 < n; i++) segs.push([pts[i], pts[i + 1]]);
  if (draw.closed) segs.push([pts[n - 1], pts[0]]);
  const hv = !draw.closed && draw.hover;
  const last = draw.pts[draw.pts.length - 1];
  const first = draw.pts[0];
  const gx0 = Math.floor(bx / 12) * 12, gz0 = Math.floor(bz / 12) * 12;
  svg.setAttribute("viewBox", draw.box.join(" "));
  svg.innerHTML = `
    <defs><pattern id="drawGrid" width="12" height="12" patternUnits="userSpaceOnUse" x="${gx0}" y="${gz0}"><path d="M12 0H0V12" class="dgrid"/></pattern>
      <pattern id="drawGrid5" width="60" height="60" patternUnits="userSpaceOnUse" x="${Math.floor(bx / 60) * 60}" y="${Math.floor(bz / 60) * 60}"><path d="M60 0H0V60" class="dgrid five"/></pattern></defs>
    <rect x="${bx}" y="${bz}" width="${bw}" height="${bh}" fill="url(#drawGrid)"/><rect x="${bx}" y="${bz}" width="${bw}" height="${bh}" fill="url(#drawGrid5)"/>
    ${draw.closed ? `<polygon class="droom" points="${pts.map((p) => p.join(",")).join(" ")}"/>` : ""}
    ${segs.map(([a, b]) => `<line class="dwall" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`).join("")}
    ${hv && last && !hv.close ? `<line class="dwall next ${hv.bad ? "bad" : ""}" x1="${last[0]}" y1="${last[1]}" x2="${hv.p[0]}" y2="${hv.p[1]}"/>` : ""}
    ${hv && hv.close ? `<line class="dwall next" x1="${last[0]}" y1="${last[1]}" x2="${first[0]}" y2="${first[1]}" stroke-dasharray="${6 * px} ${5 * px}"/>` : ""}
    ${segs.map(([a, b]) => label(a, b)).join("")}
    ${hv && last && !hv.close && segLen(last, hv.p) > 0 ? label(last, hv.p, hv.bad ? "next bad" : "next") : ""}
    ${draw.closed ? "" : draw.pts.map((p, i) => `<circle class="dpt ${i === 0 ? "first" : ""} ${i === 0 && hv?.close ? "hit" : ""}" cx="${p[0]}" cy="${p[1]}" r="${(i === 0 ? 6 : 4) * px}"/>`).join("")}
    ${hv && !hv.close && !last ? `<circle class="dpt ghost" cx="${hv.p[0]}" cy="${hv.p[1]}" r="${5 * px}"/>` : ""}
    <text class="dscale" x="${bx + 8 * px}" y="${bz + bh - 8 * px}" font-size="${fs}">Each square is 1 ft</text>`;
  svg.setAttribute("aria-label", draw.closed ? `A closed room with ${n} walls.` : n ? `${n} corner${n === 1 ? "" : "s"} placed. The room is not closed yet.` : "Empty drawing area. Click to place the first corner.");
  // the wall list, in words
  const rows = segs.map(([a, b], i) => `<li>${draw.closed ? "" : `${DIRS[dirOf(a, b)].name} `}<b>${fmtIn(segLen(a, b))}</b></li>`);
  $("#drawList").innerHTML = rows.join("") || `<li class="none">None yet.</li>`;
  $("#drawDirs").innerHTML = Object.entries(DIRS).map(([k, v]) => `<button type="button" class="chip ${draw.dir === k ? "on" : ""}" data-dir="${k}" aria-pressed="${draw.dir === k}"><span aria-hidden="true">${v.arrow}</span> ${v.name}</button>`).join("");
  $("#drawSnap").innerHTML = `<span>Corners snap to</span>${SNAPS.map(([v, name]) => `<button type="button" class="chip ${draw.snap === v ? "on" : ""}" data-snap="${v}" aria-pressed="${draw.snap === v}">${name}</button>`).join("")}`;
  $("#drawTypeTitle").textContent = n && !draw.closed ? "Or type the next wall" : "Or type a wall";
  $("#drawAdd").disabled = !!draw.closed;
  $("#drawUndo").disabled = !draw.pts.length;
  $("#drawClear").disabled = !draw.pts.length;
  $("#drawShut").disabled = !!draw.closed || draw.pts.length < 3;
  $("#drawUse").disabled = !draw.closed;
  const msg = $("#drawMsg");
  if (msg.textContent !== draw.msg) msg.textContent = draw.msg;
}
const drawAt = (e) => {
  const svg = $("#drawSvg"), m = svg.getScreenCTM();
  if (!m) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  return [p.x, p.y];
};
// What a pointer at this spot would do: close the room, or place a corner (maybe not allowed).
function drawHover(e) {
  const at = drawAt(e);
  if (!at || draw.closed) return null;
  const first = draw.pts[0];
  const reach = draw.box[2] / 45;
  if (draw.pts.length >= 3 && Math.hypot(at[0] - first[0], at[1] - first[1]) < reach) return { close: true };
  const p = drawTarget(at[0], at[1]);
  if (!draw.pts.length) return { p };
  const n = draw.pts.length, last = draw.pts[n - 1], prev = draw.pts[n - 2];
  const straight = prev && dirOf(prev, last) === dirOf(last, p);
  return { p, bad: segLen(last, p) > 0 && !!drawRefusal(straight ? draw.pts.slice(0, -1) : draw.pts, p) };
}
$("#drawSvg").addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { draw.hover = drawHover(e); renderDraw(); } });
$("#drawSvg").addEventListener("pointerleave", () => { draw.hover = null; renderDraw(); });
$("#drawSvg").addEventListener("click", (e) => {
  const h = drawHover(e);
  if (!h) return;
  if (h.close) drawShut(); else drawAddPoint(h.p);
  draw.hover = null;
  renderDraw();
});
$("#drawDlg").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.dir) draw.dir = b.dataset.dir;
  else if (b.dataset.snap) draw.snap = +b.dataset.snap;
  else if (b.id === "drawUndo") {
    if (draw.closed) { draw.closed = null; draw.msg = "The room is open again."; }
    else { draw.pts.pop(); draw.msg = draw.pts.length ? "Last corner removed." : ""; }
  } else if (b.id === "drawClear") Object.assign(draw, { pts: [], closed: null, hover: null, box: [...DRAW_VIEW], msg: "" });
  else if (b.id === "drawShut") drawShut();
  else if (b.id === "drawUse") {
    if (!draw.closed) return;
    const hadCabinets = lineItems(D()).length > 0;
    if (!applyOutline(D(), draw.closed)) { draw.msg = "That outline can’t be used as a room."; return renderDraw(); }
    $("#drawDlg").close();
    ui.selected = null;
    ui.wall = walls()[0];
    ui.m2 = {}; ui.m2pend = null; ui.vb = {};
    commit({ room: true });
    record("draw", { walls: draw.closed.length });
    return toast(`Your room is drawn: ${draw.closed.length} walls.${hadCabinets ? " Undo brings back the old room and its cabinets." : " Tick the walls that get cabinets, and move the door if it’s in the wrong place."}`);
  } else return;
  keepFocusIn("#drawDlg", renderDraw);
});
// Typing a wall: a direction and a length, from the last corner (the first wall starts the room).
$("#drawForm").addEventListener("submit", (e) => {
  e.preventDefault();
  if (draw.closed) return;
  const len = Math.round((+e.target.len.value || 0) * 4) / 4;
  const started = draw.pts.length > 0;
  if (!started) draw.pts.push([0, 0]);
  const last = draw.pts[draw.pts.length - 1], v = DIRS[draw.dir].v;
  if (!drawAddPoint([last[0] + v[0] * len, last[1] + v[1] * len]) && !started) draw.pts.pop();
  keepFocusIn("#drawDlg", renderDraw);
});
// Redraw part of a window without losing the keyboard: the same button gets the focus back.
function keepFocusIn(sel, drawFn) {
  const el = document.activeElement;
  const key = el && $(sel).contains(el) ? (el.id ? `#${el.id}` : el.dataset.dir ? `[data-dir="${el.dataset.dir}"]` : el.dataset.snap ? `[data-snap="${el.dataset.snap}"]` : el.name ? `[name="${el.name}"]` : null) : null;
  drawFn();
  if (!key) return;
  const again = $(`${sel} ${key}`);
  if (again && !again.disabled) again.focus();
  else if (again) (["#drawUse", "#drawShut", "#drawAdd"].map((s) => $(s)).find((b) => b && !b.disabled) || $(`${sel} [data-close]`)).focus();
}

// Someone else signs in (or this person signs out): the list and the open design are theirs, not the next person's.
function switchOwner(user) {
  const next = user?.email || null;
  if ((next || "").toLowerCase() === (owner || "").toLowerCase()) return;
  const hadDoc = !!ui.docId;
  leaveDesign();
  const wasSaved = hadDoc || !!ui.docId;
  owner = next;
  memLib = null; libWarned = false;
  cart.clear(); thumbs.clear();
  ui.docId = null;
  lib = loadLibrary(owner);
  const item = find(lib, lib.current), design = designOf(item);
  if (design) loadDesign(design, item.id);
  else if (wasSaved) loadDesign(defaultDesign(), null);
  else render();
}
function icon(look, w) {
  return `<svg viewBox="-2 -6 ${w + 4} ${HEIGHT + 10}" class="mini">${drawModule(0, w, look, "", false)}</svg>`;
}
const inchesLabel = (n) => `${n}" <span>${Math.floor(n / 12)}' ${+(n % 12).toFixed(2)}"</span>`;

// ---- panel: step 1, space -------------------------------------------------------
const PRESET_ICONS = {
  reach: `<path d="M6 8h36v6H6z"/>`,
  Lleft: `<path d="M6 8h36v6H12v26H6z"/>`,
  Lright: `<path d="M6 8h36v32h-6V14H6z"/>`,
  U: `<path d="M6 8h36v32h-6V14H12v26H6z"/>`,
  galley: `<path d="M6 8h6v32H6zM36 8h6v32h-6z"/>`,
  single: `<path d="M6 8h36v6H6z"/><path d="M20 40h8" class="door"/>`,
};
const roomText = (d) => (isCustom(d)
  ? `Custom room, ${d.shape.ids.length} walls, ${fmtIn(shapeBox(d).W)} × ${fmtIn(shapeBox(d).D)} overall`
  : `${fmtIn(d.walls.back.width)} wide${isWalk(d) ? ` × ${fmtIn(roomDepth(d))} deep` : ""}`);
const num = (attrs, v, unit = "in") => `<span class="inch"><input type="number" ${attrs} value="${v}"> ${unit}</span>`;
const ftIn = (n) => `${Math.floor(n / 12)}' ${+(n % 12).toFixed(2)}"`;

// Custom room: start shapes, then each wall with its length, cabinets on or off, and a
// button that adds a jog. Walls can also be dragged on the floor plan.
function customRoomHtml(d) {
  const shapes = Object.entries(ROOM_SHAPES).map(([k, v]) =>
    `<button class="btn ghost sm shape-btn" data-shape="${k}"><svg viewBox="0 0 48 44"><path d="${SHAPE_ICONS[k]}"/></svg>${v.name}</button>`).join("");
  const rows = shapeWalls(d).map((w) => `<div class="wrow">
      <label class="check"><input type="checkbox" data-cab="${w.k}" ${d.cab[w.k] ? "checked" : ""}> <b>${WALL_NAMES[w.k]}</b></label>
      ${num(`min="${6}" max="600" step="0.25" data-wlen="${w.i}" aria-label="${WALL_NAMES[w.k]} length, inches"`, +w.len.toFixed(2))}
      <button class="icon-btn" data-split="${w.i}" title="Add a 12&quot; jog in the middle of ${WALL_NAMES[w.k].toLowerCase()}">⌐</button>
    </div>`).join("");
  return `<div class="custom-room">
      <button class="btn dark full draw-open" id="drawBtn"><svg viewBox="0 0 24 24" class="ico"><path d="M4 20l1-5L16 4l4 4L9 19z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>Draw the walls yourself</button>
      <div class="shape-row"><span>Or start from</span>${shapes}</div>
      <div class="wrows"><div class="wrow head"><span>Wall · cabinets</span><span>Length</span><span>Jog</span></div>${rows}</div>
      <p class="tiny">Tick the walls that get cabinets. Drag a wall on the floor plan to move it, or type its length; the walls next to it stretch to match.</p>
    </div>`;
}

function renderSpace() {
  const d = D();
  const walk = isWalk(d);
  const pk = presetKey(d);
  const custom = isCustom(d);
  const presetBtns = Object.entries(PRESETS).map(([k, v]) => `
    <button class="layout ${pk === k ? "on" : ""}" data-preset="${k}">
      <svg viewBox="0 0 48 44"><rect x="2" y="4" width="44" height="38" rx="2" class="room"/>${PRESET_ICONS[k]}</svg>
      <span>${v.name}</span></button>`).join("") + `
    <button class="layout wide-tile ${custom ? "on" : ""}" data-preset="custom">
      <svg viewBox="0 0 48 44"><path d="M6 18h12V6h24v32H6z" class="outline"/><path d="M18 6v12H6" class="jog"/></svg>
      <span>Custom room<small>draw the walls, or pick a shape</small></span></button>`;
  const cabChecks = custom ? "" : walk ? `<div class="cabwalls"><span>Cabinets on</span>${SIDES.map((k) =>
    `<label class="check"><input type="checkbox" data-cab="${k}" ${d.cab[k] ? "checked" : ""}> ${WALL_NAMES[k].replace(" wall", "")}</label>`).join("")}</div>` : "";
  const sizeInputs = `
    ${custom ? "" : `<label class="field"><span>${walk ? "Room width (back wall)" : "Closet width"}</span>
      ${num(`min="24" max="400" step="0.25" data-roomw`, d.walls.back.width)}<small>${ftIn(d.walls.back.width)}</small></label>`}
    ${walk ? `<label class="field"><span>Room depth (side walls)</span>
      ${num(`min="36" max="400" step="0.25" data-roomd`, d.walls.left.width)}<small>${ftIn(d.walls.left.width)}</small></label>` : ""}
    <label class="field"><span>Ceiling height</span>
      ${num(`min="${CEILING.min}" max="${CEILING.max}" step="0.25" data-ceiling`, d.ceiling)}<small>${d.ceiling < cabinetTop(d) ? `<b class="bad">Under the ${cabinetTop(d)}" cabinets${d.crown ? " with crown" : ""}</b>` : ftIn(d.ceiling)}</small></label>
    ${pro() ? `<label class="field"><span>Wall thickness</span>
      ${num(`min="${WALL_T.min}" max="${WALL_T.max}" step="0.25" data-wallthick`, d.wallT)}<small>Drywall over 2×4 studs is about 4.5"</small></label>` : ""}`;
  const depthInputs = walls().map((k) => {
    const dep = wallDepth(d, k);
    return `<label class="field"><span>${WALL_NAMES[k]} cabinet depth</span>
        <select data-walldepth="${k}">
          ${dep === "mixed" ? `<option value="" selected disabled>Mixed</option>` : ""}
          ${Object.entries(DEPTHS).map(([dk, v]) => `<option value="${dk}" ${dep === dk ? "selected" : ""}>${v.label}</option>`).join("")}
        </select></label>`;
  }).join("");
  const cornerInputs = walk && d.cab.back ? ["left", "right"].filter((s) => d.cab[s]).map((side) => {
    const c = d.corners[side];
    const opts = [`<option value="">No corner module</option>`, ...CORNERS.flatMap((cc) =>
      CORNER_INTERIORS.filter((i) => !i.only || i.only === cc.code).map((i) =>
        `<option value="${cc.code}|${i.id}" ${c && c.code === cc.code && c.interior === i.id ? "selected" : ""}>${cc.code} · ${cc.size}" ${DEPTHS[cc.depth].label} · ${i.name}</option>`))].join("");
    return `<label class="field wide"><span>${side === "left" ? "Back-left" : "Back-right"} corner</span><select data-corner="${side}">${opts}</select></label>`;
  }).join("") : "";

  // windows and doors
  const openWalls = custom ? d.shape.ids : walk ? ["back", "left", "right", "front"] : ["back"];
  const openRows = d.openings.map((o, i) => {
    if (!openWalls.includes(o.wall)) return "";
    const along = custom ? "From wall start" : o.wall === "left" || o.wall === "right" ? "From back" : "From left";
    return `<div class="orow" data-oi="${i}">
      <div class="orow-h"><b>${o.kind === "window" ? "Window" : "Door"}</b>
        <select data-o="wall">${openWalls.map((k) => `<option value="${k}" ${o.wall === k ? "selected" : ""}>${WALL_NAMES[k]}</option>`).join("")}</select>
        <button class="icon-btn del" data-delopen="${i}" title="Remove">×</button></div>
      <div class="orow-f">
        <label>${along}${num(`step="0.25" min="0" data-o="at"`, o.at)}</label>
        <label>Width${num(`step="0.25" min="12" data-o="w"`, o.w)}</label>
        <label>Height${num(`step="0.25" min="12" data-o="h"`, o.h)}</label>
        ${o.kind === "window" ? `<label>Sill${num(`step="0.25" min="0" data-o="sill"`, o.sill)}</label>`
          : `<label>Swings<select data-o="swing"><option value="in" ${o.swing !== "out" ? "selected" : ""}>Into the closet</option><option value="out" ${o.swing === "out" ? "selected" : ""}>Out / sliding</option></select></label>`}
      </div></div>`;
  }).join("");
  const obRows = d.obstacles.map((b, i) => `<div class="orow" data-bi="${i}">
      <div class="orow-h"><b>${b.kind === "column" ? "Column" : "Soffit / beam"}</b><button class="icon-btn del" data-delob="${i}" title="Remove">×</button></div>
      <div class="orow-f">
        <label>From left${num(`step="0.25" min="0" data-b="x"`, b.x)}</label>
        <label>From back${num(`step="0.25" min="0" data-b="z"`, b.z)}</label>
        <label>Width${num(`step="0.25" min="1" data-b="w"`, b.w)}</label>
        <label>Depth${num(`step="0.25" min="1" data-b="d"`, b.d)}</label>
        ${b.kind === "soffit" ? `<label>Bottom at${num(`step="0.25" min="40" data-b="bottom"`, b.bottom)}</label>` : ""}
      </div></div>`).join("");
  const sl = d.slope;
  const slopeWalls = walk ? SIDES : SIDES;
  const slopeRow = custom || !(pro() || sl) ? "" : `<div class="orow">
      <div class="orow-h"><b>Sloped ceiling</b>
        <select data-slope="wall"><option value="">None</option>${slopeWalls.map((k) => `<option value="${k}" ${sl?.wall === k ? "selected" : ""}>Comes down to the ${WALL_NAMES[k].toLowerCase()}</option>`).join("")}</select></div>
      ${sl ? `<div class="orow-f">
        <label>Height at that wall${num(`step="0.25" min="24" data-slope="knee"`, sl.knee)}</label>
        <label>Slope width${num(`step="0.25" min="6" data-slope="run"`, sl.run)}</label>
      </div><p class="tiny">Attic rooms: the ceiling rises from the low wall to full height over the slope width.</p>` : ""}
    </div>`;
  const nRoom = d.openings.filter((o) => openWalls.includes(o.wall)).length + d.obstacles.length + (sl ? 1 : 0);
  return `
    <section class="step"><h2><b>1</b>Your space</h2>
      <div class="layouts six">${presetBtns}</div>
      ${cabChecks}
      ${custom ? customRoomHtml(d) : ""}
      <div class="fields">${sizeInputs}${depthInputs}${cornerInputs}</div>
      <details class="roomx" ${ui.roomOpen ? "open" : ""}><summary>${pro() ? `Windows, doors, columns${custom ? "" : " and slopes"}` : "Windows and doors"}${nRoom ? ` <em>${nRoom}</em>` : ""}</summary>
        <p class="tiny">Cabinets can’t go over a window (unless its sill is above ${cabinetTop(d)}"${d.crown ? ", the cabinets with crown" : ""}), a door or its swing, a column, a low soffit, or a sloped ceiling under ${cabinetTop(d)}".</p>
        ${openRows}${obRows}${slopeRow}
        <div class="add-room">
          <button class="btn ghost sm" data-addopen="window">+ Window</button>
          <button class="btn ghost sm" data-addopen="door">+ Door</button>
          ${pro() ? `<button class="btn ghost sm" data-addob="column">+ Column</button>
          <button class="btn ghost sm" data-addob="soffit">+ Soffit</button>` : ""}
        </div>
      </details>
      <p class="hint">Artisan closets are ${HEIGHT}" tall. Measure each wall from corner to corner.${custom ? " Walls are numbered clockwise, seen from above." : ""}</p>
      <h3>Room look <small>pictures only</small></h3>
      <div class="swatches" aria-label="Wall color">${Object.entries(ROOM_WALLS).map(([k, v]) =>
        `<button class="swatch ${d.room.wall === k ? "on" : ""}" data-wallcolor="${k}" title="${v.name} walls"><i style="background:${v.color}"></i><span>${v.name}</span></button>`).join("")}</div>
      <div class="swatches" aria-label="Floor">${Object.entries(ROOM_FLOORS).map(([k, v]) =>
        `<button class="swatch ${d.room.floor === k ? "on" : ""}" data-floor="${k}" title="${v.name} floor"><i class="${v.grain ? "grain" : "pile"}" style="background-color:${v.color}"></i><span>${v.name}</span></button>`).join("")}</div>
      <label class="check"><input type="checkbox" data-decor ${d.room.decor ? "checked" : ""}> Show folded clothes, baskets and a rug</label>
    </section>`;
}

// ---- panel: step 2, modules ---------------------------------------------------------
function renderModules() {
  const d = D();
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  const geo = wallGeometry(d);
  const g = geo[ui.wall];
  const tabs = walls().map((k) => {
    const gg = geo[k];
    return `<button class="tab ${ui.wall === k ? "on" : ""}" data-wall="${k}">${WALL_NAMES[k]}<small class="${gg.free < 0 ? "bad" : ""}">${gg.free}" free</small></button>`;
  }).join("");
  const depthBtns = Object.entries(DEPTHS).map(([k, v]) => `<button class="seg ${ui.depth === k ? "on" : ""}" data-depth="${k}">${v.label}</button>`).join("");
  const available = STYLES.filter((s) => s.depths.includes(ui.depth));
  const custom = ui.style === "custom", filler = ui.style === "filler", corner = ui.style === "corner";
  if (!custom && !filler && !corner && !available.find((s) => s.id === ui.style)) ui.style = available[0].id;
  // Corner units sit where the back wall meets a side wall that also has cabinets.
  const cornerSides = isWalk(d) && d.cab.back ? ["left", "right"].filter((k) => d.cab[k]) : [];
  const cn = ui.corner;
  if (cornerSides.length && !cornerSides.includes(cn.side)) cn.side = cornerSides[0];
  if (!CORNER_INTERIORS.some((i) => i.id === cn.interior && (!i.only || i.only === cn.code))) cn.interior = CORNER_INTERIORS[0].id;
  const cornerName = (k) => (k === "left" ? "back-left" : "back-right");
  const cornerNow = cornerSides.includes(cn.side) ? d.corners[cn.side] : null;
  const cornerPick = !cornerSides.length
    ? `<p class="hint corner-hint">A corner unit goes where the back wall meets a side wall. ${isCustom(d) ? "Custom rooms don’t take corner units yet." : "Pick a walk-in layout above with cabinets on the back and on a side wall, then come back here."}</p>`
    : `<h3>Which corner</h3><div class="segs" aria-label="Which corner">${cornerSides.map((k) => `<button class="seg ${cn.side === k ? "on" : ""}" data-cside="${k}">${k === "left" ? "Back-left" : "Back-right"}${d.corners[k] ? " ✓" : ""}</button>`).join("")}</div>
      <h3>Size</h3><div class="chips">${CORNERS.map((c) => `<button class="chip ${cn.code === c.code ? "on" : ""}" data-ccode="${c.code}" title="${c.code}: ${c.size}&quot; along each wall, ${DEPTHS[c.depth].label}">${c.size}" · ${DEPTHS[c.depth].label}</button>`).join("")}</div>
      <h3>Inside</h3><div class="chips">${CORNER_INTERIORS.filter((i) => !i.only || i.only === cn.code).map((i) => `<button class="chip ${cn.interior === i.id ? "on" : ""}" data-cint="${i.id}">${esc(i.name.replace(/^Corner (with )?/, "").replace(/^./, (ch) => ch.toUpperCase()))}</button>`).join("")}</div>
      <p class="hint">It takes ${cornerByCode[cn.code].size}" of the back wall and ${cornerByCode[cn.code].size}" of the ${cn.side} wall, so the cabinets there need to leave that much room.</p>`;
  // One compact grid, in the catalog's group order, then "build your own" and the filler strip.
  const styleCards = `<div class="cards" aria-label="Cabinet type">${GROUPS.flatMap((grp) => available.filter((s) => s.group === grp)).map((s) => `
      <button class="card ${ui.style === s.id ? "on" : ""}" data-style="${s.id}" aria-haspopup="dialog" aria-expanded="${ui.fly && ui.style === s.id}">
        ${icon(s.look(), 24)}<span>${esc(s.name)}</span></button>`).join("")}
      <button class="card ${custom ? "on" : ""}" data-style="custom" aria-haspopup="dialog" aria-expanded="${ui.fly && custom}">
        ${icon({ shelves: [52, 70], rods: [43], drawers: false }, 24)}<span>Build your own</span></button>
      <button class="card ${corner ? "on" : ""}" data-style="corner" aria-haspopup="dialog" aria-expanded="${ui.fly && corner}">
        <svg viewBox="0 0 40 64" class="mini corner-ico"><path d="M5 12h30v14H19v26H5z"/><path d="M19 26L5 12" class="thin"/></svg><span>Corner unit</span></button>
      ${pro() || filler ? `<button class="card ${filler ? "on" : ""}" data-style="filler" aria-haspopup="dialog" aria-expanded="${ui.fly && filler}">
        ${icon({ filler: true }, 5)}<span>Filler strip</span></button>` : ""}</div>`;
  const widths = custom ? WIDTHS : filler || corner ? [] : allowedWidths(ui.style, ui.depth);
  if (!filler && !corner && !widths.includes(ui.width)) ui.width = widths.find((w) => w <= g.free) || widths[widths.length - 1];
  const fw = clampFiller(ui.fillerW);
  const gapFits = g.free >= FILLER_MIN && g.free <= FILLER_MAX;
  const fillerPick = `<div class="chips">${gapFits ? `<button class="chip ${fw === g.free ? "on" : ""}" data-fw="${g.free}" title="Exactly the space left on this wall">Fit the ${g.free}" gap</button>` : ""}${
      [1, 1.5, 2, 3, 4, 6].filter((w) => !(gapFits && w === g.free)).map((w) => `<button class="chip ${fw === w ? "on" : ""} ${w > g.free + 0.001 ? "nofit" : ""}" data-fw="${w}" ${w > g.free + 0.001 ? `title="Wider than the ${g.free}&quot; left on this wall" aria-label="${w} inches, wider than the space left"` : ""}>${w}"</button>`).join("")}
      <label class="fw any">or ${num(`min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" data-fwpick aria-label="Filler width, inches"`, fw)}</label></div>
    <div class="segs filler-side" aria-label="Where the filler goes"><button class="seg ${ui.fillerSide === "L" ? "on" : ""}" data-fside="L">At the ${ends(ui.wall).lo} end</button><button class="seg ${ui.fillerSide === "R" ? "on" : ""}" data-fside="R">At the ${ends(ui.wall).hi} end</button></div>`;
  const widthChips = filler || corner ? "" : WIDTHS.map((w) => {
    const ok = widths.includes(w);
    const fits = w <= g.free + 0.001;
    return `<button class="chip ${ui.width === w ? "on" : ""} ${ok && !fits ? "nofit" : ""}" data-width="${w}" ${ok ? "" : "disabled"} ${ok && !fits ? `title="Wider than the ${g.free}&quot; left on this wall" aria-label="${w} inches, wider than the space left"` : ""}>${w}"</button>`;
  }).join("");
  const preview = custom ? { code: customCode(ui.width, ui.depth), price: null }
    : corner ? cornerInfo({ code: cn.code, interior: cn.interior })
    : moduleInfo({ style: ui.style, w: filler ? fw : ui.width, depth: ui.depth, hinge: "L" });
  const fill = custom || filler || corner ? [] : fillWidths(Math.max(0, g.free), widths);
  const sameCorner = cornerNow && cornerNow.code === cn.code && cornerNow.interior === cn.interior;
  const addLabel = custom ? "Add and design"
    : corner ? (cornerNow ? "Change this corner" : `Add to the ${cornerName(cn.side)} corner`)
    : `Add to ${WALL_NAMES[ui.wall].toLowerCase()}`;
  const fillLeft = +(g.free - fill.reduce((a, w) => a + w, 0)).toFixed(2);
  const fillFill = fillerPlan(fillLeft) || [];
  const gapFill = gapFillers(d, ui.wall);
  const fillerBtn = gapFill.length
    ? `<button class="btn ghost full filler-btn" id="fillerBtn">${gapFill.length === 1
        ? `Close the ${gapFill[0].w}" gap with a filler`
        : `Close the gaps with ${gapFill.length} fillers: ${gapFill.map((f) => `${f.w}"`).join(", ")}`}</button>`
    : "";
  const clash = clashSet(d);
  // The same options as the right-click menu, for the keyboard and for touch.
  const moreBtn = `<button class="mini-btn" data-act="more" aria-haspopup="dialog" title="More options: depth, fillers, move to another wall">More…</button>`;
  const list = d.walls[ui.wall].modules.map((m, i) => {
    const info = moduleInfo(m);
    const bad = clash.has(`${ui.wall}:${i}`) ? " clash" : "";
    const st = styleById[m.style];
    const sel = picked(ui.selected, ui.wall, i);
    if (st.filler) {
      return `<li class="${sel ? "sel" : ""} filler-row${bad}" data-index="${i}">
      ${icon(info.look, Math.max(m.w, 3))}
      <div class="meta"><b>${info.code}</b><span>Filler strip · ${money(info.price)}</span>
        <div class="row-ctl">${pro() ? `<label class="fw">Width <input type="number" min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" value="${m.w}" data-act="fwidth"> in</label>` : ""}${moreBtn}</div></div>
      <div class="order">
        <button class="icon-btn" data-act="left" title="${ends(ui.wall).moveLo.slice(2)}" ${i === 0 ? "disabled" : ""}>‹</button>
        <button class="icon-btn" data-act="right" title="${ends(ui.wall).moveHi.slice(0, -2)}" ${i === d.walls[ui.wall].modules.length - 1 ? "disabled" : ""}>›</button>
        <button class="icon-btn del" data-act="remove" title="Remove">×</button>
      </div></li>`;
    }
    const widthOpts = (m.custom ? WIDTHS : st.widths.filter((w) => st.depths.includes(m.depth))).map((w) => `<option ${w === m.w ? "selected" : ""}>${w}</option>`).join("");
    const styleOpts = (m.custom ? `<option value="" selected>Custom interior</option>` : "") +
      STYLES.filter((s) => s.depths.includes(m.depth) && s.widths.includes(m.w)).map((s) => `<option value="${s.id}" ${!m.custom && s.id === m.style ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const hasDoors = m.custom ? m.custom.doors : st.hinged;
    const hinge = hasDoors && m.w <= 24 ? `<button class="mini-btn" data-act="hinge" title="Door hinge side">Hinge ${m.hinge === "R" ? "right" : "left"}</button>` : "";
    return `<li class="${sel ? "sel" : ""}${bad}" data-index="${i}">
      ${icon(info.look, m.w)}
      <div class="meta"><b>${info.code}${bad ? ` <em class="clash-tag">⚠ Overlaps</em>` : ""}</b><span>${esc(info.name)} · ${money(info.price)}</span>
        <div class="row-ctl">
          <select data-act="style">${styleOpts}</select>
          <select data-act="width" title="Width">${widthOpts}</select>${hinge}
          <button class="mini-btn" data-act="interior" title="Choose shelves, rods, drawers and doors">Interior…</button>
          <button class="mini-btn" data-act="dup" title="Duplicate: add a copy next to it, same interior (D)">Duplicate</button>${moreBtn}
        </div></div>
      <div class="order">
        <button class="icon-btn" data-act="left" title="${ends(ui.wall).moveLo.slice(2)}" ${i === 0 ? "disabled" : ""}>‹</button>
        <button class="icon-btn" data-act="right" title="${ends(ui.wall).moveHi.slice(0, -2)}" ${i === d.walls[ui.wall].modules.length - 1 ? "disabled" : ""}>›</button>
        <button class="icon-btn del" data-act="remove" title="Remove">×</button>
      </div></li>`;
  }).join("");
  flyParts = { custom, filler, corner, fw, cn, depthBtns, widthChips, fillerPick, cornerPick, preview, addLabel,
    addOff: corner && (!cornerSides.length || sameCorner), cornerOk: cornerSides.length > 0 };
  // whole-wall shortcuts: copy this wall onto the one opposite, or turn its run around
  const n = d.walls[ui.wall].modules.length;
  const opp = mirrorTarget(d, ui.wall);
  const wallActs = n ? `<div class="wall-acts">
      ${opp ? `<button class="btn ghost sm" data-mirror="${ui.wall}" title="Replaces the cabinets on the ${WALL_NAMES[opp].toLowerCase()} with a mirror image of this wall. Undo brings them back.">Mirror onto the ${WALL_NAMES[opp].toLowerCase()}</button>` : ""}
      ${n > 1 ? `<button class="btn ghost sm" data-flip="${ui.wall}" title="First cabinet becomes last, and door hinges swap sides">Reverse the order</button>` : ""}
    </div>` : "";
  // slide the run along the wall: to either end, the middle, or an exact gap
  const [loName, hiName] = isCustom(d) ? ["Start of wall", "End of wall"] : ui.wall === "back" ? ["Left end", "Right end"] : ["Back corner", "Front wall"];
  const atLo = g.lead < 0.01, atHi = g.room - g.lead < 0.01, atMid = !atLo && !atHi && Math.abs(g.lead - Math.round(g.room * 2) / 4) < 0.26;
  const slideHtml = pro() && n && g.room > 0.01 ? `<div class="slide">
      <h3>Position on the wall <small>${g.room}" to spare at the ends</small></h3>
      <div class="segs" aria-label="Where the cabinets stand on this wall"><button class="seg ${atLo ? "on" : ""}" data-slide="lo">${loName}</button><button class="seg ${atMid ? "on" : ""}" data-slide="mid">Centre</button><button class="seg ${atHi ? "on" : ""}" data-slide="hi">${hiName}</button></div>
      <label class="fw gap">Gap before the first cabinet ${num(`min="0" max="${g.room}" step="0.25" data-lead aria-label="Gap before the first cabinet, inches"`, g.lead)}</label>
      <p class="tiny">The cabinets move together and keep the gaps between them. To move one, drag it in the 3D view or on the floor plan; ⌘ or Shift-click to pick several.</p>
    </div>` : "";
  return `
    <section class="step"><h2><b>2</b>Add modules</h2>
      <div class="tabs">${tabs}</div>
      <div class="meter"><div style="width:${Math.min(100, (g.used / Math.max(g.space, 1)) * 100)}%" class="${g.free < 0 ? "bad" : ""}"></div></div>
      <p class="hint">${g.used}" of ${+g.space.toFixed(2)}" used on the ${WALL_NAMES[ui.wall].toLowerCase()}.</p>
      <div class="segs">${depthBtns}</div>
      <h3>Cabinet</h3>
      ${styleCards}
      ${corner ? cornerPick : `<h3>Width</h3>${filler ? fillerPick : `<div class="chips">${widthChips}</div>`}`}
      <div class="add-row">
        <div class="add-info"><b>${preview.code}</b><span>${custom ? "You choose the interior next" : `${money(preview.price)} MSRP`}</span></div>
        <button class="btn primary" id="addBtn" ${corner && (!cornerSides.length || sameCorner) ? "disabled" : ""}>${addLabel}</button>
      </div>
      ${corner && cornerNow ? `<button class="btn ghost full" id="cornerOff">Remove the ${cornerName(cn.side)} corner unit (${cornerInfo(cornerNow).code})</button>` : ""}
      ${fill.length ? `<button class="btn ghost full" id="fillBtn">Fill the rest with ${esc(styleById[ui.style].name.toLowerCase())}: ${fill.map((w) => w + '"').join(" + ")}${fillFill.length ? ` + ${fillFill.map((w) => w + '"').join(" + ")} filler` : ""}</button>` : ""}
      ${fillerBtn}
      <h3>On this wall</h3>
      ${list ? `<ul class="mods">${list}</ul>` : `<p class="empty">No modules yet. Pick one above and add it.</p>`}
      ${wallActs}
      ${slideHtml}
      ${crownHtml(d)}
      ${colorHtml(d)}
    </section>`;
}

// Crown moulding picker: none or one of the profiles, each with its shape drawn small.
function crownHtml(d) {
  const item = crownItem(d);
  const prof = (cr) => `<svg viewBox="-1.9 -0.4 4.8 4.8" aria-hidden="true">` +
    `<polygon points="${cr.pts.map(([o, y]) => `${o},${4 - y}`).join(" ")}"/></svg>`;
  const btn = (id, label, icon, note) => `<button class="crown-opt ${(d.crown || "") === id ? "on" : ""}" data-crown="${id}" title="${esc(note)}">${icon}<span>${label}</span></button>`;
  return `<h3>Crown moulding <small>${item ? `${money(item.price)} · ${Math.ceil(item.inches / 12)} ft` : "optional"}</small></h3>
    <div class="crowns">${btn("", "None", `<svg viewBox="-1.9 -0.4 4.8 4.8" aria-hidden="true"><rect x="-1.9" y="4" width="1.9" height="0.4" class="cab"/></svg>`, "No crown moulding")}${Object.entries(CROWNS).map(([k, cr]) => btn(k, cr.name, prof(cr), `${cr.name}: ${cr.note}, ${cr.h}" tall`)).join("")}</div>
    <p class="tiny">${d.crown ? `${CROWNS[d.crown].name} crown runs along the tops of all the cabinets in the cabinet finish and turns back along open ends. It adds ${CROWNS[d.crown].h}", so the closet is ${cabinetTop(d)}" tall and needs a ceiling at least that high.` : `Finishes the tops of the cabinets in the cabinet finish. Adds ${Object.values(CROWNS).map((c) => `${c.h}"`).join(" or ")} to the height: pick by how much room there is below the ceiling.`}</p>`;
}

// Cabinet color (Pro): Slab Oak is in stock and priced; the others are made to order.
function colorHtml(d) {
  const f = finishOf(d);
  if (!pro()) return f.stock ? "" : `<h3>Cabinet color</h3><p class="tiny">${esc(f.name)} (${f.code}), made to order. Change it in Pro mode.</p>`;
  return `<h3>Cabinet color <small>${f.stock ? "in stock" : "made to order"}</small></h3>
    <div class="swatches finishes" aria-label="Cabinet color">${Object.entries(FINISHES).map(([k, v]) =>
      `<button class="swatch ${finishOf(d) === v ? "on" : ""}" data-finish="${k}" title="${esc(v.name)}${v.code ? ` · ${v.code}` : ""}${v.stock ? " · in stock" : " · made to order"}"><i class="${v.grain ? "grain" : ""}" style="background-color:${v.color}"></i><span>${esc(v.name.replace("Light Natural ", "").replace("Natural ", ""))}</span></button>`).join("")}</div>
    <p class="tiny">${f.stock ? "Slab Oak is Artisan’s in-stock color, and the prices shown are for it." : `${esc(f.name)} is made to order: the price shown is for Slab Oak, and Artisan confirms the price for this color with your quote.`} Colors on screen are close, not exact: ask Artisan for a sample.</p>`;
}

// ---- summary ---------------------------------------------------------------------------
let spokenState = null; // price and problems as last read out
function renderSummary() {
  const d = D();
  const items = lineItems(d);
  const total = totalPrice(d);
  const warn = problems(d);
  const parts = partsList(d);
  const words = describeDesign(d);
  const st = storageSummary(d);
  const ft = (n) => `${+(n / 12).toFixed(1)} ft`;
  const holds = [
    st.rods && ["Hanging", ft(st.hangIn), `${st.rods} rod${st.rods === 1 ? "" : "s"}`],
    st.shelves && ["Shelves", st.shelves, `${ft(st.shelfIn)} of shelf`],
    st.drawers && ["Drawers", st.drawers, ""],
    st.shoePairs && ["Shoes", `about ${st.shoePairs} pairs`, `${st.shoeShelves} slanted shelves`],
  ].filter(Boolean);
  $("#view3d").setAttribute("aria-label", `3D picture of the closet. ${words.short} The full description is under “Read this design as text”.`);
  // say what changed, but not on the first draw
  const state = `${total}|${warn.join("|")}`;
  if (spokenState !== null && state !== spokenState) announce(`Estimated price ${money(total)}.${warn.length ? ` ${warn.length === 1 ? "1 problem" : `${warn.length} problems`} to fix: ${warn[0]}` : ""}`);
  spokenState = state;
  $("#total").textContent = money(total);
  const doc = docItem();
  $("#summary").innerHTML = `
    <div class="doc">${doc
      ? `<span><small>Saved in My designs</small><b>${esc(doc.name)}</b></span><button class="btn ghost sm" id="renameBtn" aria-label="Rename this design">Rename</button>
        <p class="doc-note">Changes save as you go. <button type="button" class="link" id="copyBtn">Save a copy</button> to keep this one as it is.</p>`
      : `<span><small>${viaLink ? "A shared design" : "Not saved yet"}</small><b>${items.length ? "Unsaved closet" : "New closet"}</b></span><button class="btn dark sm" id="saveBtn" ${items.length ? "" : "disabled"} title="Keep this closet in My designs">Save</button>`}</div>
    <div class="total-card"><span>Estimated MSRP</span><b>${money(total)}</b>
      ${PRICES_ARE_SAMPLE ? `<small class="sample">Sample prices for the demo. Final pricing confirmed by Artisan.</small>` : ""}
      ${madeToOrder(d) ? `<small class="sample">Priced in Slab Oak. ${esc(finishOf(d).name)} is made to order: Artisan confirms its price.</small>` : ""}</div>
    ${warn.length ? `<div class="warn-box"><b>⚠ ${warn.length === 1 ? "1 problem" : `${warn.length} problems`} to fix before ordering</b>${warn.map((w) => `<p class="warn">${esc(w)}</p>`).join("")}<small>Cabinets in red overlap something. Undo, move or remove them.</small></div>` : ""}
    <button class="btn primary full" id="sendBtn2" ${items.length ? "" : "disabled"}>Send design to Artisan</button>
    <h3>Your closet <small>${items.filter(isModuleLine).length} module${items.filter(isModuleLine).length === 1 ? "" : "s"}</small></h3>
    <ul class="lines">${items.map((it) => `<li><span><b>${it.code}</b><i>${esc(it.wall)} · ${esc(it.name)}</i></span><em>${money(it.price)}</em></li>`).join("") || `<li class="empty">Nothing added yet.</li>`}</ul>
    ${holds.length ? `<h3>Storage</h3><dl class="storage">${holds.map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? ` <small>${note}</small>` : ""}</dd></div>`).join("")}</dl>` : ""}
    <details data-keep="parts" ${ui.open.parts ? "open" : ""}><summary>Parts list (${parts.reduce((a, p) => a + p.qty, 0)} parts)</summary>
      <table class="parts"><thead><tr><th>Part</th><th>Qty</th><th>Total</th></tr></thead>
      <tbody>${parts.map((p) => `<tr><td>${esc(p.part)}</td><td>${p.qty}</td><td>${money(p.total)}</td></tr>`).join("")}</tbody></table>
    </details>
    <details class="words" data-keep="words" ${ui.open.words ? "open" : ""}><summary>Read this design as text</summary>
      <ul>${words.lines.map((l) => `<li>${esc(l)}</li>`).join("")}<li>Estimated MSRP ${money(total)}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}.</li></ul>
    </details>
    <div class="side-actions">
      ${ownDesign() ? `<button class="btn ghost" id="ownBtn" title="The design you had before you opened a shared link">Back to my own design</button>` : ""}
      <button class="btn ghost" id="shareBtn">Copy link to this design</button>
      <button class="btn ghost" id="libBtn2">My designs${lib.items.length ? ` (${lib.items.length})` : ""}</button>
      <button class="btn ghost" id="resetBtn" title="Start another closet. This one is kept in My designs.">New design</button>
    </div>`;
}

function render() {
  if (menuAt && !menuOk()) closeMenu();
  if (ui.selected && !(walls().includes(ui.selected.wall) && D().walls[ui.selected.wall].modules[ui.selected.index])) ui.selected = null;
  if (ui.selected?.indices && !ui.selected.indices.every((i) => D().walls[ui.selected.wall].modules[i])) delete ui.selected.indices;
  if (ui.selected || (ui.selCorner && !cornerOn(D(), ui.selCorner))) ui.selCorner = null;
  keepFocus(() => {
    $("#panel").innerHTML = renderSpace() + renderModules();
    renderSummary();
    drawFly();
  });
  polish($("#panel"));
  if (ui.view === "3d") { scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch, drag: ui.dragShow }); scene.setGhost(D(), ui.dragShow); }
  else drawDrawings();
  renderTools();
  $("#libBtn").innerHTML = `My designs${lib.items.length ? ` <b>${lib.items.length}</b>` : ""}`;
  $("#libBtn").setAttribute("aria-label", `My designs, ${lib.items.length} saved`);
  $("#undoBtn").disabled = hist.at <= 0;
  $("#redoBtn").disabled = hist.at >= hist.list.length - 1;
  $("#doorsBtn").textContent = ui.doorsOpen ? "Close doors" : "Open doors";
  document.querySelectorAll(".only3d").forEach((b) => b.classList.toggle("off3d", ui.view !== "3d"));
  $("#lookBtn").textContent = ui.look ? "Back to overview" : "Look around";
  $("#lookBtn").classList.toggle("active", ui.look);
  $("#lookBtn").setAttribute("aria-pressed", ui.look);
  $("#sketchBtn").classList.toggle("active", ui.sketch);
  $("#sketchBtn").setAttribute("aria-pressed", ui.sketch);
  $("#doorsBtn").setAttribute("aria-pressed", ui.doorsOpen);
  $("#motionBtn").hidden = !(ui.look && TOUCH);
  $("#motionBtn").textContent = scene.motion ? "Stop phone motion" : "Use phone motion";
  $("#shotBtn").textContent = ui.shots.length ? `Add view to PDF (${ui.shots.length})` : "Add view to PDF";
  $("#hint").textContent = ui.measure ? (TOUCH ? "Tap two points to measure" : "Click two points to measure · hold Shift for a straight line · Esc to stop")
    : ui.view === "plan" ? (TOUCH ? "Drag a module to move it · tap it to select it" :"Drag a module to move it · right-click it to change it · scroll to zoom")
    : ui.view !== "3d" ? (TOUCH ? "Tap a module to select it · use + and − to zoom" : "Click a module to select it · right-click to change it · pinch or Ctrl+scroll to zoom")
    : ui.look ? (scene.motion ? "Move your phone to look around · use the buttons to step back" : TOUCH ? "Drag to look around · use the buttons to step back or in" : "Drag to look around · scroll or use the buttons to step back or in")
    : TOUCH ? "Drag to turn · hold a module to move it or change it"
    : "Drag a module to move it · right-click it to change it · drag the room to turn";
  document.querySelectorAll("[data-view]").forEach((b) => { b.classList.toggle("on", b.dataset.view === ui.view); b.setAttribute("aria-pressed", b.dataset.view === ui.view); });
}

// ---- view tools: camera views, measuring, zoom ------------------------------------------
function renderTools() {
  keepFocus(drawTools);
  polish($("#tools"));
}
function drawTools() {
  const t = $("#tools");
  const btn = (attrs, label, on, title) => `<button type="button" class="tb${on ? " on" : ""}" ${attrs} title="${esc(title)}">${label}</button>`;
  const ruler = `<svg viewBox="0 0 16 16" class="ico"><path d="M1.5 10.5l9-9 4 4-9 9z M4 8l1.5 1.5 M6 6l2 2 M8 4l1.5 1.5"/></svg>`;
  if (ui.view === "3d") {
    t.hidden = false;
    if (ui.look) {
      // standing in the closet: walk in or back out (also the scroll wheel)
      t.innerHTML = `<div class="seg">${btn('data-step="-18"', "← Step back", false, "Walk backwards, out through the wall if you like, to see more of the closet")}${btn('data-step="18"', "Step in →", false, "Walk towards what you are looking at")}${btn('data-step="0"', "Start spot", false, "Go back to where you started")}</div>`;
      t.querySelector('[data-step="0"]').disabled = !scene.stepped;
      return;
    }
    const n = scene.measures.length;
    if (!pro()) {
      t.innerHTML = `<div class="seg">${btn('data-tool="cut"', "Cut walls", ui.cut, "Hide walls between you and the closet")}${btn('data-tool="dims"', "Sizes", ui.dims, "Show dimensions in the 3D view")}</div>`;
      return;
    }
    t.innerHTML = `<div class="seg">${Object.entries(VIEWS).map(([k, v]) =>
      btn(`data-cam="${k}"`, v.name, scene.viewName === k, v.title || "Three-quarter view")).join("")}</div>
      <div class="seg">${btn('data-tool="flat"', "Flat", scene.flat, "No perspective, like a technical drawing")}${btn('data-tool="cut"', "Cut walls", ui.cut, "Hide walls between you and the closet")}${btn('data-tool="dims"', "Sizes", ui.dims, "Show dimensions in the 3D view")}${btn('data-tool="measure"', `${ruler} Measure`, ui.measure, "Click two points to measure the distance")}${n ? btn('data-tool="clear"', `Clear ${n}`, false, "Remove your measurements") : ""}</div>`;
    return;
  }
  t.hidden = false;
  const n = Object.entries(ui.m2).filter(([k]) => k.startsWith(ui.view)).reduce((a, [, l]) => a + l.length, 0);
  t.innerHTML = `<div class="seg">${btn('data-zoom="in"', "+", false, "Zoom in")}${btn('data-zoom="out"', "−", false, "Zoom out")}${btn('data-zoom="fit"', "Fit", false, "Show the whole drawing")}</div>
    <div class="seg">${ui.view === "plan"
      ? btn('data-tool="grid"', "Grid", ui.grid, "Show a 1 ft grid") + btn('data-tool="clearance"', "Walkways", ui.clear, "Show the walking room between cabinets")
      : ""}${pro() ? btn('data-tool="measure"', `${ruler} Measure`, ui.measure, "Click two points to measure the distance") : ""}${n ? btn('data-tool="clear"', `Clear ${n}`, false, "Remove your measurements") : ""}</div>`;
}

function setMeasure(on) {
  ui.measure = on;
  ui.m2pend = null;
  scene.setMeasuring(on && ui.view === "3d");
  if (on) closeMenu();
  render();
}

$("#tools").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.cam) { scene.setView(b.dataset.cam); return renderTools(); }
  if (b.dataset.step != null) {
    const n = +b.dataset.step;
    if (!n) { scene.setLook(false); scene.setLook(true); scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); announce("Back at the starting spot."); }
    else announce(scene.step(n) ? (n < 0 ? "Stepped back." : "Stepped in.") : (n < 0 ? "That is as far back as you can go." : "That is as close as you can get."));
    return renderTools();
  }
  if (b.dataset.zoom) {
    document.querySelectorAll("#elev figure[data-key] svg").forEach((svg) => {
      if (b.dataset.zoom === "fit") return resetZoom(svg);
      const vb = svg.viewBox.baseVal;
      zoomSvg(svg, b.dataset.zoom === "in" ? 1.4 : 1 / 1.4, vb.x + vb.width / 2, vb.y + vb.height / 2);
    });
    return;
  }
  const t = b.dataset.tool;
  if (t === "flat") scene.setFlat(!scene.flat);
  if (t === "cut") { ui.cut = !ui.cut; scene.setCut(ui.cut); }
  if (t === "dims") { ui.dims = !ui.dims; scene.setDims(ui.dims); return render(); }
  if (t === "measure") return setMeasure(!ui.measure);
  if (t === "clear") {
    if (ui.view === "3d") scene.clearMeasures();
    else for (const k of Object.keys(ui.m2)) if (k.startsWith(ui.view)) delete ui.m2[k];
    ui.m2pend = null;
    return render();
  }
  if (t === "grid") { ui.grid = !ui.grid; return render(); }
  if (t === "clearance") { ui.clear = !ui.clear; return render(); }
  renderTools();
});

// A dimension line between two drawing points, labelled in inches.
function dim2(a, b, cls) {
  const [x0, y0] = a, [x1, y1] = b;
  const L = Math.hypot(x1 - x0, y1 - y0);
  if (L < 0.05) return "";
  const nx = -(y1 - y0) / L * 2, ny = (x1 - x0) / L * 2;
  let ang = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang <= -90) ang += 180;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return `<g class="dim ${cls}"><line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>` +
    `<line x1="${x0 - nx}" y1="${y0 - ny}" x2="${x0 + nx}" y2="${y0 + ny}"/><line x1="${x1 - nx}" y1="${y1 - ny}" x2="${x1 + nx}" y2="${y1 + ny}"/>` +
    `<circle cx="${x0}" cy="${y0}" r=".7"/><circle cx="${x1}" cy="${y1}" r=".7"/>` +
    `<text transform="translate(${mx} ${my}) rotate(${ang})" y="-1.5">${fmtIn(L)}</text></g>`;
}
const withMeasures = (html, key) =>
  html.replace("</svg></figure>", `<g class="m2">${(ui.m2[key] || []).map((m) => dim2(m.a, m.b, "measure")).join("")}</g><g class="m2live"></g></svg></figure>`);

function drawingHtml(d, selected) {
  if (ui.view === "plan") return withMeasures(planHtml(d, selected, { grid: ui.grid, clear: ui.clear, drag: ui.dragShow }), "plan");
  return walls().map((k) => withMeasures(wallSvg(d, k, selected), `elev-${k}`)).join("");
}

const CALM = matchMedia("(prefers-reduced-motion: reduce)");
function drawDrawings() {
  const el = $("#elev");
  // while dragging, cabinets that move slide there from where they were drawn (FLIP)
  const was = ui.dragShow && !CALM.matches ? new Map([...el.querySelectorAll("[data-id]")].map((g) => [g.dataset.id, g.getBoundingClientRect()])) : null;
  el.innerHTML = drawingHtml(D(), shownSel());
  el.classList.toggle("measuring", ui.measure);
  el.querySelectorAll("figure[data-key] svg").forEach((svg) => {
    svg.dataset.vb0 = svg.getAttribute("viewBox");
    const vb = ui.vb[svg.closest("figure").dataset.key];
    if (vb) { svg.setAttribute("viewBox", vb.join(" ")); svg.classList.add("zoomed"); }
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Drawing: ${svg.closest("figure").querySelector("figcaption")?.textContent.trim() || "closet"}. The same information is under “Read this design as text”.`);
  });
  if (was?.size) slideFrom(el, was);
}
function slideFrom(el, was) {
  for (const g of el.querySelectorAll("[data-id]")) {
    const a = was.get(g.dataset.id);
    if (!a) continue;
    const b = g.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (Math.abs(dx) + Math.abs(dy) < 0.5 || Math.abs(a.width - b.width) > 1) continue; // turned onto another wall: no slide
    const k = g.ownerSVGElement?.getScreenCTM()?.a || 1; // screen pixels per drawing inch
    g.animate([{ transform: `translate(${dx / k}px, ${dy / k}px)` }, { transform: "none" }], { duration: 160, easing: "cubic-bezier(.2,.7,.3,1)" });
  }
}

const svgPoint = (svg, cx, cy) => new DOMPoint(cx, cy).matrixTransform(svg.getScreenCTM().inverse());
function resetZoom(svg) {
  delete ui.vb[svg.closest("figure").dataset.key];
  svg.setAttribute("viewBox", svg.dataset.vb0);
  svg.classList.remove("zoomed");
}
function zoomSvg(svg, f, cx, cy) {
  const vb = svg.viewBox.baseVal;
  const vb0 = svg.dataset.vb0.split(" ").map(Number);
  const w = vb.width / f, h = vb.height / f;
  if (w >= vb0[2] - 0.01) return resetZoom(svg);
  if (w < vb0[2] / 14) return;
  const next = [cx - (cx - vb.x) / f, cy - (cy - vb.y) / f, w, h].map((v) => +v.toFixed(3));
  ui.vb[svg.closest("figure").dataset.key] = next;
  svg.setAttribute("viewBox", next.join(" "));
  svg.classList.add("zoomed");
}

// Snap to the nearest corner (or else edge) of what is drawn, within a few pixels.
function snap2(svg, cx, cy, from, shift) {
  let corner = null, cd = 11, edge = null, ed = 7;
  for (const el of svg.querySelectorAll("rect, polygon, polyline, line")) {
    if (el.closest(".m2, .m2live, .dim, .grid, .hmarks")) continue;
    const m = el.getScreenCTM();
    if (!m) continue;
    let pts, closed = false;
    if (el.tagName === "rect") {
      const x = el.x.baseVal.value, y = el.y.baseVal.value, w = el.width.baseVal.value, h = el.height.baseVal.value;
      pts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; closed = true;
    } else if (el.tagName === "line") pts = [[el.x1.baseVal.value, el.y1.baseVal.value], [el.x2.baseVal.value, el.y2.baseVal.value]];
    else { pts = Array.from(el.points, (p) => [p.x, p.y]); closed = el.tagName === "polygon"; }
    const sp = pts.map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
    sp.forEach((p, i) => {
      const dd = Math.hypot(p.x - cx, p.y - cy);
      if (dd < cd) { cd = dd; corner = p; }
      const q = sp[i + 1] || (closed ? sp[0] : null);
      if (!q) return;
      const vx = q.x - p.x, vy = q.y - p.y, len2 = vx * vx + vy * vy;
      if (!len2) return;
      const k = Math.max(0, Math.min(1, ((cx - p.x) * vx + (cy - p.y) * vy) / len2));
      const ex = p.x + k * vx, ey = p.y + k * vy, de = Math.hypot(ex - cx, ey - cy);
      if (de < ed) { ed = de; edge = { x: ex, y: ey }; }
    });
  }
  const P = corner || edge;
  const q = svgPoint(svg, P ? P.x : cx, P ? P.y : cy);
  let v = [q.x, q.y].map((c) => Math.round(c * 16) / 16);
  if (from) {
    const dx = v[0] - from[0], dy = v[1] - from[1];
    if (shift ? Math.abs(dx) >= Math.abs(dy) : Math.abs(dy) < Math.abs(dx) * 0.07) v[1] = from[1];
    else if (shift || Math.abs(dx) < Math.abs(dy) * 0.07) v[0] = from[0];
  }
  return { v, snapped: !!P };
}

function liveMeasure(svg, e) {
  const key = svg.closest("figure").dataset.key;
  const pend = ui.m2pend?.key === key ? ui.m2pend.a : null;
  const { v, snapped } = snap2(svg, e.clientX, e.clientY, pend, e.shiftKey);
  const r = 4 / svg.getScreenCTM().a;
  const live = svg.querySelector(".m2live");
  if (live) live.innerHTML = (pend ? dim2(pend, v, "measure live") : "") +
    `<circle cx="${v[0]}" cy="${v[1]}" r="${snapped ? r * 1.3 : r}" class="cursor${snapped ? " snap" : ""}"/>`;
  return { key, v, pend };
}

let pan = null;
$("#elev").addEventListener("wheel", (e) => {
  const svg = e.target.closest("figure[data-key] svg");
  if (!svg) return;
  if (ui.view !== "plan" && !e.ctrlKey && !e.metaKey) return; // let the drawings scroll
  e.preventDefault();
  const p = svgPoint(svg, e.clientX, e.clientY);
  zoomSvg(svg, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022)), p.x, p.y);
}, { passive: false });
$("#elev").addEventListener("pointerdown", (e) => {
  const svg = e.target.closest("figure[data-key] svg");
  if (!svg || e.button !== 0 || ui.measure || e.target.closest(".mod, .cwall") || !svg.classList.contains("zoomed")) return;
  pan = { svg, x: e.clientX, y: e.clientY, vb: [...ui.vb[svg.closest("figure").dataset.key]], k: 1 / svg.getScreenCTM().a };
  svg.setPointerCapture(e.pointerId);
});
$("#elev").addEventListener("pointermove", (e) => {
  if (pan) {
    const [x, y, w, h] = pan.vb;
    const next = [x - (e.clientX - pan.x) * pan.k, y - (e.clientY - pan.y) * pan.k, w, h];
    ui.vb[pan.svg.closest("figure").dataset.key] = next;
    pan.svg.setAttribute("viewBox", next.join(" "));
    return;
  }
  if (!ui.measure || e.pointerType !== "mouse") return;
  const svg = e.target.closest("figure[data-key] svg");
  $("#elev").querySelectorAll(".m2live").forEach((g) => { if (!svg || !svg.contains(g)) g.innerHTML = ""; });
  if (svg) liveMeasure(svg, e);
});
addEventListener("pointerup", () => { pan = null; });

// Floor plan of a custom room: drag a wall to move it in or out. The drawing is held still
// while dragging (the room's corner stays at 0,0, so the view follows that shift).
let wdrag = null, noClickUntil = 0;
$("#elev").addEventListener("pointerdown", (e) => {
  const g = e.target.closest('figure[data-key="plan"] .cwall');
  if (!g || e.button !== 0 || ui.measure || !isCustom(D())) return;
  const svg = g.closest("svg");
  const vb = svg.viewBox.baseVal;
  wdrag = { i: +g.dataset.edge, id: e.pointerId, p0: svgPoint(svg, e.clientX, e.clientY), base: JSON.stringify(D()),
    vb0: [vb.x, vb.y, vb.width, vb.height], hadVb: !!ui.vb.plan, last: 0, on: false };
  e.preventDefault();
});
addEventListener("pointermove", (e) => {
  if (!wdrag || e.pointerId !== wdrag.id) return;
  const svg = $('#elev figure[data-key="plan"] svg');
  if (!svg) return;
  const base = JSON.parse(wdrag.base);
  const f = shapeWalls(base)[wdrag.i];
  // hold the view still in the coordinates the drag started in
  ui.vb.plan = wdrag.cur || wdrag.vb0;
  svg.setAttribute("viewBox", ui.vb.plan.join(" "));
  const p = svgPoint(svg, e.clientX, e.clientY);
  const raw = (p.x - wdrag.p0.x - (wdrag.shift?.[0] || 0)) * f.n[0] + (p.y - wdrag.p0.y - (wdrag.shift?.[1] || 0)) * f.n[1];
  const delta = Math.round(raw * 2) / 2;
  if (!wdrag.on && Math.abs(raw) < 0.75) return;
  wdrag.on = true;
  if (delta === wdrag.last) return;
  if (!moveShapeWall(base, wdrag.i, delta)) return; // keep the last shape that worked
  wdrag.last = delta;
  // a corner the drag doesn't move, to see how far the outline was shifted
  const N = base.shape.pts.length, j = (wdrag.i + 2) % N;
  const old = JSON.parse(wdrag.base).shape.pts[j], now = base.shape.pts[j];
  wdrag.shift = [now[0] - old[0], now[1] - old[1]];
  wdrag.cur = [wdrag.vb0[0] + wdrag.shift[0], wdrag.vb0[1] + wdrag.shift[1], wdrag.vb0[2], wdrag.vb0[3]];
  ui.design = base;
  ui.vb.plan = wdrag.cur;
  render();
});
function endWallDrag(e) {
  if (!wdrag || e.pointerId !== wdrag.id) return;
  const { on, hadVb } = wdrag;
  wdrag = null;
  if (!hadVb) delete ui.vb.plan;
  if (!on) return render();
  noClickUntil = performance.now() + 350;
  commit({ room: true });
}
addEventListener("pointerup", endWallDrag);
addEventListener("pointercancel", endWallDrag);

// Floor plan: drag a module along its wall or onto another wall. The plan is redrawn on
// every move, so the pointer is tracked on the window and the svg looked up each time.
let pdrag = null;
$("#elev").addEventListener("pointerdown", (e) => {
  const g = e.target.closest('figure[data-key="plan"] .mod, figure[data-key="plan"] .cnr');
  if (!g || e.button !== 0 || ui.measure) return;
  if (g.dataset.corner && !cornerFree(D(), g.dataset.corner === "left" ? "right" : "left")) return; // nowhere to drag it: a click picks it
  if (!g.dataset.corner && (e.metaKey || e.ctrlKey || e.shiftKey)) return; // adding to a group: a click
  const from = g.dataset.corner ? { wall: g.dataset.corner, corner: true } : { wall: g.dataset.wall, index: +g.dataset.index };
  pdrag = { from, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
});
addEventListener("pointermove", (e) => {
  if (!pdrag || e.pointerId !== pdrag.id) return;
  if (!pdrag.on) {
    if (Math.hypot(e.clientX - pdrag.x, e.clientY - pdrag.y) < 5) return;
    pdrag.on = true;
    $("#elev").classList.add("dragging");
    if (!pdrag.from.corner && !picked(ui.selected, pdrag.from.wall, pdrag.from.index)) { ui.selected = pdrag.from; ui.wall = pdrag.from.wall; }
    render();
  }
  const svg = $('#elev figure[data-key="plan"] svg');
  if (!svg) return;
  const p = svgPoint(svg, e.clientX, e.clientY);
  pdrag.from = pdrag.from.corner ? { wall: dragCorner(pdrag.from.wall, p.x), corner: true } : dragModule(pdrag.from, p.x, p.y);
});
function endPlanDrag(e) {
  if (!pdrag || e.pointerId !== pdrag.id) return;
  const moved = pdrag.on;
  pdrag = null;
  $("#elev").classList.remove("dragging");
  if (!moved) return;
  noClickUntil = performance.now() + 350;
  dragWarned = false;
  if (mdrag) endModuleDrag(); else commit();
}
addEventListener("pointerup", endPlanDrag);
addEventListener("pointercancel", endPlanDrag);
function measureClick(e) {
  const svg = e.target.closest("figure[data-key] svg");
  if (!svg) return;
  const { key, v, pend } = liveMeasure(svg, e);
  if (!pend) { ui.m2pend = { key, a: v }; return; }
  if (Math.hypot(v[0] - pend[0], v[1] - pend[1]) > 0.05) (ui.m2[key] ||= []).push({ a: pend, b: v });
  ui.m2pend = null;
  render();
}

// ---- keyboard shortcuts ---------------------------------------------------------------------
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ui.measure) {
    if (ui.m2pend || scene.pending) { ui.m2pend = null; scene.cancelMeasure(); render(); }
    else setMeasure(false);
    return;
  }
  if (e.target.closest?.("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]") || document.body.classList.contains("gated")) return;
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === "z") { e.preventDefault(); return travel(e.shiftKey ? 1 : -1); }
  if (mod && k === "y") { e.preventDefault(); return travel(1); }
  if (mod || e.altKey) return;
  // Letter shortcuts act only from the pictures or the cabinet list, so a stray letter on some other control does nothing.
  const letters = e.target === document.body || !!e.target.closest?.(".stage, .mods");
  if (k === "m") { if (letters && pro()) setMeasure(!ui.measure); return; }
  if (k === "d" && !letters) return;
  const sel = ui.selected;
  if (!sel || !D().walls[sel.wall]?.modules[sel.index]) return;
  const act = { delete: "remove", backspace: "remove", arrowleft: "left", arrowright: "right", d: "dup" }[k];
  if (!act) return;
  e.preventDefault();
  closeMenu();
  modAction(sel, act);
  commit();
});

// ---- events ---------------------------------------------------------------------------
function panelClick(e) {
  const b = e.target.closest("button");
  if (!b) {
    const li = e.target.closest(".mods li");
    if (li && !e.target.closest("select")) { ui.selected = { wall: ui.wall, index: +li.dataset.index }; render(); }
    return;
  }
  const d = D();
  if (b.dataset.preset === "custom") {
    if (isCustom(d)) return;
    const hadCorners = isWalk(d) && (d.corners.left || d.corners.right) && d.cab.back;
    toCustom(d);
    ui.selected = null;
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    if (hadCorners) toast("Corner modules aren’t available in custom rooms yet, so they were left out.");
    toast("Draw the walls yourself, pick a shape, or type each wall’s length.");
    return commit({ room: true });
  }
  if (b.id === "drawBtn") return openDraw();
  if (b.dataset.shape) {
    applyShape(d, b.dataset.shape);
    ui.selected = null;
    ui.wall = walls()[0];
    toast(`${ROOM_SHAPES[b.dataset.shape].name} room. Undo brings your cabinets back.`);
    return commit({ room: true });
  }
  if (b.dataset.split != null) {
    if (!splitShapeWall(d, +b.dataset.split)) return toast("That wall is too short for a jog.");
    ui.selected = null; // walls were renumbered
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    return commit({ room: true });
  }
  if (b.dataset.preset) {
    applyPreset(d, b.dataset.preset);
    ui.selected = null;
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    return commit({ room: true });
  }
  if (b.dataset.addopen) { addOpening(b.dataset.addopen); ui.roomOpen = true; return commit({ room: true }); }
  if (b.dataset.addob) { addObstacle(b.dataset.addob); ui.roomOpen = true; return commit({ room: true }); }
  if (b.dataset.delopen) { d.openings.splice(+b.dataset.delopen, 1); return commit({ room: true }); }
  if (b.dataset.delob) { d.obstacles.splice(+b.dataset.delob, 1); return commit({ room: true }); }
  if (b.dataset.act === "interior") { const li = b.closest(".mods li"); return openInterior({ wall: ui.wall, index: +li.dataset.index }); }
  if (b.dataset.act === "more") { const li = b.closest(".mods li"), r = b.getBoundingClientRect(); return openMenu({ wall: ui.wall, index: +li.dataset.index }, r.left, r.bottom + 4); }
  if (b.dataset.wallcolor) { d.room.wall = b.dataset.wallcolor; return commit(); }
  if (b.dataset.crown !== undefined) { d.crown = b.dataset.crown || null; return commit(); }
  if (b.dataset.finish) {
    if (b.dataset.finish === "oak") delete d.finish; else d.finish = b.dataset.finish;
    ui.say = `Cabinet color: ${finishOf(d).name}.`;
    return commit();
  }
  if (b.dataset.floor) { d.room.floor = b.dataset.floor; return commit(); }
  if (b.dataset.wall) {
    ui.wall = b.dataset.wall; ui.selected = null;
    const dep = wallDepth(d, ui.wall);
    if (dep !== "mixed") ui.depth = dep;
    return render();
  }
  if (b.dataset.depth) { ui.depth = b.dataset.depth; return render(); }
  if (b.dataset.do === "closefly") return closeFly();
  if (b.dataset.style) {
    // picking a style opens its sizes, options and specs beside the picker; picking it again closes them
    const again = ui.fly && ui.style === b.dataset.style;
    ui.style = b.dataset.style;
    const free = wallGeometry(d)[ui.wall].free;
    if (ui.style === "filler" && free >= FILLER_MIN && free <= FILLER_MAX) ui.fillerW = free; // start at the size of the gap
    hideTip();
    if (again) return closeFly();
    ui.fly = true;
    render();
    $("#fly").focus({ preventScroll: true });
    return;
  }
  const isAdd = b.id === "addBtn" || b.dataset.do === "add" || b.dataset.do === "addcustom";
  // adding from the options panel closes it, unless the cabinet didn't fit
  const added = () => {
    const fromFly = ui.fly;
    ui.fly = false;
    if (commit()) { if (fromFly) $(".cards .card.on")?.focus({ preventScroll: true }); return true; }
    if (fromFly) { ui.fly = true; render(); }
    return false;
  };
  if (b.dataset.width) { ui.width = +b.dataset.width; return render(); }
  if (b.dataset.fw) { ui.fillerW = clampFiller(b.dataset.fw); return render(); }
  if (b.dataset.cside) { ui.corner.side = b.dataset.cside; const c = d.corners[ui.corner.side]; if (c) Object.assign(ui.corner, c); return render(); }
  if (b.dataset.ccode) { ui.corner.code = b.dataset.ccode; return render(); }
  if (b.dataset.cint) { ui.corner.interior = b.dataset.cint; return render(); }
  if (b.id === "cornerOff") {
    const k = ui.corner.side;
    if (!d.corners[k]) return;
    ui.say = `Corner unit removed from the ${k === "left" ? "back-left" : "back-right"} corner.`;
    d.corners[k] = null;
    return commit();
  }
  if (isAdd && ui.style === "corner") {
    const { side, code, interior } = ui.corner;
    if (!(isWalk(d) && d.cab.back && d.cab[side])) return;
    d.corners[side] = { code, interior };
    ui.selected = null;
    ui.say = `${cornerInfo(d.corners[side]).code} added to the ${side === "left" ? "back-left" : "back-right"} corner.`;
    if (added()) record("add", { style: "corner", w: cornerByCode[code].size, depth: cornerByCode[code].depth });
    return;
  }
  if (b.dataset.fside) { ui.fillerSide = b.dataset.fside; return render(); }
  if (isAdd && ui.style === "filler") {
    const mods = d.walls[ui.wall].modules;
    const m = { style: "filler", w: clampFiller(ui.fillerW), depth: ui.depth, hinge: "L" };
    const g = wallGeometry(d)[ui.wall];
    if (ui.fillerSide === "L" && mods.length && g.lead >= m.w) m.pos = g.lead - m.w; // up against the first cabinet
    if (ui.fillerSide === "L") mods.unshift(m); else mods.push(m);
    ui.selected = { wall: ui.wall, index: ui.fillerSide === "L" ? 0 : mods.length - 1 };
    ui.say = `${moduleInfo(m).code} added at the ${ui.fillerSide === "L" ? ends(ui.wall).lo : ends(ui.wall).hi} end of ${wallRef(ui.wall)}.`;
    if (added()) record("add", { style: "filler", w: m.w, depth: m.depth });
    return;
  }
  if (isAdd) {
    d.walls[ui.wall].depth = ui.depth;
    const custom = ui.style === "custom";
    const edit = custom || b.dataset.do === "addcustom"; // go straight on to the interior editor
    const m = { style: custom ? "5s" : ui.style, w: ui.width, depth: ui.depth, hinge: "L" };
    if (custom) m.custom = customFromLook({ shelves: [52, 70], rods: [43] });
    d.walls[ui.wall].modules.push(m);
    const at = { wall: ui.wall, index: d.walls[ui.wall].modules.length - 1 };
    ui.selected = at;
    ui.say = `${moduleInfo(m).code} added to ${wallRef(ui.wall)}.`;
    if (!added()) return;
    record("add", { style: custom ? "custom" : m.style, w: m.w, depth: m.depth });
    if (edit) openInterior(at);
    return;
  }
  if (b.id === "fillBtn") {
    const g = wallGeometry(d)[ui.wall];
    const fill = fillWidths(g.free, allowedWidths(ui.style, ui.depth));
    for (const w of fill) d.walls[ui.wall].modules.push({ style: ui.style, w, depth: ui.depth, hinge: "L" });
    addFillers(d, ui.wall);
    if (commit()) for (const w of fill) record("add", { style: ui.style, w, depth: ui.depth });
    return;
  }
  if (b.dataset.mirror) {
    const had = d.walls[mirrorTarget(d, b.dataset.mirror)]?.modules.length;
    const to = mirrorWall(d, b.dataset.mirror);
    if (!to) return;
    ui.selected = null;
    ui.say = `The ${WALL_NAMES[to].toLowerCase()} now mirrors the ${WALL_NAMES[b.dataset.mirror].toLowerCase()}.`;
    if (commit()) toast(`The ${WALL_NAMES[to].toLowerCase()} now mirrors the ${WALL_NAMES[b.dataset.mirror].toLowerCase()}.${had ? " Undo brings back what was there." : ""}`);
    return;
  }
  if (b.dataset.slide) {
    const g = wallGeometry(d)[ui.wall];
    const lead = setRunLead(d, ui.wall, b.dataset.slide === "lo" ? 0 : b.dataset.slide === "hi" ? g.room : Math.round(g.room * 2) / 4);
    ui.say = `The cabinets on ${wallRef(ui.wall)} now start ${lead}" along.`;
    return commit();
  }
  if (b.dataset.flip) {
    flipWall(d, b.dataset.flip);
    ui.selected = null;
    ui.say = `${WALL_NAMES[b.dataset.flip]} reversed.`;
    return commit();
  }
  if (b.id === "fillerBtn") {
    const plan = addFillers(d, ui.wall);
    if (plan?.length) toast(`Filler added. Artisan cuts it to fit on site.`);
    return commit();
  }
  const li = b.closest(".mods li");
  if (li && b.dataset.act) { modAction({ wall: ui.wall, index: +li.dataset.index }, b.dataset.act); return commit(); }
}
$("#panel").addEventListener("click", panelClick);
$("#fly").addEventListener("click", panelClick);
$("#panel").addEventListener("toggle", (e) => { if (e.target.matches?.("details.roomx")) ui.roomOpen = e.target.open; }, true);
$("#panel").addEventListener("contextmenu", (e) => {
  const li = e.target.closest(".mods li");
  if (!li) return;
  e.preventDefault();
  openMenu({ wall: ui.wall, index: +li.dataset.index }, e.clientX, e.clientY);
});

// ---- room features ------------------------------------------------------------------------
// New windows and doors go where they don't clash with cabinets, if there is such a place.
function addOpening(kind) {
  const d = D();
  const def = OPENING_DEFAULTS[kind];
  const order = isCustom(d)
    ? [...d.shape.ids].sort((a, b) => (d.cab[a] ? 1 : 0) - (d.cab[b] ? 1 : 0))
    : isWalk(d)
    ? (kind === "door" ? ["front", "left", "right", "back"] : ["left", "right", "back", "front"])
    : ["back"];
  const base = collisions(d).length;
  let pick = null;
  for (const wall of order) {
    const L = wallLength(d, wall);
    if (L < def.w) continue;
    for (const frac of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const o = { wall, kind, ...def, at: +Math.max(0, Math.min(L - def.w, L * frac - def.w / 2)).toFixed(2) };
      if (d.openings.some((p) => p.wall === wall && p.at < o.at + o.w + 4 && o.at < p.at + p.w + 4)) continue;
      d.openings.push(o);
      const ok = collisions(d).length === base;
      d.openings.pop();
      if (ok) { pick = o; break; }
    }
    if (pick) break;
  }
  const wall = order[0];
  d.openings.push(pick || { wall, kind, ...def, at: +Math.max(0, (wallLength(d, wall) - def.w) / 2).toFixed(2) });
}
function addObstacle(kind) {
  const d = D();
  const def = OBSTACLE_DEFAULTS[kind];
  const W = isCustom(d) ? shapeBox(d).W : d.walls.back.width;
  if (kind === "column") d.obstacles.push({ kind, ...def, x: +(W - def.w).toFixed(2), z: 0 });
  else d.obstacles.push({ kind, ...def, w: Math.min(W, def.w), x: 0, z: 0 });
}

// ---- the options panel and the hover card beside the picker -------------------------------
// Picking a style opens a panel next to it with that cabinet's sizes, options and full specs,
// so nothing has to be scrolled to. Pointing at a style (or tabbing to it) shows a few facts.
// Both read the same choices as the picker below the cards, so the two always agree.
let flyParts = null; // set each time the picker is drawn
const tipText = {
  custom: () => `<b>Build your own</b><p>Choose your own shelves, rods, drawers and doors, in any width from ${WIDTHS[0]}" to ${WIDTHS[WIDTHS.length - 1]}".</p>`,
  corner: () => `<b>Corner unit</b><p>An L-shaped unit for the corner where two walls of cabinets meet.</p><dl><dt>Sizes</dt><dd>${CORNERS.map((c) => `${c.size}"`).join(", ")} along each wall</dd><dt>Inside</dt><dd>Shelves, hanging or doors</dd><dt>Price</dt><dd>from ${money(Math.min(...CORNERS.flatMap((c) => CORNER_INTERIORS.filter((i) => !i.only || i.only === c.code).map((i) => cornerInfo({ code: c.code, interior: i.id }).price))))}</dd></dl>`,
  filler: () => `<b>Filler strip</b><p>Closes a gap between the cabinets and a wall. Cut to fit on site.</p><dl><dt>Width</dt><dd>${FILLER_MIN}" to ${FILLER_MAX}"</dd><dt>Price</dt><dd>${money(moduleInfo({ style: "filler", w: 3, depth: ui.depth, hinge: "L" }).price)}</dd></dl>`,
};
function tipHtml(id) {
  if (tipText[id]) return tipText[id]();
  const g = styleSummary(id, ui.depth);
  if (!g) return "";
  const w = g.widths;
  return `<b>${esc(g.name)}</b><span class="tip-group">${esc(g.group)}</span>
    <dl><dt>Inside</dt><dd>${g.inside.map(esc).join(", ")}</dd>
      <dt>Widths</dt><dd>${w.length > 4 ? `${w[0]}" to ${w[w.length - 1]}" (${w.length} sizes)` : w.map((x) => `${x}"`).join(", ")}</dd>
      <dt>Depth</dt><dd>${g.depths.join(" or ")}${g.onlyDeep || g.onlyShallow ? " only" : ""}</dd>
      <dt>Price</dt><dd>${g.from === g.to ? money(g.from) : `${money(g.from)} to ${money(g.to)}`}${PRICES_ARE_SAMPLE ? " (sample)" : ""}</dd></dl>`;
}
// Put a floating box beside the picker, level with the card it belongs to.
function placeBeside(el, id) {
  const card = $(`#panel .cards [data-style="${id}"]`);
  if (innerWidth <= 720 || !card) { el.style.left = el.style.top = ""; return; } // phones: a sheet along the bottom (CSS)
  const pr = $("#panel").getBoundingClientRect(), cr = card.getBoundingClientRect();
  el.style.left = `${Math.round(pr.right + 10)}px`;
  el.style.top = `${Math.round(Math.max(68, Math.min(cr.top - 10, innerHeight - el.offsetHeight - 10)))}px`;
}
let tipFor = null, tipShow = 0, tipHide = 0;
function showTip(id) {
  clearTimeout(tipHide);
  if (ui.fly || tipFor === id) return;
  const el = $("#tip"), html = tipHtml(id);
  if (!html) return;
  el.innerHTML = `${html}<p class="tip-more">Click for sizes, parts and options</p>`;
  el.hidden = false;
  tipFor = id;
  placeBeside(el, id);
  $(`#panel .cards [data-style="${id}"]`)?.setAttribute("aria-describedby", "tip");
}
function hideTip() {
  clearTimeout(tipShow); clearTimeout(tipHide);
  if (tipFor) $(`#panel .cards [data-style="${tipFor}"]`)?.removeAttribute("aria-describedby");
  tipFor = null;
  $("#tip").hidden = true;
}
const CAN_HOVER = matchMedia("(hover: hover)").matches;
$("#panel").addEventListener("mouseover", (e) => {
  const card = e.target.closest?.(".card[data-style]");
  if (!card || !CAN_HOVER) return;
  clearTimeout(tipHide); clearTimeout(tipShow);
  tipShow = setTimeout(() => showTip(card.dataset.style), tipFor ? 160 : 320); // a pause, so passing over a card shows nothing
});
$("#panel").addEventListener("mouseout", (e) => {
  if (!e.target.closest?.(".card[data-style]")) return;
  clearTimeout(tipShow);
  tipHide = setTimeout(hideTip, 380); // time to move the pointer onto the card's facts
});
$("#tip").addEventListener("mouseenter", () => clearTimeout(tipHide));
$("#tip").addEventListener("mouseleave", () => { tipHide = setTimeout(hideTip, 200); });
$("#panel").addEventListener("focusin", (e) => {
  const card = e.target.closest?.(".card[data-style]");
  if (card && card.matches(":focus-visible")) showTip(card.dataset.style); else if (tipFor && !card) hideTip();
});
$("#panel").addEventListener("focusout", (e) => { if (e.target.closest?.(".card[data-style]")) tipHide = setTimeout(hideTip, 120); });

function drawFly() {
  const el = $("#fly");
  const p = flyParts;
  if (!ui.fly || !p) { el.hidden = true; return; }
  if (tipFor) hideTip();
  const regular = !p.custom && !p.filler && !p.corner;
  const m = regular ? { style: ui.style, w: ui.width, depth: ui.depth, hinge: "L" } : p.filler ? { style: "filler", w: p.fw, depth: ui.depth, hinge: "L" } : null;
  const sp = m ? moduleSpecs(m) : null;
  const cc = p.corner ? cornerByCode[p.cn.code] : null;
  const title = regular ? styleById[ui.style].name : p.custom ? "Build your own" : p.filler ? "Filler strip" : "Corner unit";
  const pic = p.corner ? `<svg viewBox="0 0 40 64" class="mini corner-ico"><path d="M5 12h30v14H19v26H5z"/><path d="M19 26L5 12" class="thin"/></svg>`
    : icon(p.custom ? { shelves: [52, 70], rods: [43], drawers: false } : moduleInfo(m).look, p.filler ? 5 : ui.width);
  const row = (k, v) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : "");
  const specs = sp
    ? `<dl class="specs">${row("Size", esc(sp.size))}${row("Inside", sp.inside.map(esc).join("<br>"))}${row("Holds", sp.holds.map(esc).join("<br>"))}${row("Clear space", esc(sp.opening))}${row("Built with", esc(sp.toe))}${row("Closet code", esc(sp.code))}</dl>
       <details data-keep="flyParts" ${ui.open.flyParts ? "open" : ""}><summary>Parts (${sp.parts.reduce((a, x) => a + x.qty, 0)})</summary><ul class="fly-parts">${sp.parts.map((x) => `<li><span>${esc(x.part)}</span><b>× ${x.qty}</b></li>`).join("")}</ul></details>`
    : p.corner
      ? `<dl class="specs">${row("Size", `${cc.size}" along each wall × ${DEPTHS[cc.depth].inches}" deep × ${HEIGHT}" high`)}${row("Inside", esc(p.preview.name))}${row("Closet code", esc(p.preview.code))}</dl>
         <details data-keep="flyParts" ${ui.open.flyParts ? "open" : ""}><summary>Parts (${p.preview.parts.reduce((a, [, q]) => a + q, 0)})</summary><ul class="fly-parts">${p.preview.parts.map(([part, q]) => `<li><span>${esc(part)}</span><b>× ${q}</b></li>`).join("")}</ul></details>`
      : `<p class="tiny">You choose the shelves, rods, drawers and doors in the next step. The price follows what you put in.</p>`;
  const options = p.corner ? p.cornerPick
    : p.filler ? `<h3>Width</h3>${p.fillerPick}`
    : `<h3>Width</h3><div class="chips">${p.widthChips}</div><h3>Depth</h3><div class="segs">${p.depthBtns}</div>`;
  el.innerHTML = `
    <div class="fly-head">${pic}<div><b>${esc(title)}</b><span>${p.preview.price == null ? esc(p.preview.code) : `${esc(p.preview.code)} · ${money(p.preview.price)}${PRICES_ARE_SAMPLE ? " sample" : ""}`}</span></div>
      <button class="icon-btn" data-do="closefly" title="Close" aria-label="Close these options">×</button></div>
    ${options}
    <h3>Specs</h3>
    ${specs}
    <div class="fly-acts">
      <button class="btn primary full" data-do="add" ${p.addOff ? "disabled" : ""}>${p.addLabel}</button>
      ${regular ? `<button class="btn ghost full" data-do="addcustom" title="Adds it, then opens the editor for shelves, rods, drawers and doors">Add and change the interior…</button>` : ""}
    </div>`;
  el.hidden = false;
  polish(el);
  placeBeside(el, ui.style);
}
// Putting the panel away doesn't redraw the picker, so a click that lands there still counts.
function closeFly() {
  if (!ui.fly) return;
  const el = $("#fly");
  const had = el.contains(document.activeElement);
  ui.fly = false;
  el.hidden = true;
  document.querySelectorAll("#panel .card[aria-expanded]").forEach((c) => c.setAttribute("aria-expanded", "false"));
  if (had) $("#panel .cards .card.on")?.focus({ preventScroll: true }); // back to the card that opened it
}
$("#fly").addEventListener("toggle", (e) => {
  const k = e.target.dataset?.keep;
  if (k) ui.open[k] = e.target.open;
  placeBeside($("#fly"), ui.style); // it just got taller or shorter: keep all of it on screen
}, true);
$("#fly").addEventListener("keydown", (e) => {
  if (e.key === "Escape") { e.stopPropagation(); return closeFly(); }
  if (e.key !== "Tab") return;
  const items = [...$("#fly").querySelectorAll("select, button, input, summary")].filter(canFocus);
  const edge = e.shiftKey ? items[0] : items[items.length - 1];
  if (document.activeElement !== edge && document.activeElement !== $("#fly")) return;
  e.preventDefault();
  (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (tipFor) hideTip(); else if (ui.fly && !$("dialog[open]")) closeFly(); } });
// a click anywhere else puts the panel away
document.addEventListener("pointerdown", (e) => {
  if (!ui.fly || e.target.closest("#fly, #panel .cards, dialog, #ctx, #tip")) return;
  closeFly();
});
$("#panel").addEventListener("scroll", () => { if (ui.fly) placeBeside($("#fly"), ui.style); if (tipFor) hideTip(); }, { passive: true });
addEventListener("resize", () => { if (ui.fly) placeBeside($("#fly"), ui.style); });

// ---- module actions (list buttons and the right-click menu) ------------------------------
// Returns the module's new place, or null if it was removed.
function modAction(at, act, value) {
  const d = D();
  const mods = d.walls[at.wall]?.modules;
  const i = at.index;
  const m = mods?.[i];
  if (!m) return null;
  let to = { ...at };
  const code = moduleInfo(m).code, wallName = wallRef(at.wall);
  if (act === "remove") { mods.splice(i, 1); ui.selected = null; ui.say = `${code} removed from ${wallName}.`; return null; }
  if (act === "left" && i > 0) { swapPlaces(d, at.wall, i - 1); to.index = i - 1; }
  if (act === "right" && i < mods.length - 1) { swapPlaces(d, at.wall, i); to.index = i + 1; }
  if (act === "hinge") m.hinge = m.hinge === "R" ? "L" : "R";
  if (act === "dup") { const c = JSON.parse(JSON.stringify(m)); delete c.pos; mods.splice(i + 1, 0, c); to.index = i + 1; } // right after it
  if (act === "fwidth") m.w = clampFiller(value);
  if (act === "addfiller") {
    const g = wallGeometry(d)[at.wall], free = g.free;
    const w = clampFiller(free >= FILLER_MIN ? Math.min(free, 3) : 3);
    const k = value === "L" ? i : i + 1;
    const f = { style: "filler", w, depth: m.depth, hinge: "L" };
    if (value === "L") { // just before it, in the gap if there is one, else it moves along to make room
      const prevEnd = i ? g.xs[i - 1] + mods[i - 1].w : g.runStart;
      f.pos = Math.max(0, Math.max(prevEnd, g.xs[i] - w) - g.runStart);
    }
    mods.splice(k, 0, f);
    to.index = k;
    if (free < w) toast(`The wall has only ${Math.max(0, free)}" free. Narrow the filler or a module.`);
  }
  if (act === "towall") { mods.splice(i, 1); delete m.pos; d.walls[value].modules.push(m); to = { wall: value, index: d.walls[value].modules.length - 1 }; }
  if (act === "style") {
    delete m.custom;
    m.style = value;
    const s = styleById[value];
    if (!s.widths.includes(m.w)) m.w = s.widths.reduce((a, w) => (Math.abs(w - m.w) < Math.abs(a - m.w) ? w : a));
  }
  if (act === "width") {
    m.w = +value;
    if (m.custom) {
      if (m.custom.shoe && !CUSTOM_SHOE_WIDTHS.includes(m.w)) { m.custom.shoe = false; toast(`Shoe racks don’t come ${m.w}" wide, so it was taken out.`); }
    } else if (!styleById[m.style].widths.includes(m.w)) m.style = "5s";
  }
  if (act === "depth") {
    const old = setModuleDepth(m, value);
    if (old) toast(`${old} isn’t made ${DEPTHS[value].label}, so it became ${styleById[m.style].name.toLowerCase()}.`);
  }
  ui.selected = to; ui.wall = to.wall;
  // for screen readers: where the cabinet is now (read out once the change is accepted)
  const n = d.walls[to.wall].modules.length;
  if (act === "left" || act === "right") ui.say = `${code} is now number ${to.index + 1} of ${n} on ${wallName}.`;
  if (act === "dup") ui.say = `${code} duplicated. ${n} cabinets on ${wallName}.`;
  if (act === "towall") ui.say = `${code} moved to ${wallRef(to.wall)}.`;
  if (act === "addfiller") ui.say = `Filler added on the ${value === "L" ? ends(at.wall).lo : ends(at.wall).hi} side of ${code}.`;
  return to;
}

// ---- interior editor ------------------------------------------------------------------------
// Shelves, rods, drawers, shoe rack and doors for one module, all from catalog parts.
let iv = null; // { at, w, depth, c }
function openInterior(at) {
  const m = D().walls[at.wall]?.modules[at.index];
  if (!m || styleById[m.style].filler) return;
  closeMenu();
  iv = { at, style: m.style, w: m.w, depth: m.depth, c: normalizeCustom(m.custom || customFromLook(moduleInfo(m).look)) };
  renderInterior();
  $("#interiorDlg").showModal();
}
const lockedShelf = (y) => iv.c.drawers && y === DRAWER_TOP;
// Shelf and rod heights are kept from the room's floor, but shown the way a cabinet is measured:
// inside it, up from the cabinet's own floor (above the toe kick and the bottom panel).
const inside = (y) => +(y - INSIDE_FLOOR).toFixed(2);
function ivGraphic() {
  const { w, c } = iv;
  const yy = (v) => HEIGHT - v;
  const items = [
    ...c.shelves.map((y, i) => ({ k: "shelves", i, y, locked: lockedShelf(y) })),
    ...c.rods.map((y, i) => ({ k: "rods", i, y })),
  ];
  const doors = c.doors ? `<rect x="0.4" y="0.4" width="${w - 0.8}" height="${HEIGHT - (c.drawers ? DRAWER_TOP : TOE) - 0.4}" class="ivdoor ${c.doors}"/>` : "";
  return drawModule(0, w, { ...customLook(c), doors: null }, "", false) + doors + items.map((it) =>
    `<g class="ivh ${it.k}${it.locked ? " locked" : ""}" data-k="${it.k}" data-i="${it.i}">
      <rect x="-1" y="${yy(it.y) - 1.8}" width="${w + 2}" height="3.6" class="hit"/></g>`).join("");
}
function renderInterior() {
  const { w, depth, c } = iv;
  const probs = customProblems(w, depth, c);
  const info = moduleInfo({ style: iv.style || "5s", w, depth, custom: c }); // priced as it will be ordered
  const parts = info.parts;
  const price = info.price;
  const bottom = c.drawers ? "drawers" : c.shoe ? "shoe" : "none";
  const list = (k, label) => c[k].map((y, i) => lockedShelf(y)
    ? `<div class="iv-item locked"><span>Shelf over the drawers</span><span>${inside(y)}"</span></div>`
    : `<div class="iv-item"><span>${label}</span>${num(`step="${SNAP}" min="${INSIDE_FLOOR % SNAP}" max="${INSIDE_H}" data-iv="${k}" data-i="${i}" aria-label="${label} ${i + 1} height inside the cabinet, inches"`, inside(y))}<button class="icon-btn del" data-iv="del" data-k="${k}" data-i="${i}" title="Remove" aria-label="Remove ${label.toLowerCase()} ${i + 1} at ${inside(y)} inches">×</button></div>`).join("");
  keepFocus(() => drawInterior(list, { w, depth, c, probs, info, parts, price, bottom }));
  polish($("#ivBody"));
  $("#ivApply").disabled = probs.length > 0;
}
function drawInterior(list, { w, depth, c, probs, info, parts, price, bottom }) {
  $("#ivBody").innerHTML = `
    <div class="iv-draw"><svg id="ivSvg" aria-hidden="true" viewBox="-4 -5 ${w + 8} ${HEIGHT + 9}"><g id="ivG">${ivGraphic()}</g></svg>
      <p class="tiny">Drag a shelf or rod to move it, or type its height in the list. Heights are measured inside the cabinet, up from its floor. The inside is ${INSIDE_H}" tall: ${HEIGHT}" less the ${TOE}" toe kick and the ${T}" panels top and bottom.</p></div>
    <div class="iv-ctl">
      <div class="ctx-head"><b>${info.code}</b><span>${info.custom ? "" : `Same as the catalog ${esc(info.name.toLowerCase())} · `}${w}" wide · ${DEPTHS[depth].label} · ${money(price)}</span></div>
      <label class="ctx-row"><span>Start from a catalog style</span><select data-iv="from"><option value="">Choose…</option>
        ${STYLES.filter((st) => st.depths.includes(depth)).map((st) => `<option value="${st.id}">${esc(st.name)}</option>`).join("")}</select></label>
      <div class="ctx-row"><span>Doors</span><div class="segs">${[["", "None"], ["solid", "Solid oak"], ["glass", "Glass"]].map(([v, l]) =>
        `<button class="seg ${(c.doors || "") === v ? "on" : ""}" data-iv="doors" data-v="${v}">${l}</button>`).join("")}</div></div>
      <div class="ctx-row"><span>Bottom</span><div class="segs">${[["none", "Open"], ["drawers", "3 drawers"], ["shoe", "Shoe rack"]].map(([v, l]) =>
        `<button class="seg ${bottom === v ? "on" : ""}" data-iv="bottom" data-v="${v}">${l}</button>`).join("")}</div></div>
      <div class="iv-list"><div class="iv-lh"><b>Shelves</b><button class="btn ghost sm" data-iv="add" data-k="shelves">+ Shelf</button></div>
        ${list("shelves", "Shelf") || `<p class="tiny">No shelves.</p>`}</div>
      <div class="iv-list"><div class="iv-lh"><b>Hanging rods</b><button class="btn ghost sm" data-iv="add" data-k="rods">+ Rod</button></div>
        ${list("rods", "Rod") || `<p class="tiny">No rods.</p>`}</div>
      <div role="status">${iv.note ? `<p class="warn">${esc(iv.note)}</p>` : ""}${probs.length ? probs.map((p) => `<p class="warn">${esc(p)}</p>`).join("")
        : `<p class="ok">Made from ${parts.reduce((a, [, q]) => a + q, 0)} Artisan catalog parts.</p>`}</div>
    </div>`;
}
// Put a new shelf or rod in the biggest open space that can take it. Returns false if none can.
function ivAdd(k) {
  const c = iv.c;
  const lo = c.drawers ? DRAWER_TOP : c.shoe ? SHOE_TOP : TOE + T;
  const marks = [lo, ...c.shelves, ...c.rods, HEIGHT - T].filter((y) => y >= lo).sort((a, b) => a - b);
  const snap = (v) => Math.round(v / SNAP) * SNAP;
  const count = customProblems(iv.w, iv.depth, c).length;
  const gaps = [];
  for (let i = 1; i < marks.length; i++) if (marks[i] > marks[i - 1]) gaps.push([marks[i - 1], marks[i]]);
  gaps.sort((p, q) => q[1] - q[0] - (p[1] - p[0]));
  for (const [a, b] of gaps) {
    // clothes on a rod above need their hanging space, so stay below it
    const top = c.rods.includes(b) ? b - ROD_DROP : b;
    const y = k === "rods" ? snap(Math.min(top, b - 3)) : snap((a + top) / 2);
    if (y - a < MIN_GAP || b - y < MIN_GAP) continue;
    const trial = normalizeCustom({ ...c, [k]: [...c[k], y] });
    if (trial[k].length === c[k].length || customProblems(iv.w, iv.depth, trial).length > count) continue;
    iv.c = trial;
    return true;
  }
  return false;
}
$("#ivBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-iv]");
  if (!b) return;
  const c = iv.c, k = b.dataset.iv;
  iv.note = null;
  if (k === "doors") c.doors = b.dataset.v || null;
  if (k === "bottom") {
    if (c.drawers && b.dataset.v !== "drawers") c.shelves = c.shelves.filter((y) => y !== DRAWER_TOP); // the fixed shelf goes with the drawers
    c.drawers = b.dataset.v === "drawers";
    c.shoe = b.dataset.v === "shoe";
    if (c.shoe) { c.shelves = c.shelves.filter((y) => y >= SHOE_TOP); c.rods = c.rods.filter((y) => y >= SHOE_TOP + 24); }
    if (c.drawers) { c.shelves = c.shelves.filter((y) => y > DRAWER_TOP + 1); c.rods = c.rods.filter((y) => y > DRAWER_TOP + 24); }
  }
  if (k === "add") {
    // said inside the editor: a toast would be hidden behind it
    if (!ivAdd(b.dataset.k)) iv.note = b.dataset.k !== "rods" ? "No room for another shelf. Move or remove something first."
      : c.doors && iv.depth !== "D" ? `Doors over hanging clothes need the 23.75" depth. Take the doors off (Doors: None) or make the cabinet 23.75" deep to add a rod.`
      : `No room for another rod: each one needs ${ROD_DROP}" of hanging space below it.`;
    return renderInterior();
  }
  if (k === "del") c[b.dataset.k].splice(+b.dataset.i, 1);
  iv.c = normalizeCustom(c);
  renderInterior();
});
$("#ivBody").addEventListener("change", (e) => {
  const t = e.target;
  iv.note = null;
  if (t.dataset.iv === "from" && t.value) iv.c = customFromLook(styleById[t.value].look());
  else if (t.dataset.iv === "shelves" || t.dataset.iv === "rods") iv.c[t.dataset.iv][+t.dataset.i] = Math.round(((+t.value || 0) + INSIDE_FLOOR) / SNAP) * SNAP;
  else return;
  iv.c = normalizeCustom(iv.c);
  renderInterior();
});
let ivDrag = null;
$("#ivBody").addEventListener("pointerdown", (e) => {
  const h = e.target.closest(".ivh");
  if (!h || h.classList.contains("locked")) return;
  const svg = $("#ivSvg");
  ivDrag = { k: h.dataset.k, i: +h.dataset.i, svg };
  svg.setPointerCapture(e.pointerId);
  e.preventDefault();
});
$("#ivBody").addEventListener("pointermove", (e) => {
  if (!ivDrag) return;
  const { svg, k, i } = ivDrag;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  const y = Math.max(TOE + T + 1, Math.min(HEIGHT - T - 1, Math.round((HEIGHT - p.y) / SNAP) * SNAP));
  if (iv.c[k][i] === y) return;
  iv.c[k][i] = y;
  $("#ivG").innerHTML = ivGraphic();
});
const ivDrop = () => { if (!ivDrag) return; ivDrag = null; iv.c = normalizeCustom(iv.c); renderInterior(); };
$("#ivBody").addEventListener("pointerup", ivDrop);
$("#ivBody").addEventListener("pointercancel", ivDrop);
$("#ivApply").addEventListener("click", () => {
  const m = D().walls[iv.at.wall]?.modules[iv.at.index];
  if (!m || customProblems(iv.w, iv.depth, iv.c).length) return;
  m.custom = normalizeCustom(iv.c);
  $("#interiorDlg").close();
  ui.selected = iv.at; ui.wall = iv.at.wall;
  commit();
  const info = moduleInfo(m);
  toast(info.custom ? `${info.name}. The parts list is updated.` : `That matches the catalog ${info.name.toLowerCase()}, ${info.code}.`);
});

// ---- right-click menu ----------------------------------------------------------------------
let menuAt = null;
let menuNote = ""; // why the last change asked for in the menu was refused
function closeMenu() {
  menuNote = "";
  const el = $("#ctx");
  const had = !el.hidden && el.contains(document.activeElement);
  el.hidden = true; menuAt = null;
  if (had) ($("#panel .mods li.sel [data-act=more]") || $("#addBtn"))?.focus({ preventScroll: true }); // back to where the keyboard was
}
function openMenu(at, x, y) {
  menuNote = "";
  menuAt = at;
  if (!at.corner) { ui.selected = { wall: at.wall, index: at.index }; ui.wall = at.wall; render(); }
  renderMenu();
  const el = $("#ctx");
  el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  [...el.querySelectorAll("select, button, input")].find(canFocus)?.focus({ preventScroll: true });
}
function renderMenu() {
  keepFocus(drawMenu);
  if (!menuAt) return;
  const el = $("#ctx");
  if (menuNote) el.querySelector(".ctx-head")?.insertAdjacentHTML("afterend", `<p class="warn ctx-note" role="alert">${esc(menuNote)}</p>`);
  el.setAttribute("aria-label", `Options for ${el.querySelector(".ctx-head b")?.textContent || "this cabinet"}`);
  polish(el);
}
function drawMenu() {
  const d = D();
  const at = menuAt;
  if (!at) return;
  if (at.corner) {
    const c = d.corners[at.wall];
    if (!c) return closeMenu();
    const info = cornerInfo(c);
    const other = at.wall === "left" ? "right" : "left";
    const opts = CORNERS.flatMap((cc) => CORNER_INTERIORS.filter((i) => !i.only || i.only === cc.code).map((i) =>
      `<option value="${cc.code}|${i.id}" ${c.code === cc.code && c.interior === i.id ? "selected" : ""}>${cc.code} · ${cc.size}" · ${i.name}</option>`)).join("");
    $("#ctx").innerHTML = `
      <div class="ctx-head"><b>${info.code}</b><span>${esc(info.name)} · ${money(info.price)}</span></div>
      <label class="ctx-row"><span>Corner</span><select data-cact="corner">${opts}</select></label>
      <div class="ctx-acts">${cornerFree(d, other) ? `<button data-cact="cmove">Move to the back-${other} corner</button>` : ""}<button data-cact="remove" class="danger">Remove corner</button></div>
      ${cornerFree(d, other) ? "" : `<p class="ctx-note">To move it to the back-${other} corner, turn on cabinets on the ${other} wall first.</p>`}`;
    return;
  }
  const m = d.walls[at.wall].modules[at.index];
  if (!m) return closeMenu();
  const info = moduleInfo(m);
  const st = styleById[m.style];
  const n = d.walls[at.wall].modules.length;
  const otherWallBtns = walls().filter((k) => k !== at.wall).map((k) => `<button data-cact="towall" data-v="${k}">To ${WALL_NAMES[k].toLowerCase()}</button>`).join("");
  if (st.filler) {
    $("#ctx").innerHTML = `
      <div class="ctx-head"><b>${info.code}</b><span>Filler strip · ${esc(WALL_NAMES[at.wall])} · ${money(info.price)}</span></div>
      <label class="ctx-row"><span>Width (${FILLER_MIN}–${FILLER_MAX}")</span><input type="number" min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" value="${m.w}" data-cact="fwidth"></label>
      <p class="ctx-note">Fillers close the gap between the modules and a wall. Artisan cuts them to fit on site.</p>
      <div class="ctx-acts">
        <button data-cact="left" ${at.index === 0 ? "disabled" : ""}>${ends(at.wall).moveLo}</button>
        <button data-cact="right" ${at.index === n - 1 ? "disabled" : ""}>${ends(at.wall).moveHi}</button>
        ${otherWallBtns}
        <button data-cact="remove" class="danger">Remove</button>
      </div>`;
    return;
  }
  const styleOpts = (m.custom ? `<option value="" selected>Custom interior</option>` : "") + GROUPS.map((g) => {
    const list = STYLES.filter((s) => s.group === g && s.depths.includes(m.depth));
    return list.length ? `<optgroup label="${g}">${list.map((s) => `<option value="${s.id}" ${!m.custom && s.id === m.style ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</optgroup>` : "";
  }).join("");
  const widths = WIDTHS.map((w) => `<button class="chip ${w === m.w ? "on" : ""}" data-cact="width" data-v="${w}" ${m.custom || st.widths.includes(w) ? "" : "disabled"}>${w}"</button>`).join("");
  const hasDoors = m.custom ? m.custom.doors : st.hinged;
  const depths = Object.entries(DEPTHS).map(([k, v]) => `<button class="seg ${m.depth === k ? "on" : ""}" data-cact="depth" data-v="${k}">${v.label}</button>`).join("");
  const otherWalls = walls().filter((k) => k !== at.wall);
  $("#ctx").innerHTML = `
    <div class="ctx-head"><b>${info.code}</b><span>${m.custom ? esc(info.name) + " · " : ""}${esc(WALL_NAMES[at.wall])} · ${money(info.price)}</span></div>
    <label class="ctx-row"><span>Style</span><select data-cact="style">${styleOpts}</select></label>
    <button class="btn ghost full sm" data-cact="interior">Customize interior…</button>
    <div class="ctx-row"><span>Width</span><div class="chips">${widths}</div></div>
    <div class="ctx-row"><span>Depth</span><div class="segs">${depths}</div></div>
    ${hasDoors && m.w <= 24 ? `<div class="ctx-row"><span>Door hinge</span><div class="segs">
      <button class="seg ${m.hinge !== "R" ? "on" : ""}" data-cact="hinge" data-v="L">Left</button>
      <button class="seg ${m.hinge === "R" ? "on" : ""}" data-cact="hinge" data-v="R">Right</button></div></div>` : ""}
    <div class="ctx-acts">
      <button data-cact="left" ${at.index === 0 ? "disabled" : ""}>${ends(at.wall).moveLo}</button>
      <button data-cact="right" ${at.index === n - 1 ? "disabled" : ""}>${ends(at.wall).moveHi}</button>
      ${otherWalls.map((k) => `<button data-cact="towall" data-v="${k}">To ${WALL_NAMES[k].toLowerCase()}</button>`).join("")}
      <button data-cact="dup">Duplicate</button>
      <button data-cact="addfiller" data-v="L">${ends(at.wall).fillLo}</button>
      <button data-cact="addfiller" data-v="R">${ends(at.wall).fillHi}</button>
      <button data-cact="remove" class="danger">Remove</button>
    </div>`;
}
// The menu's module or corner is still there (the room can change while the menu is open).
function menuOk() {
  const at = menuAt, d = D();
  if (!at) return false;
  if (at.corner) return !!d.corners[at.wall] && isWalk(d) && d.cab.back && !!d.cab[at.wall];
  return walls().includes(at.wall) && !!d.walls[at.wall].modules[at.index];
}
function menuAct(act, v) {
  const d = D();
  if (!menuOk()) return closeMenu();
  if (act === "towall" && !walls().includes(v)) return closeMenu();
  if (menuAt.corner) {
    if (act === "remove") { d.corners[menuAt.wall] = null; closeMenu(); return commit(); }
    if (act === "cmove") {
      const to = menuAt.wall === "left" ? "right" : "left";
      const from = menuAt.wall;
      if (!moveCorner(d, from, to)) return;
      ui.say = `${cornerInfo(d.corners[to]).code} moved to the back-${to} corner.`;
      menuAt = { wall: to, corner: true }; // before the redraw, which closes a menu whose unit is gone
      ui.selCorner = to;
      if (!commit()) { menuAt = { wall: from, corner: true }; ui.selCorner = from; menuNote = `It can’t go in the back-${to} corner: ${ui.refused || "it would overlap the cabinets there."}`; return renderMenu(); }
      menuNote = ""; ui.corner.side = to;
      return renderMenu();
    }
    if (act === "corner") { const [code, interior] = v.split("|"); d.corners[menuAt.wall] = { code, interior }; }
    commit(); return renderMenu();
  }
  if (act === "hinge") { const m = d.walls[menuAt.wall].modules[menuAt.index]; if (m.hinge === v || (!m.hinge && v === "L")) return; }
  if (act === "interior") return openInterior({ ...menuAt });
  if (act === "style" && !v) return;
  const to = modAction(menuAt, act, v);
  if (!commit()) {
    // say why right here: the message at the bottom of the screen is easy to miss behind the menu
    const what = act === "depth" ? `It can’t be ${DEPTHS[v].label} here` : act === "width" ? `It can’t be ${v}" wide here` : "That change doesn’t fit";
    const other = act === "depth" && / wall would be over by /.test(ui.refused || "") && !(ui.refused || "").toLowerCase().includes(WALL_NAMES[menuAt.wall].toLowerCase());
    menuNote = `${what}: ${ui.refused || "it would overlap something."}${other ? " A deeper cabinet here reaches further along that wall, so make room there first." : ""}`;
    return renderMenu();
  }
  menuNote = "";
  if (!to) return closeMenu();
  menuAt = to;
  renderMenu();
}
$("#ctx").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cact]");
  if (b && !b.disabled) menuAct(b.dataset.cact, b.dataset.v);
});
$("#ctx").addEventListener("change", (e) => {
  if (e.target.dataset.cact) menuAct(e.target.dataset.cact, e.target.value);
});
document.addEventListener("pointerdown", (e) => { if (!$("#ctx").hidden && !e.target.closest("#ctx") && !e.target.closest("#view3d")) closeMenu(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
// Tab stays inside the open menu; Escape closes it and returns to the list.
$("#ctx").addEventListener("keydown", (e) => {
  if (e.key !== "Tab") return;
  const items = [...$("#ctx").querySelectorAll("select, button, input")].filter(canFocus);
  const edge = e.shiftKey ? items[0] : items[items.length - 1];
  if (document.activeElement !== edge) return;
  e.preventDefault();
  (e.shiftKey ? items[items.length - 1] : items[0])?.focus();
});
addEventListener("resize", closeMenu);

// A typed size kept within lo..hi. `say()` explains it when the number had to be changed, so a
// typo such as 4072 doesn't quietly become 400.
function bounded(input, lo, hi, def, what) {
  const raw = +input.value;
  const v = Math.max(lo, Math.min(hi, raw || def));
  const off = input.value.trim() !== "" && raw !== v;
  return { v, say: () => off && toast(`${what} can be ${lo}" to ${hi}", so it is set to ${v}".`) };
}
// Tapping a number field picks its whole value, so typing replaces it instead of adding to it.
function pickNumber(e) {
  const t = e.target;
  if (t.matches?.('input[type="number"]')) setTimeout(() => { if (document.activeElement === t) t.select(); }, 0);
}
function panelChange(e) {
  const t = e.target;
  const d = D();
  if (t.dataset.decor !== undefined) { d.room.decor = t.checked; return commit(); }
  if (t.dataset.fwpick !== undefined) { ui.fillerW = clampFiller(t.value); return render(); }
  if (t.dataset.lead !== undefined) {
    const lead = setRunLead(d, ui.wall, +t.value);
    ui.say = `The cabinets on ${wallRef(ui.wall)} now start ${lead}" along.`;
    return commit();
  }
  if (t.dataset.cab) {
    const k = t.dataset.cab;
    if (!t.checked && walls().length === 1) { t.checked = true; return toast("A walk-in needs cabinets on at least one wall."); }
    d.cab[k] = t.checked;
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    ui.selected = null;
    return commit({ room: true });
  }
  if (t.dataset.wlen !== undefined) {
    const i = +t.dataset.wlen;
    const want = bounded(t, 6, 600, 0, "A wall");
    if (!setShapeWallLength(d, i, want.v)) { toast("That length doesn’t fit with the other walls. Change the wall after it first."); return render(); }
    return commit({ room: true }), want.say();
  }
  if (t.dataset.roomw !== undefined) { const b = bounded(t, 24, 400, 96, isWalk(d) ? "The room width" : "The closet width"); d.walls.back.width = b.v; return commit({ room: true }), b.say(); }
  if (t.dataset.roomd !== undefined) { const b = bounded(t, 36, 400, 72, "The room depth"); d.walls.left.width = d.walls.right.width = b.v; return commit({ room: true }), b.say(); }
  if (t.dataset.ceiling !== undefined) { const b = bounded(t, CEILING.min, CEILING.max, CEILING.def, "The ceiling height"); d.ceiling = b.v; return commit({ room: true }), b.say(); }
  if (t.dataset.slope) {
    const k = t.dataset.slope;
    if (k === "wall") d.slope = t.value ? { wall: t.value, knee: d.slope?.knee ?? 48, run: d.slope?.run ?? 36 } : null;
    else if (d.slope) d.slope[k] = Math.max(k === "knee" ? 24 : 6, Math.min(k === "knee" ? d.ceiling : 400, +t.value || 0));
    return commit({ room: true });
  }
  const orow = t.closest("[data-oi]");
  if (orow && t.dataset.o) {
    const o = d.openings[+orow.dataset.oi];
    const k = t.dataset.o;
    if (k === "wall" || k === "swing") o[k] = t.value;
    else o[k] = Math.max(0, +t.value || 0);
    tidyOpening(d, o); // stays on its wall, no wider than it, no taller than a ceiling can be
    return commit({ room: true });
  }
  const brow = t.closest("[data-bi]");
  if (brow && t.dataset.b) {
    const b = d.obstacles[+brow.dataset.bi];
    b[t.dataset.b] = Math.max(t.dataset.b === "w" || t.dataset.b === "d" ? 1 : 0, +t.value || 0);
    tidyObstacle(b);
    return commit({ room: true });
  }
  if (t.dataset.wallthick !== undefined) {
    d.wallT = Math.max(WALL_T.min, Math.min(WALL_T.max, +t.value || WALL_T.def));
    return commit({ room: true });
  }
  if (t.dataset.walldepth) {
    const k = t.dataset.walldepth;
    if (!Object.hasOwn(DEPTHS, t.value)) return render();
    const swapped = setWallDepth(d, k, t.value);
    if (ui.wall === k) ui.depth = t.value;
    if (swapped.length) toast(`${[...new Set(swapped)].join(", ")} isn’t made ${DEPTHS[t.value].label}, so the nearest style was used.`);
    return commit();
  }
  if (t.dataset.wallwidth) {
    const v = Math.max(15, Math.min(400, +t.value || 0));
    d.walls[t.dataset.wallwidth].width = v;
    return commit();
  }
  if (t.dataset.corner !== undefined) {
    const [code, interior] = t.value.split("|");
    d.corners[t.dataset.corner] = code ? { code, interior } : null;
    return commit();
  }
  const li = t.closest(".mods li");
  if (li) {
    const m = d.walls[ui.wall].modules[+li.dataset.index];
    if (t.dataset.act === "width") {
      modAction({ wall: ui.wall, index: +li.dataset.index }, "width", t.value);
    }
    if (t.dataset.act === "style" && t.value) { m.style = t.value; delete m.custom; }
    if (t.dataset.act === "fwidth") m.w = clampFiller(t.value);
    return commit();
  }
}
$("#panel").addEventListener("change", panelChange);
$("#fly").addEventListener("change", panelChange);
$("#panel").addEventListener("focusin", pickNumber);
$("#fly").addEventListener("focusin", pickNumber);

document.querySelector(".stage-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-view]");
  if (!b) return;
  ui.view = b.dataset.view;
  ui.m2pend = null;
  scene.setMeasuring(ui.measure && ui.view === "3d");
  $("#view3d").hidden = ui.view !== "3d";
  $("#elev").hidden = ui.view === "3d";
  render();
});
$("#elev").addEventListener("contextmenu", (e) => {
  if (ui.measure) { e.preventDefault(); ui.m2pend = null; return render(); }
  const c = e.target.closest("[data-corner]");
  if (c) { e.preventDefault(); return pickCorner(c.dataset.corner, e.clientX, e.clientY); }
  const g = e.target.closest(".mod");
  if (!g) return;
  e.preventDefault();
  openMenu({ wall: g.dataset.wall, index: +g.dataset.index }, e.clientX, e.clientY);
});
$("#elev").addEventListener("click", (e) => {
  if (performance.now() < noClickUntil) return; // the end of a drag, not a click
  if (ui.measure) return measureClick(e);
  const c = e.target.closest("[data-corner]");
  if (c) return pickCorner(c.dataset.corner, e.clientX, e.clientY);
  const g = e.target.closest(".mod");
  if (!g) return;
  pickModule({ wall: g.dataset.wall, index: +g.dataset.index }, e.metaKey || e.ctrlKey || e.shiftKey);
  render();
});
$("#doorsBtn").addEventListener("click", () => { ui.doorsOpen = !ui.doorsOpen; render(); });
$("#lookBtn").addEventListener("click", () => {
  ui.look = !ui.look;
  if (ui.look && ui.measure) { ui.measure = false; scene.setMeasuring(false); }
  scene.setLook(ui.look);
  render();
  if (ui.look) toast(TOUCH ? "Drag to look around, or tap “Use phone motion”. Step back to see more." : "Drag to look around the closet. Scroll to step back and see more.");
});
$("#motionBtn").addEventListener("click", async () => {
  const ok = await scene.setMotion(!scene.motion);
  if (!ok && !scene.motion && $("#motionBtn").textContent.startsWith("Use")) toast("Motion isn’t available in this browser. Drag to look around instead.");
  render();
});
$("#sketchBtn").addEventListener("click", () => { ui.sketch = !ui.sketch; render(); });
$("#shotBtn").addEventListener("click", () => {
  if (ui.shots.length >= MAX_SHOTS) return toast(`Up to ${MAX_SHOTS} views. Remove one in the send window first.`);
  ui.shots.push({ pose: scene.getPose(), sketch: ui.sketch, doorsOpen: ui.doorsOpen });
  render();
  toast(`View ${ui.shots.length} added. It will be in your PDF and sent with your design.`);
});
$("#shotsField").addEventListener("click", (e) => {
  const b = e.target.closest("[data-shot]");
  if (!b) return;
  ui.shots.splice(+b.dataset.shot, 1);
  renderShots();
  render();
});
// Pictures of the saved views, taken from the design as it is now.
function shotImages() {
  if (!ui.shots.length) return [];
  const imgs = ui.shots.map((s) => scene.renderPose(D(), { doorsOpen: s.doorsOpen, selected: null, sketch: s.sketch }, s.pose));
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch });
  return imgs;
}
function renderShots() {
  $("#shotsField").innerHTML = ui.shots.length
    ? `<span class="lbl">Views for your PDF</span><div class="shots">${shotImages().map((s, i) =>
        `<figure><img src="${s}" alt="View ${i + 1}"><button type="button" data-shot="${i}" title="Remove this view">×</button></figure>`).join("")}</div>`
    : `<span class="lbl">Views for your PDF</span><p class="tiny">Tip: use “Add view to PDF” on the 3D view to include more angles. Without it, the current view is used.</p>`;
}
$("#snapBtn").addEventListener("click", () => download(snapshot(), "artisan-closet.png"));
$("#photoBtn").addEventListener("click", () => {
  $("#photoImg").src = snapshot({ sketch: false }); // the full-colour picture, even from the line drawing
  $("#photoDlg").showModal();
});
$("#photoDownload").addEventListener("click", () => download($("#photoImg").src, "artisan-closet.png"));

$("#summary").addEventListener("toggle", (e) => { const k = e.target.dataset?.keep; if (k) ui.open[k] = e.target.open; }, true);
$("#summary").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "sendBtn2") openSend();
  if (b.id === "shareBtn") {
    const url = `${location.origin}${location.pathname}#${encode(D())}`;
    record("share");
    navigator.clipboard?.writeText(url).then(() => toast("Link copied"), () => prompt("Copy this link", url));
  }
  if (b.id === "ownBtn") {
    const own = ownDesign();
    const asideId = find(lib, lib.aside) ? lib.aside : null; // it was one of the saved designs
    if (asideId && !openDesign(asideId)) return;
    try { localStorage.removeItem(OWN_KEY); } catch { /* ignore */ }
    saveLib((l) => { l.aside = null; });
    if (asideId || !own) return render();
    ui.design = own;
    ui.selected = null;
    ui.shots = []; ui.m2 = {}; ui.m2pend = null; ui.vb = {};
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    lastGood = null; // take it as it was saved
    viaLink = false;
    commit();
    baseline = encode(D());
    return toast("Your own design is back. Undo returns to the shared one.");
  }
  if (b.id === "saveBtn") askName({});
  if (b.id === "renameBtn") askName({ id: ui.docId });
  if (b.id === "copyBtn") saveCopy();
  if (b.id === "libBtn2") openLib();
  if (b.id === "resetBtn") newDesign();
});
$("#sendBtn").addEventListener("click", openSend);

// ---- send to Artisan ---------------------------------------------------------------------
function snapshot({ sketch = ui.sketch } = {}) {
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: null, sketch });
  const url = scene.snapshot();
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch });
  return url;
}

// What is being sent: null for the design on screen, or the saved designs ticked in My designs.
let sending = null;
function openSend(ids) {
  sending = null;
  if (Array.isArray(ids)) {
    syncDoc();
    const picked = cartOf(lib, ids);
    if (!picked.cards.length) return;
    if (!(picked.cards.length === 1 && picked.cards[0].id === ui.docId)) sending = picked; // just the open one: the usual window, with its views
  }
  if (!sending && !lineItems(D()).length) return;
  const n = sending?.cards.length;
  const others = lib.items.length - (ui.docId ? 1 : 0);
  const issues = sending ? sending.cards.flatMap((c) => problems(c.design).map((p) => (n > 1 ? `${c.name}: ${p}` : p))) : problems(D());
  const warn = issues.length ? `<div class="warn-box" role="alert"><b>${issues.length === 1 ? "There is a problem to fix" : `There are ${issues.length} problems to fix`}</b>
      ${issues.slice(0, 3).map((p) => `<p class="warn">${esc(p)}</p>`).join("")}${issues.length > 3 ? `<p class="tiny">…and ${issues.length - 3} more.</p>` : ""}
      <p class="tiny">You can still send it. Artisan will see ${issues.length === 1 ? "this problem" : "these problems"} in the email and help you sort ${issues.length === 1 ? "it" : "them"} out, and the price may change. Or go back and fix ${issues.length === 1 ? "it" : "them"} first.</p></div>` : "";
  $("#sendTitle").textContent = sending ? (n === 1 ? "Send this closet to Artisan" : `Send ${n} closets to Artisan`) : "Send your design to Artisan";
  $("#sendWhat").innerHTML = warn + (sending
    ? `<ul class="lines">${sending.cards.map((c) => `<li><span><b>${esc(c.name)}</b><i>${esc(c.layout)} · ${c.modules} module${c.modules === 1 ? "" : "s"}</i></span><em>${money(c.total)}</em></li>`).join("")}</ul>
       ${n > 1 ? `<p class="send-total"><span>Together${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</span><b>${money(sending.total)}</b></p>` : ""}`
    : others > 0 && !$("#libDlg").open ? `<p class="tiny">Sending more than one closet? <button type="button" class="link" id="sendMore">Choose them in My designs</button></p>` : "");
  $("#shotsField").hidden = !!sending;
  if (!sending) renderShots();
  $("#sendDlg").showModal();
}
$("#sendWhat").addEventListener("click", (e) => {
  if (e.target.id !== "sendMore") return;
  $("#sendDlg").close();
  if (ui.docId) cart.add(ui.docId);
  openLib();
});

// The lines that describe one closet in the email.
// (The link to open the design goes at the top of the email, where a cut can't reach it.)
function designLines(d, { parts = true, modules = true } = {}) {
  const geo = wallGeometry(d);
  return [
    `Layout: ${layoutName(d)}`,
    `Color: ${finishText(d)}`,
    `Room: ${roomText(d)}, ceiling ${d.ceiling}"${d.slope ? `, sloping down to ${d.slope.knee}" at the ${WALL_NAMES[d.slope.wall].toLowerCase()} over ${d.slope.run}"` : ""}`,
    ...(isCustom(d) ? shapeWalls(d).map((w) => `${WALL_NAMES[w.k]}: ${+w.len.toFixed(2)}"`) : []),
    ...d.openings.filter((o) => isWalk(d) || isCustom(d) || o.wall === "back").map((o) => `${o.kind === "window" ? "Window" : "Door"} on ${wallRef(o.wall)}: ${o.w}" x ${o.h}", ${o.at}" from ${isCustom(d) ? "its start" : `the ${o.wall === "left" || o.wall === "right" ? "back" : "left"}`}${o.kind === "window" ? `, sill ${o.sill}"` : ""}`),
    ...d.obstacles.map((b) => `${b.kind === "column" ? "Column" : `Soffit (bottom ${b.bottom}")`}: ${b.w}" x ${b.d}" at ${b.x}" from the left, ${b.z}" from the back`),
    ...activeWalls(d).map((k) => `${WALL_NAMES[k]} cabinets: ${geo[k].space}" of wall (${geo[k].free}" left open)`),
    ...(problems(d).length ? [``, `PROBLEMS TO SORT OUT`, ...problems(d).map((p) => `- ${p}`)] : []),
    ...(modules ? [``, `MODULES`, ...lineItems(d).map((it) => `- ${it.code}  (${it.wall}, ${it.name})  ${money(it.price)}`)] : []),
    ...(parts ? [``, `PARTS`, ...partsList(d).map((p) => `- ${p.part} x${p.qty}`)] : []),
    ``,
    `Estimated MSRP: ${money(totalPrice(d))}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}`,
  ];
}

const MAILTO_MAX = 1900; // about the longest email link Outlook and Windows pass on whole
// A line of the order that is a cabinet (not the crown, not a filler strip).
function isModuleLine(it) { return !it.crown && it.module?.style !== "filler"; }

// The email. The contact details, the link to each design and the total come first, so an
// email app that cuts a long link short only loses detail the links already carry.
// `parts: false` / `modules: false` leave those lists out, for a request too long for an email link.
function summaryText(form, { parts = true, modules = true } = {}) {
  const n = sending?.cards.length;
  const link = (d) => `${location.origin}${location.pathname}#${encode(d)}`;
  const sample = PRICES_ARE_SAMPLE ? " (sample prices)" : "";
  const lines = [
    n > 1 ? `${n} closet designs from the website` : `New closet design from the website`,
    ``,
    `Name: ${form.name}`, `Email: ${form.email}`, `Phone: ${form.phone || "-"}`, `ZIP: ${form.zip || "-"}`,
    `Installation: ${form.install || "Not sure yet"}`,
    ``,
    ...(n > 1
      ? [`OPEN THE DESIGNS`, ...sending.cards.map((c, i) => `${i + 1}. ${c.name}: ${link(c.design)}`), `TOTAL FOR ALL ${n} CLOSETS: ${money(sending.total)}${sample}`]
      : [`Open the design: ${link(sending ? sending.cards[0].design : D())}`, `Estimated MSRP: ${money(sending ? sending.total : totalPrice(D()))}${sample}`]),
    !sending && ui.shots.length ? `Views saved for the PDF: ${ui.shots.length}` : "",
    form.notes ? `Notes: ${form.notes}` : "",
    ...(parts && modules ? [] : [``, `(The ${modules ? "parts lists are" : "module and parts lists are"} left out to keep this email short. The design links above have everything.)`]),
    ``,
    ...(sending
      ? [
          ...sending.cards.flatMap((c, i) => [``, n > 1 ? `CLOSET ${i + 1} OF ${n}: ${c.name}` : `Design: ${c.name}`, ...designLines(c.design, { parts: parts && n === 1, modules })]),
          ...(n > 1 && parts ? [``, `PARTS FOR ALL ${n} CLOSETS`, ...sending.parts.map((p) => `- ${p.part} x${p.qty}`)] : []),
        ]
      : [docItem() ? `Design: ${docItem().name}` : "", ...designLines(D(), { parts, modules })]),
  ];
  return lines.filter((l) => l !== "").join("\n").replace(/\n(OPEN THE|Open the design|PROBLEMS|MODULES|PARTS|Layout|Estimated|CLOSET \d|\(The )/g, "\n\n$1");
}

$("#sendForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const form = Object.fromEntries(new FormData(e.target));
  const wantsInstall = (form.install || "").startsWith("Yes");
  const n = sending?.cards.length;
  const subject = `${n > 1 ? `${n} closet designs` : "Closet design"}: ${form.name} · ${money(sending ? sending.total : totalPrice(D()))}${wantsInstall ? " · installation requested" : ""}`;
  // counted without the name, email, phone, ZIP or notes: only how big the request is
  record("send", { closets: n || 1, total: sending ? sending.total : totalPrice(D()), modules: sending ? sending.modules : lineItems(D()).filter(isModuleLine).length,
    install: wantsInstall ? "yes" : (form.install || "").startsWith("No") ? "no" : "unsure" });
  // Some email apps cut a long link short. A long request goes without its parts lists, then
  // without its module lists (Artisan rebuilds both from the links, which come first anyway).
  const mailto = (body) => `mailto:${SALES_EMAIL}?cc=${encodeURIComponent(form.email)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const full = summaryText(form);
  let body = full;
  if (mailto(body).length > MAILTO_MAX) body = summaryText(form, { parts: false });
  if (mailto(body).length > MAILTO_MAX) body = summaryText(form, { parts: false, modules: false });
  location.href = mailto(body);
  $("#sendDlg").close();
  if ($("#libDlg").open) $("#libDlg").close();
  // with no email app set up nothing opens, so the text can also be copied and sent by hand
  toast(`Your email app should open with ${n > 1 ? `all ${n} designs` : "the design"}: press send there. Nothing opened? Copy the text and email it to ${SALES_EMAIL}.`, {
    label: "Copy the text",
    run: () => navigator.clipboard?.writeText(`To: ${SALES_EMAIL}\nSubject: ${subject}\n\n${full}`).then(() => toast("Copied. Paste it into an email to Artisan."), () => toast(`Couldn’t copy here. Use Download PDF and email it to ${SALES_EMAIL}.`)),
  });
});
$("#printBtn").addEventListener("click", () => { record("pdf", { closets: sending?.cards.length || 1 }); printSummary(Object.fromEntries(new FormData($("#sendForm")))); });
document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

// Pictures of the closet from several angles, for the PDF.
function autoViews() {
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: null, sketch: ui.sketch });
  const names = isWalk(D()) || isCustom(D()) ? ["overview", "top", "cornerL", "cornerR"] : ["overview", "front", "top", "cornerL"];
  const imgs = names.map((n) => ({ src: scene.renderView(n), name: n === "overview" ? "3D view" : VIEWS[n].name }));
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch });
  return imgs;
}

// The pages for one closet. `open` is the design on screen, which also has the customer's own views and measurements.
function designSheets({ name, design: d, open }, form, many) {
  let views;
  if (open) views = [...shotImages().map((src, i) => ({ src, name: `Your view ${i + 1}` })), ...autoViews()].slice(0, 8);
  else {
    const names = isWalk(d) || isCustom(d) ? ["overview", "top", "cornerL", "cornerR"] : ["overview", "front", "top", "cornerL"];
    const first = scene.renderDesign(d, names[0]); // builds this closet in the 3D view; the caller puts the open one back
    views = [first, ...names.slice(1).map((v) => scene.renderView(v))].map((src, i) => ({ src, name: names[i] === "overview" ? "3D view" : VIEWS[names[i]].name }));
  }
  const drawn = (html, key) => (open ? withMeasures(html, key) : html);
  const room = `${isCustom(d) ? roomText(d) : `${layoutName(d)} · ${roomText(d)}`} · ceiling ${fmtIn(d.ceiling)}`;
  const sheets = [];
  sheets.push({ title: "3D views", body: `
    ${form.name ? `<p>${esc(form.name)} · ${esc(form.email || "")} · ${esc(form.phone || "")}</p>` : ""}
    ${form.install ? `<p><b>Installation:</b> ${esc(form.install)}</p>` : ""}
    <div class="print-shots multi">${views.map((v) => `<figure><img src="${v.src}" class="print-shot"><figcaption>${esc(v.name)}</figcaption></figure>`).join("")}</div>` });
  sheets.push({ title: "Floor plan", body: drawn(planHtml(d, null, { grid: open && ui.grid, clear: true }), "plan") });
  for (const k of activeWalls(d)) sheets.push({ title: `${WALL_NAMES[k]} elevation`, body: drawn(wallSvg(d, k, null), `elev-${k}`) });
  sheets.push({ title: "Modules and parts", body: `
  <p><b>Cabinet color:</b> ${esc(finishText(d))}</p>
  <table class="parts"><thead><tr><th>Closet code</th><th>Where</th><th>Description</th><th>MSRP</th></tr></thead><tbody>
  ${lineItems(d).map((it) => `<tr><td>${it.code}</td><td>${esc(it.wall)}</td><td>${esc(it.name)}</td><td>${money(it.price)}</td></tr>`).join("")}
  <tr class="tot"><td colspan="3">Estimated MSRP${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</td><td>${money(totalPrice(d))}</td></tr></tbody></table>
  <h3>Parts to order</h3><table class="parts"><tbody>${partsList(d).map((p) => `<tr><td>${esc(p.part)}</td><td>× ${p.qty}</td></tr>`).join("")}</tbody></table>
  <p class="fine">Designs are for planning. Artisan confirms all dimensions, parts and prices before ordering.</p>` });
  return sheets.map((sh) => ({ ...sh, title: many && name ? `${name}: ${sh.title}` : sh.title, room }));
}

function printSummary(form) {
  const date = new Date().toLocaleDateString();
  const docs = sending
    ? sending.cards.map((c) => (c.id === ui.docId ? { name: c.name, design: D(), open: true } : { name: c.name, design: c.design, open: false }))
    : [{ name: docItem()?.name || "", design: D(), open: true }];
  const many = docs.length > 1;
  const sheets = [];
  if (many) sheets.push({ title: `${docs.length} closets`, room: "One request to Artisan", body: `
    ${form.name ? `<p>${esc(form.name)} · ${esc(form.email || "")} · ${esc(form.phone || "")}</p>` : ""}
    ${form.install ? `<p><b>Installation:</b> ${esc(form.install)}</p>` : ""}
    <table class="parts"><thead><tr><th>Closet</th><th>Layout</th><th>Modules</th><th>MSRP</th></tr></thead><tbody>
    ${sending.cards.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.layout)}</td><td>${c.modules}</td><td>${money(c.total)}</td></tr>`).join("")}
    <tr class="tot"><td colspan="3">Estimated MSRP for all ${docs.length}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</td><td>${money(sending.total)}</td></tr></tbody></table>
    <h3>Parts to order for all ${docs.length}</h3><table class="parts"><tbody>${sending.parts.map((p) => `<tr><td>${esc(p.part)}</td><td>× ${p.qty}</td></tr>`).join("")}</tbody></table>
    <p class="fine">Designs are for planning. Artisan confirms all dimensions, parts and prices before ordering.</p>` });
  for (const doc of docs) sheets.push(...designSheets(doc, many ? {} : form, many || !!(sending && doc.name)));
  if (docs.some((doc) => !doc.open)) scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // the open design goes back on screen
  document.querySelector("#printFrame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "printFrame";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  frame.srcdoc = `<!doctype html><html><head><title>Artisan closet design${many ? "s" : ""}${form.name ? " · " + esc(form.name) : ""}</title>
  <link rel="stylesheet" href="${new URL("css/app.css", location.href)}"></head><body class="print">
  ${sheets.map((sh, i) => `<section class="sheet">
    <header class="print-head"><div class="brand">artisan.</div><div><b>${esc(sh.title)}</b><br>${esc(sh.room)}</div></header>
    <div class="sheet-body">${sh.body}</div>
    <footer class="tblock"><span><b>Artisan Cabinets</b> · ${!many && docs[0].name ? `${esc(docs[0].name)}` : `Closet design${many ? "s" : ""}`}${form.name ? ` for ${esc(form.name)}` : ""}</span><span>${date}</span><span>Inches · not to scale</span><span>Sheet ${i + 1} of ${sheets.length}</span></footer>
  </section>`).join("")}
  </body></html>`;
  frame.onload = () => setTimeout(() => frame.contentWindow?.print(), 300);
  document.body.appendChild(frame);
  toast("Choose “Save as PDF” in the print window.");
}

function download(url, name) {
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
}
let toastTimer;
// A short message at the bottom. With `action` ({ label, run }) it carries a button and stays longer.
function toast(msg, action) {
  const t = $("#toast");
  announce(action ? `${msg} ${action.label}: the button is at the bottom of the screen.` : msg);
  t.replaceChildren(msg);
  if (action) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "toast-act";
    b.textContent = action.label;
    b.addEventListener("click", () => { t.hidden = true; action.run(); });
    t.append(" ", b);
  }
  t.toggleAttribute("aria-hidden", !action); // its words are read out by announce(); a button must be reachable
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), action ? 10000 : 3800);
}
// A message with a button stays while the pointer or the keyboard is on it.
{
  const t = $("#toast");
  const hold = () => { if (t.querySelector(".toast-act")) clearTimeout(toastTimer); };
  const later = () => { if (!t.hidden && t.querySelector(".toast-act")) { clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 4000); } };
  t.addEventListener("pointerenter", hold); t.addEventListener("focusin", hold);
  t.addEventListener("pointerleave", later); t.addEventListener("focusout", later);
}

// ---- Standard and Pro, the welcome, the guided start and the tour ------------------------
function showMode() {
  document.body.classList.toggle("std", !pro());
  document.querySelectorAll(".mode-switch [data-mode]").forEach((b) => {
    const on = b.dataset.mode === (ui.mode || "standard");
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  });
}
function setMode(mode) {
  ui.mode = mode;
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* private mode: for this visit */ }
  if (!pro()) {
    // the Pro-only tools switch off with it
    if (ui.look) { ui.look = false; scene.setLook(false); }
    if (ui.measure) setMeasure(false);
    scene.clearMeasures(); ui.m2 = {}; ui.m2pend = null; // Standard has no Measure, so nothing to clear them with
    ui.sketch = false;
    if (ui.style === "filler") ui.style = "2hr";
  }
  showMode();
  render();
}
document.querySelector(".mode-switch").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (!b || b.dataset.mode === ui.mode) return;
  setMode(b.dataset.mode);
  toast(pro() ? "Pro mode: every tool is showing." : "Standard mode: the simpler set of tools. Your closet hasn’t changed.");
});
initOnboard({
  icons: PRESET_ICONS,
  pro: () => setMode("pro"),
  standard: () => setMode("standard"),
  settle: () => { if (!ui.mode) setMode("standard"); },
  build(design) {
    if (!leaveDesign()) return;
    loadDesign(design, null);
    ui.wall = walls()[0];
    setMode("standard");
    toast(`Here’s a closet to start from. Change anything you like.${keptNote()}`);
    setTimeout(startTour, 350);
  },
  draw() {
    if (!leaveDesign()) return;
    loadDesign(blankDesign(), null);
    if (!ui.mode) setMode("standard");
    $('#panel [data-preset="custom"]')?.click();
    openDraw();
  },
});
showMode();

lastGood = snap();
remember();
render();
if (openedLink) toast("This is a shared design. Your own is kept: “Back to my own design” is under the price.");

if (openedLink && viaLink && lib.current) saveLib((l) => { l.aside = l.current; }); // the saved design that was open stays in the list
recordVisit(); // statistics: one visit per browser session, nothing about who
// Sign-in screen (demo), on top of the designer.
// First visit: the welcome (after signing in, when that is asked for). Not over someone's shared link.
const greet = () => { if (!welcomed() && !openedLink && !fromHash) showWelcome(); };
initAuth({ onUser: (u) => { switchOwner(u); if (u) greet(); }, onDesigns: openLib });
if (!SIGN_IN_REQUIRED || signedIn()) greet();
