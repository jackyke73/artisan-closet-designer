import { CROWNS, STYLES, GROUPS, DEPTHS, WIDTHS, CORNERS, CORNER_INTERIORS, cornerByCode, styleById, allowedWidths, HEIGHT, FILLER_MIN, FILLER_MAX, clampFiller, customFromLook, normalizeCustom, customProblems, customLook, customCode, SNAP, DRAWER_TOP, SHOE_TOP, TOE, T, CUSTOM_SHOE_WIDTHS, ROD_DROP, INSIDE_FLOOR, INSIDE_H, doorLeaves } from "./catalog.js";
import { clashWords, matchStyle, openWall, PRESETS, SIDES, WALL_NAMES, ROOM_WALLS, ROOM_FLOORS, defaultDesign, activeWalls, wallGeometry, lineItems, partsList, totalPrice, problems, encode, decode, moduleInfo, cornerInfo, wallDepth, setWallDepth, setModuleDepth, DOORS_OFF, addFillers, collisions, WALL_T, CEILING, OPENING_DEFAULTS, OBSTACLE_DEFAULTS, layoutName, presetKey, applyPreset, roomDepth, isWalk, wallLength, isCustom, boxInShape, insideCornerAt, ROOM_SHAPES, SHAPE_ICONS, applyShape, toCustom, MIN_WALL, LIMITS, wallCrosses, closeOutline, applyOutline, shapeWalls, shapeBox, moveShapeWall, setShapeWallLength, splitShapeWall, wallRef, crownItem, cabinetTop, FINISHES, OFFERED, finishOf, finishText, madeToOrder, tidyOpening, tidyObstacle, fitOpenings, openingLabel, problemText, newProblems, decodeLink, describeDesign, storageSummary, mirrorWall, mirrorTarget, flipWall, setRunLead, gapFillers, dragPreview, alongWall, fixPlaces, swapPlaces, picked } from "./design.js";
import { cornerSpots, cornerPlace, cornerPoint, cornerOn, cornersOn, putCorner, moveCorner, cornerNear, cornerTrouble, cornerName, cornerRef, footprints, standing } from "./design.js";
import { keepPlaces, placeNew, fillRest, fitFiller } from "./design.js";
import { keptFillRest, onlyTakenAway, aroundCorner } from "./design.js";
import { topLabel, stackTop, stackInfo, stackFits, stackAll, islandOn, islandBox, islandGaps, islandItems, islandProblems, firstIsland, placeIsland, reshapeIsland } from "./design.js";
import { STACK_HEIGHTS, ISLAND_STYLES, ISLAND_WIDTHS, ISLAND_MAX, ISLAND_H, WALKWAY } from "./kitchen.js";
import { money, exact, PRICES_ARE_SAMPLE } from "./pricing.js";
import { drawModule, wallSvg, wallOrder, islandSvg, islandViews } from "./elevation.js";
import { planHtml } from "./plan.js";
import { ClosetScene, VIEWS } from "./scene.js";
import { NO_SCENE } from "./noscene.js";
import { fmtIn } from "./units.js";
import { turnedWall, moveArrows, cabinetKey, undoFromField, typedHeight, sameHeight, addHeight, heightRange, fillerNote } from "./controls.js";
import { moduleSpecs, styleSummary } from "./specs.js";
import { record, recordVisit } from "./stats.js";
import { initAuth, signedIn, isGuest, askSignIn } from "./auth.js";
import { initOnboard, showWelcome, welcomed, startTour, openGuide } from "./onboard.js";
import { loadLibrary, storeLibrary, find, designOf, sameWork, itemFor, linkPlan, syncDesign, keepApart, ownWork, othersHere, addDesign, renameDesign, copyDesign, forkDesign, removeDesign, takeAlong, cardOf, cartOf, sendable, suggestName, cleanName, pack, MAX_DESIGNS } from "./library.js";
import { mailtoMax } from "./mail.js";
import { roomText, isModuleLine, designLink, requestProblems, planRequest } from "./request.js";
import { viewsOf, keepViews } from "./views.js";
import { SHAPES, frameIn, around, fileName, inApp } from "./picture.js";
import { messageBand, messageBottom, overtaken, openingWords, ESCAPE_FIRST, ONE_COLUMN } from "./messages.js";
import { ico, dressUp } from "./icons.js";

const SALES_EMAIL = "sales@artisancabinets.co", PHONE_NUMBER = "657-888-3713";
const CATALOG = "files/Artisan-Closet-Catalog-17.pdf?v=2"; // Artisan's closet catalog, with the phone number put right. A changed file gets a new number, or browsers would keep handing out the one before (also in index.html and on the page about the material)
const STORE_KEY = "artisan-closet-design-v1";

const $ = (sel, el = document) => el.querySelector(sel);
const STAY = {}; // for toast(): a message that stays on screen until it is closed
const OWN_AGAIN = { label: "Back to my own design", run: () => backToOwn(), scope: "design" }; // for the message that a link was opened over a closet of the customer's
// For toast(): the moment a message with a button belongs to (overtaken() in js/messages.js):
// designs opened and changes made since the page started. See the rule above toast().
let opened = 0, changes = 0;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- state ------------------------------------------------------------------
const link = location.hash.length > 1 ? decodeLink(location.hash.slice(1)) : null;
// Long enough to have been a design link (index.html passes links on by the same test), yet unreadable.
const badLink = !link && location.hash.length > 40;
// The wall the customer put together on the front page (wall.js) comes as a link too, but it is their own closet: it is kept from the start.
let mine = false;
try { mine = !!link && sessionStorage.getItem("artisan-closet-made") === location.hash.slice(1); sessionStorage.removeItem("artisan-closet-made"); } catch { /* private mode */ }
// "Sign in to see it" on the front page, in the place of a price: the sign-in card comes up for that (at the end of this file).
let wants = "";
try { wants = sessionStorage.getItem("artisan-closet-want") || ""; sessionStorage.removeItem("artisan-closet-want"); } catch { /* private mode */ }
const BAD_LINK = "This design link is incomplete, so the closet it was for could not be opened. Ask for the link to be sent again.";
let saved = null;
try { saved = decode(localStorage.getItem(STORE_KEY) || ""); } catch { /* private mode */ }
// My designs: the saved closets of whoever is signed in (library.js). `lib.current` is the one open here.
let owner = signedIn()?.email || null;
let lib = loadLibrary(owner);
// Opening someone's link must not cost the customer a closet of their own. The one this browser
// was on is put aside (OWN_KEY) and comes back with "Back to my own design" under the price.
const OWN_KEY = `${STORE_KEY}-own`;
function ownDesign() { try { return decode(localStorage.getItem(OWN_KEY) || ""); } catch { return null; } }
// "Back to my own design" is offered only for a closet of the customer's: not for the sample closet
// or its empty room, which the copy can become when another tab on that closet undoes its changes
// (the copy is still kept in step, and the button comes back with the next change there).
const ownBack = () => { const d = ownDesign(); return !!d && (ownWork(d) || !!itemFor(lib, d, true)); };
// What has to be kept is decided in library.js (linkPlan): the closet that belongs behind the
// button, and sometimes a second one (`extra`): the customer went on working after an earlier
// link, so there are two closets of theirs and room for one behind the button. That one joins
// My designs (end of this file). With My designs full there is no place for it, and then the link
// is not opened: the closet being worked on stays on screen and a message says why.
const aside0 = ownDesign();
const { keep, extra, noRoom } = linkPlan(lib, link, saved, aside0);
let fromHash = noRoom ? null : link;
try { if (aside0 && !keep) localStorage.removeItem(OWN_KEY); } catch { /* private mode */ } // only the sample closet was aside: nothing to go back to
// When the closet to put aside can't be stored (storage full or switched off), saying "Your own is
// kept" would not be true, and the first change on the link would write over it. The link is not
// opened then, as when My designs is full.
let noKeep = false;
if (fromHash && keep && keep !== aside0) {
  try { localStorage.setItem(OWN_KEY, encode(keep)); } catch { noKeep = true; fromHash = null; }
}
// The closet this tab had on screen when a link was followed in it, if it went into My designs then
// (the hashchange listener at the end of this file): the page that starts says so.
const FILED_KEY = "artisan-closet-filed";
let filedHere = "";
try { filedHere = sessionStorage.getItem(FILED_KEY) || ""; sessionStorage.removeItem(FILED_KEY); } catch { /* private mode */ }
const keptAside = !!fromHash && !!keep; // a link is on screen and a closet of the customer's waits behind the button
// The closet on screen comes from the link, else from what this browser stored last, else from
// the list. Which saved design it is (if any) is worked out from the closet itself, never taken
// from `lib.current` alone: the two are stored apart and can be out of step (itemFor, library.js).
const atStart = fromHash || saved || designOf(find(lib, lib.current)) || defaultDesign();
// Which saved design the stored closet was, as the tab that stored it last had it (DOC_KEY, "" for
// none, written with it: autosave and noteDoc). Taken while that entry still holds this closet, so
// an unsaved closet that happens to match a saved one stays unsaved. Without it, or when that entry
// has changed since, the closet is matched by what it is (itemFor).
const DOC_KEY = `${STORE_KEY}-doc`;
let docAt = null;
try { docAt = localStorage.getItem(DOC_KEY); } catch { /* private mode */ }
const startItem = () => {
  if (fromHash || !saved || docAt === null) return itemFor(lib, atStart, !fromHash && !!saved);
  const it = docAt ? find(lib, docAt) : null;
  return it && sameWork(designOf(it), saved) ? it : docAt ? itemFor(lib, atStart, true) : null;
};
const ui = {
  design: atStart,
  docId: startItem()?.id ?? null, // the saved design being edited, if it really is one
  wall: "back",
  depth: "S",
  style: "2hr",
  width: 30,
  fillerW: 3,       // width of the filler strip being added
  fillerSide: "R",  // which end of the run it goes on
  corner: { side: "left", code: "ER3090", interior: "5s" }, // the corner unit being added
  fly: false,       // the options panel beside the picker is open (for ui.style)
  tab: "cabinets",  // the part of the panel on show: room, cabinets, finish or extras (and closet, on a phone)
  closet: false,    // the closet's price, list and parts are open beside the picture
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
// Pro is not open yet: its button says "Coming soon". PRO_OPEN opens it for everyone. The address with ?pro behind it
// (designer.html?pro) opens it in one browser, to work on it and to show it, and ?pro=off closes it there again.
const PRO_OPEN = false;
const PRO_KEY = "artisan-closet-pro";
const PRO_SOON = "Pro mode is coming soon: stacker cabinets, an island, filler strips, sloped ceilings, columns and measuring.";
const proOpen = PRO_OPEN || (() => {
  const ask = new URLSearchParams(location.search).get("pro");
  try {
    if (ask === "off") localStorage.removeItem(PRO_KEY); else if (ask !== null) localStorage.setItem(PRO_KEY, "1");
    return localStorage.getItem(PRO_KEY) === "1";
  } catch { return ask !== null && ask !== "off"; } // private mode: for this visit
})();
const MODE_KEY = "artisan-closet-mode";
try { ui.mode = ["standard", "pro"].includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : null; } catch { ui.mode = null; }
if (ui.mode === "pro" && !proOpen) ui.mode = "standard";
const pro = () => ui.mode === "pro";
// The prices and the PDF are for people who are signed in (js/auth.js). A guest sees everything else, and where a price
// would stand a way to it.
const priced = () => !!owner;
const cost = (n, before = " · ") => (priced() ? `${before}${money(n)}` : ""); // at the end of a line of facts
const seePrice = (words = "See price") => `<button type="button" class="see-price" data-see>${ico("lock")}${words}</button>`;
const MAX_SHOTS = 6;
const TOUCH = matchMedia("(pointer: coarse)").matches;
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const IN_APP = inApp(navigator.userAgent); // the browser inside another app, WeChat's for one: nothing can be saved or printed from it
const PHONE = matchMedia(`(max-width: ${ONE_COLUMN}px)`); // the page is one column (css/app.css)
const OVER = matchMedia(`(min-width: ${ONE_COLUMN + 1}px) and (max-width: 1180px)`); // the closet's price and list lie over the options, not over the picture
ui.tab = lineItems(ui.design).length ? "cabinets" : "room"; // an empty room starts with the room
let depthWall = null; // the wall that the picker's depth (ui.depth) was last set for: another one starts with its own
// How deep a new cabinet on wall k will most likely be: like the ones there (most of them, where they differ), or on an empty
// wall like the rest of the closet.
function usualDepth(d, k) {
  const inches = (mods) => ["S", "D"].map((z) => mods.filter((m) => m.depth === z).reduce((s, m) => s + m.w, 0));
  const [s, deep] = [d.walls[k]?.modules || [], activeWalls(d).flatMap((w) => d.walls[w].modules)].map(inches).find(([a, b]) => a + b > 0) || [0, 0];
  return s + deep ? (deep > s ? "D" : "S") : d.walls[k]?.depth || "S";
}
const CLOSET_KEY = "artisan-closet-open";
try { ui.closet = localStorage.getItem(CLOSET_KEY) === "1"; } catch { /* private mode */ }
// A shared link stays in the address until the design is changed, so a reload (or a phone
// bringing the tab back) shows it again. From the first change on, the stored design is the one
// to come back to, and the link is taken out so it can't replace that.
const linkText = fromHash ? location.hash : ""; // the link as it stands in the address, until the first change
let linkIn = !!linkText;
const dropLink = () => { linkIn = false; if (location.hash) history.replaceState(null, "", location.pathname); };
let viaLink = !!fromHash && !ui.docId && !mine; // looking at someone's shared design
// Every cabinet gets its place before anything is remembered (the first undo entry, the snapshot a
// refused change goes back to, "has it been worked on"), so the first change moves nothing else.
fixPlaces(ui.design);
// A page that starts without a link, with nothing put aside or on the very closet that was put
// aside, is showing the customer's own closet: there is nothing to go back to, so the button is
// not offered on it. The copy is not removed (another tab may still be showing the link and
// offering it): autosave() keeps it in step with this closet instead.
const asideAtStart = ownDesign();
let ownHere = !fromHash && (!asideAtStart || sameWork(asideAtStart, saved));
// What this tab last had on screen as its own closet. The kept-aside copy is kept in step only while
// it is that closet: when another tab has put a different closet there since (a link opened over a
// newer version), it is that tab's to keep, and this tab must not write its own over it.
let ownLast = encode(ui.design);
// Every change stores the design on screen. From the first one on, that is what a reload comes
// back to, so a shared link is taken out of the address (until then a reload shows the link again).
// Pressing Save is not such a change: the stored design stays the customer's own closet until the
// saved one is worked on, or a second link would put the first one aside in its place.
// A browser that refuses (its storage is off or full) is not passed over in silence: someone who
// never presses Save would otherwise learn at the next visit that nothing was kept.
let unkept = false;    // the closet on screen could not be stored the last time
let unkeptSaid = false;
function autosave() {
  const text = encode(D());
  try {
    localStorage.setItem(STORE_KEY, text);
    try { localStorage.setItem(DOC_KEY, ui.docId || ""); } catch { /* the closet is stored: start-up then goes by what it is */ }
    const kept = ownHere ? localStorage.getItem(OWN_KEY) : null;
    if (kept !== null && (kept === ownLast || sameWork(decode(kept), decode(ownLast)))) localStorage.setItem(OWN_KEY, text);
    ownLast = text;
    unkept = false;
  } catch {
    unkept = true;
    if (!unkeptSaid && !libWarned) {
      unkeptSaid = true;
      // after whatever the change itself has to say, and it stays until it is closed
      setTimeout(() => toast("This browser isn’t keeping your closet (private window, or its storage is full). It lasts until you close or reload this tab.", STAY), 0);
    }
  }
  dropLink();
}

// The views added for the PDF are kept with their closet (js/views.js): a reload, or opening it again, brings them back.
const VIEWS_KEY = "artisan-closet-views";
const readViews = (text) => { try { return viewsOf(localStorage.getItem(VIEWS_KEY), text, MAX_SHOTS); } catch { return []; } };
let shotsUnder = pack(ui.design); // the closet's text when its views were kept last, written as My designs writes it: a new closet has its parts in another order than the same one read back
ui.shots = readViews(shotsUnder);
let shotsKept = ui.shots.length > 0;
function keepShots() {
  const text = pack(D());
  if (ui.shots.length || shotsKept) {
    try {
      const own = ownDesign(), aside = own && pack(own);
      localStorage.setItem(VIEWS_KEY, keepViews(localStorage.getItem(VIEWS_KEY), text, ui.shots, shotsUnder, (t) => t === aside || lib.items.some((it) => it.hash === t)));
    } catch { /* private mode, or full: they last as long as the page */ }
  }
  shotsUnder = text;
  shotsKept = ui.shots.length > 0;
}

// Where the browser can’t start WebGL the 3D view is left out (noscene.js stands in for it) and the
// designer opens on the front drawings: the price, the lists, the drawings and Send need no 3D.
const scene = (() => {
  try {
    return new ClosetScene($("#view3d"), {
      nameOf: (p) => { // on the tag of the cabinet under the pointer
        const m = p.island || p.corner ? null : D().walls[p.wall]?.modules[p.index];
        return p.island ? "Island" : p.corner ? cornerInfo(D().corners[p.wall]).name : !m ? "" : `${moduleInfo(m).custom ? "Your own interior" : styleById[m.style].filler ? "Filler strip" : moduleInfo(m).name} · ${m.w}"`;
      },
      onPick: (p, { add = false } = {}) => {
        if (p?.island) return pickIsland();
        if (p?.corner) { ui.selected = null; ui.selCorner = p.wall; }
        else pickModule(p, add);
        render();
        revealPick();
      },
      canDragCorner,
      onMenu: (p, x, y) => (p ? openMenu(p, x, y) : closeMenu()),
      // on a wall's upright plane a cabinet carried past the end of its wall goes round the corner (aroundCorner)
      onDrag: (from, x, z, { upright } = {}) => (from.island ? dragIsland(from, x, z) : from.corner ? { wall: dragCorner(from.wall, x, z), corner: true }
        : dragModule(from, ...(upright ? aroundCorner(mdrag?.base || D(), from.wall, x, z, DEPTHS[(mdrag?.base || D()).walls[from.wall]?.modules[from.index]?.depth || "S"].inches) : [x, z]))),
      onDragEnd: endCarry,
      onMeasure: () => renderTools(),
      onStep: () => renderTools(),
      lifelike: { fine: TOUCH ? 1 : 2 }, // real light and shadows (lifelike.js); a phone gets a lighter version
    });
  } catch (err) {
    console.warn("No 3D view:", err);
    $("#view3d").replaceChildren();
    return NO_SCENE;
  }
})();
const NO_3D = "This browser can’t show the 3D view. Everything else works: the drawings, the price and Send.";
if (scene === NO_SCENE) { ui.view = "elev"; $("#view3d").hidden = true; $("#elev").hidden = false; }

// A corner unit only goes in a corner, so dragging it moves it to whichever corner the pointer is nearest to
// (cornerNear; two units swap). Every step starts again from the closet as it was when the unit was taken hold of: a
// corner that it only passes by is left as it was.
// What was carried, in 3D or on the floor plan, is let go.
function endCarry() {
  const full = !!cdrag?.said; // a corner unit still held over a corner without room for it
  cdrag = idrag = null;
  if (mdrag) endModuleDrag(); else commitKeeping(full);
}
function canDragCorner(key) { return cornerSpots(D()).some((k) => k !== key); }
let cdrag = null; // { base, from, at, said }: that closet, the corner it stood in, the one it is in now, and the one last said to be full
function dragCorner(key, x, z) {
  cdrag ||= { base: JSON.stringify(D()), from: key, at: key };
  const base = JSON.parse(cdrag.base), { from } = cdrag, to = cornerNear(base, base.corners[from], x, z, cdrag.at);
  if (to === cdrag.at) { cdrag.said = null; return to; }
  let now = base;
  if (to !== from) {
    const trial = JSON.parse(cdrag.base);
    moveCorner(trial, from, to);
    now = fixPlaces(keepPlaces(base, trial)); // as commit() will leave it
    const fresh = newProblems(collisions(base), collisions(now));
    if (fresh.length) {
      if (cdrag.said !== to) { cdrag.said = to; refuse(`No room for it in ${cornerRef(base, to)}: ${ofIt(base, to, fresh[0])}`); }
      return cdrag.at;
    }
  }
  cdrag.at = to; cdrag.said = null;
  ui.design = now;
  unpick();
  ui.corner.side = to; ui.selCorner = to;
  ui.say = to === from ? null : `${cornerInfo(now.corners[to]).code} moved to ${cornerRef(now, to)}.`;
  render();
  return to;
}

// ---- the island --------------------------------------------------------------------------------
function pickIsland() {
  ui.selected = null; ui.selCorner = null; ui.selIsland = true;
  render();
}
// Its options are in the panel (Extras), not in a menu: pick it and bring them into view.
function showIsland() {
  closeMenu();
  if (tabNow() !== "extras" || (ui.closet && OVER.matches)) openTab("extras");
  pickIsland();
  $("#islandBox h3")?.scrollIntoView({ block: "start", behavior: CALM.matches ? "auto" : "smooth" });
}
let idrag = null; // where on the island the pointer took hold of it
function dragIsland(from, x, z) {
  const d = D(), b = islandBox(d);
  idrag ||= { x: x - b.x[0], z: z - b.z[0] };
  const R = isCustom(d) ? shapeBox(d) : { W: d.walls.back.width, D: roomDepth(d) };
  const at = (v, size, len) => Math.max(0, Math.min(Math.round(v), +(len - size).toFixed(2)));
  const nx = at(x - idrag.x, b.x[1] - b.x[0], R.W), nz = at(z - idrag.z, b.z[1] - b.z[0], R.D);
  if (nx === d.island.x && nz === d.island.z) return from;
  Object.assign(d.island, { x: nx, z: nz });
  ui.say = "Island moved.";
  pickIsland();
  return from;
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
    if (p) refuse(`Not moved: ${p.why || "it can’t go there."}`);
  }
  commitKeeping(!p?.ok);
}
// commit() after something carried was let go. `not`: it could not go there, and what was said about that stays.
function commitKeeping(not) {
  const said = not ? refusal : 0;
  if (not) refusal = 0;
  commit();
  if (said && said === toastSeq) refusal = said;
}
// Escape while something is carried: it goes back where it was. False when nothing is.
let letGo = false; // the pointer is still down: when it comes up that is not a click
function putBack() {
  if (!mdrag && !idrag && !pdrag?.on && !wdrag?.on && !scene.carrying) return false;
  scene.dropCarry();
  if (wdrag) { if (wdrag.hadVb) ui.vb.plan = wdrag.vb0; else delete ui.vb.plan; }
  letGo = !!(pdrag || wdrag);
  pdrag = wdrag = idrag = cdrag = null;
  $("#elev").classList.remove("dragging");
  if (mdrag) { mdrag.p = null; endModuleDrag(); } else { ui.design = JSON.parse(lastGood).design; ui.say = null; render(); }
  announce("Put back where it was.");
  return true;
}
// Pick a cabinet. With ⌘, Ctrl or Shift held, it joins the picked group on its wall (or leaves it);
// a group drags as one.
function pickModule(p, add = false) {
  ui.selCorner = null; ui.selIsland = false;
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

const unpick = () => { ui.selected = null; ui.selCorner = null; ui.selIsland = false; };
// What a key or a button on its card does to what is picked: one cabinet, or all of a group.
function actOnPick(sel, act) {
  const ix = [...(sel.indices || [])].sort((a, b) => a - b), n = ix.length;
  if (n < 2) return modAction({ wall: sel.wall, index: sel.index }, act);
  const d = D(), mods = d.walls[sel.wall].modules, group = ix.map((i) => mods[i]), where = wallRef(sel.wall);
  const pick = (list) => { const at = list.map((m) => mods.indexOf(m)).sort((a, b) => a - b); ui.selected = { wall: sel.wall, index: at[0], indices: at }; };
  if (act === "remove") { d.walls[sel.wall].modules = mods.filter((m) => !group.includes(m)); unpick(); ui.say = `${n} cabinets removed from ${where}.`; }
  if (act === "left" ? ix[0] > 0 : act === "right" && ix[n - 1] < mods.length - 1) { // those that stand side by side go past their neighbor as one, the ones in front first
    const runs = [];
    for (const i of ix) if (i && runs.at(-1)?.at(-1) === i - 1) runs.at(-1).push(i); else runs.push([i]);
    for (const r of act === "left" ? runs : runs.reverse()) swapPlaces(d, sel.wall, act === "left" ? r[0] - 1 : r[0], ...(act === "left" ? [1, r.length] : [r.length, 1]));
    pick(group);
    ui.say = `${n} cabinets moved along ${where}.`;
  }
  if (act === "dup") { // the copies stand in a row after the last one
    const copies = group.map((m) => JSON.parse(JSON.stringify(m)));
    let after = ix[n - 1];
    for (const c of copies) after = placeNew(d, sel.wall, c, after);
    pick(copies);
    ui.say = `${n} cabinets duplicated on ${where}.`;
  }
  return null;
}

// ---- helpers ------------------------------------------------------------------
const D = () => ui.design;
// What the views highlight: the picked cabinet, or the picked corner unit.
const shownSel = () => (ui.selIsland ? { island: true } : ui.selCorner ? { wall: ui.selCorner, corner: true } : ui.selected);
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
  ? { lo: "back", hi: "front", moveLo: "Toward back", moveHi: "Toward front", fillLo: "+ Filler, back side", fillHi: "+ Filler, front side" }
  : { lo: "left", hi: "right", moveLo: "Move left", moveHi: "Move right", fillLo: "+ Filler left", fillHi: "+ Filler right" });
// A cabinet's two move buttons, in the list (`row`) or its menu, drawn in the order their arrows point and with
// the arrow that matches the arrow key doing the same (moveArrows: on the left wall toward the front points left).
const moveBtns = (k, i, n, row) => moveArrows(turnedWall(isCustom(D()), k)).map(({ act, glyph }) => {
  const words = act === "left" ? ends(k).moveLo : ends(k).moveHi;
  const off = (act === "left" ? i === 0 : i === n - 1) ? "disabled" : "";
  return row ? `<button class="mini-btn" data-act="${act}" title="${words}" aria-label="${words}" ${off}>${glyph}</button>`
    : `<button data-cact="${act}" ${off}>${glyph === "‹" ? `‹ ${words}` : `${words} ›`}</button>`;
}).join("\n        ");
// Every change goes through commit(). A change that makes cabinets overlap is undone.
const snap = () => JSON.stringify({ design: D(), selected: ui.selected, wall: ui.wall });
// What commit() has just told the customer about the room change in hand ("Heads up: ...", a
// window that was moved). A message that takes its place in the same moment (the offer to keep
// the original, "changed in another tab") begins with it, so the warning is not lost.
let headsUp = "";
let refusal = 0; // the message that says why the last try did not go through, or warns of something: its number (toastSeq), see refuse()
let warnedOf = ""; // the problem it warns of
const withHeadsUp = (msg) => (headsUp ? `${headsUp}${/[.!?]$/.test(headsUp) ? "" : "."} ${msg}` : msg);
let lastGood = null;
let seen = null; // the picked cabinet and the wall tab as last drawn (JSON): what a refused change goes back to
// Room changes (walls, ceiling, windows…) are kept with a warning; cabinet changes that clash are undone.
// Lines measured on a drawing are true for what stood there: they go once anything on it has another place or size. A
// drawing that is zoomed into shows all of it again when the room is another one (`still`: not after a wall was dragged on it).
const drawn = (d, key) => JSON.stringify([d.type, d.cab, d.shape?.pts, d.shape?.lead, d.wallT, d.ceiling, d.slope, d.openings, d.obstacles, d.island, d.corners, d.crown,
  Object.entries(d.walls).filter(([k]) => key === "plan" || !key.startsWith("elev-") || key.startsWith("elev-island") || key === `elev-${k}`).map(([k, w]) => [k, w.width, w.modules.map((m) => [m.style, m.custom, m.w, m.depth, m.pos, m.stack])])]); // its kind and interior too: a shelf may be what was measured to
const roomSize = (d) => JSON.stringify([d.type, d.shape?.pts, d.walls.back.width, d.walls.left.width, d.ceiling]);
function forgetDrawing(was, still = false) {
  if (!was) return;
  for (const key of Object.keys(ui.m2)) if (drawn(was, key) !== drawn(D(), key)) delete ui.m2[key];
  if (ui.m2pend && drawn(was, ui.m2pend.key) !== drawn(D(), ui.m2pend.key)) ui.m2pend = null;
  if (!still && roomSize(was) !== roomSize(D())) ui.vb = {};
}
// The windows and doors that a wall of a custom room pushed along when it was moved: neither as far from the start of their
// wall as before, nor from its end.
function squeezed(d) {
  const was = lastGood && JSON.parse(lastGood).design;
  if (!was || !isCustom(d) || !isCustom(was) || was.openings.length !== d.openings.length || JSON.stringify(was.shape.pts) === JSON.stringify(d.shape.pts)) return [];
  return d.openings.filter((o, i) => { const q = was.openings[i], end = (x, y) => wallLength(x, y.wall) - y.at - y.w; return o.kind === q.kind && (o.w !== q.w || (Math.abs(o.at - q.at) > 0.01 && Math.abs(end(d, o) - end(was, q)) > 0.01)); }).map(openingLabel);
}
function commit({ room = false, still = false, stay = !room, anew = false, placing = null } = {}) { // anew: the whole room is another one; placing: { m, wall }, a cabinet that is just added
  if (lastGood && stay) keepPlaces(JSON.parse(lastGood).design, D()); // a cabinet changed on one wall, or a wall ticked or not: the cabinets on the other walls stay where they stand
  fixPlaces(D()); // every cabinet keeps its place from now on, whatever happens to the others
  const moved = room ? [...new Set([...(anew ? [] : squeezed(D())), ...fitOpenings(D())])] : []; // a shorter wall keeps its windows and doors on it
  const before = lastGood ? collisions(JSON.parse(lastGood).design) : [];
  const wrong = collisions(D()), fresh = newProblems(before, wrong);
  headsUp = "";
  const out = (d) => (isCustom(d) ? d.shape.ids.filter((k) => d.corners[k] && !cornerPlace(d, k)).length : 0); // corner units whose corner sticks out into the room now
  const gone = room && lastGood && out(D()) > out(JSON.parse(lastGood).design) ? "a corner unit was left out, because its corner now sticks out into the room. Undo brings it back." : "";
  // cabinets only taken away: kept like a room change, with what is still wrong said (onlyTakenAway)
  if (fresh.length && (room || (lastGood && onlyTakenAway(JSON.parse(lastGood).design, D())))) toast(headsUp = `Heads up: ${problemText(fresh[0])}${gone ? ` And ${gone}` : ""}`);
  else if (gone) toast(headsUp = `Heads up: ${gone}`);
  else if (moved.length) toast(headsUp = `${moved[0][0].toUpperCase()}${moved[0].slice(1)} was moved or narrowed${moved.length > 1 ? `, with ${moved.length - 1} more,` : ""} to stay on its wall.`);
  else if (lastGood && fresh.length) {
    const s = JSON.parse(lastGood);
    ui.design = s.design;
    // Back to what was on screen before this change was tried: the cabinet picked then and its wall tab.
    // (Not the ones kept with the last accepted change: the customer may have picked another since.)
    const was = JSON.parse(seen || lastGood);
    if (walls().includes(was.wall)) ui.wall = was.wall;
    const sel = was.selected;
    ui.selected = sel && ui.design.walls[sel.wall]?.modules[sel.index] ? sel : null;
    render();
    ui.say = null;
    // Where no place was found for a new cabinet, what is wrong may be named after another one, pushed aside to make room for it.
    const why = placing && !/ would be over by /.test(fresh[0]) && !fresh[0].startsWith(moduleInfo(placing.m).code) ? `there isn’t enough clear wall for it on ${wallRef(placing.wall)}.` : fresh[0];
    ui.refused = why; // also shown where the change was asked for (the right-click menu)
    refuse(`Not placed: ${why}`);
    return false;
  }
  // This one went through. Why the last try did not is old news, and so is a warning once what it warned of is put right.
  if (refusal !== toastSeq) refusal = 0; else if (refusal && !wrong.includes(warnedOf)) { hideToast(); refusal = 0; }
  if (headsUp && (fresh.length || gone)) { refusal = toastSeq; warnedOf = fresh[0] || ""; }
  forgetDrawing(lastGood && JSON.parse(lastGood).design, still);
  lastGood = snap();
  remember();
  momentPassed();
  autosave();
  syncDoc();
  keepShots();
  render();
  if (ui.say) announce(ui.say);
  ui.say = null;
  offerOriginal();
  headsUp = "";
  return true;
}

// ---- keyboard focus and screen readers ------------------------------------------------
// Redrawing replaces a panel's HTML, which would drop the keyboard focus on every change.
// keepFocus() remembers which control had it and hands it back to the same control afterwards.
const FOCUS_ROOTS = ["#panel", "#summary", "#tools", "#cams", "#picked", "#docbar", "#ctx", "#ivBody", "#shotsField", "#libBody", "#fly"];
const focusSig = (el) => [el.tagName, el.id, el.name || "", ...Object.entries(el.dataset).map(([k, v]) => `${k}=${v}`).sort()].join("|");
const focusKeys = (el) => [el.tagName, ...Object.keys(el.dataset).sort()].join("|");
const canFocus = (el) => !el.disabled && el.getClientRects().length > 0;
let listed = [];      // the cabinets in the list as last drawn, in row order, so the keyboard can follow one
let lastTab = null;   // a Tab press that a redraw may interrupt
let lastFocus = null; // the control that had the keyboard last
document.addEventListener("keydown", (e) => { if (e.key === "Tab") lastTab = { back: e.shiftKey, at: performance.now() }; }, true);
document.addEventListener("focusin", (e) => { lastFocus = e.target; }, true);
const tabbing = () => !!lastTab && performance.now() - lastTab.at < 80;
function focusMark() {
  let el = document.activeElement;
  if (!rootOf(el) && tabbing() && lastFocus?.isConnected) el = lastFocus; // a change that fired as Tab left the field
  return markOf(el);
}
const rootOf = (x) => x && FOCUS_ROOTS.map((s) => $(s)).find((r) => r && r.contains(x) && r !== x);
function markOf(el) {
  const root = rootOf(el);
  if (!root) return null;
  const sig = focusSig(el), keys = focusKeys(el);
  const all = [...root.querySelectorAll(el.tagName)];
  const row = el.closest(".mods li");
  return { root, sig, keys, tag: el.tagName, n: all.filter((x) => focusSig(x) === sig).indexOf(el), m: all.filter((x) => focusKeys(x) === keys).indexOf(el), row: row ? +row.dataset.index : null, cab: row ? listed[+row.dataset.index] : null,
    del: el.matches(".del"), kin: all.filter((x) => focusKeys(x) === keys).length }; // kin: how many of its kind, to tell when one was removed
}
function focusTarget(mark) {
  const { root } = mark;
  let scope = root;
  if (mark.row != null) { // a control in a cabinet's row follows that cabinet
    const rows = [...root.querySelectorAll(".mods li")];
    const at = listed.indexOf(mark.cab); // its row now; -1 when it is gone or the design was put back (undo, a refused change)
    scope = rows[at >= 0 ? at : Math.min(mark.row, rows.length - 1)] || null;
    if (!scope) return root.querySelector("#addBtn");
    // its cabinet was just removed: a button of the next cabinet, never its Remove, nor a list or a field,
    // where a letter or a digit pressed next would change that cabinet
    if (at < 0 && mark.sig.includes("act=remove")) return [...scope.querySelectorAll('button[data-act="interior"], button[data-act="more"]')].find(canFocus) || root.querySelector("#addBtn");
  }
  const all = [...scope.querySelectorAll(mark.tag)];
  const exact = all.filter((x) => focusSig(x) === mark.sig);
  const loose = all.filter((x) => focusKeys(x) === mark.keys);
  if (mark.del && mark.row == null && loose.length < mark.kin) {
    // a window, door, column, soffit, shelf or rod was removed with its x: the next one's (or else the one
    // before's) own field, never its Remove; with none left, the button that adds one
    const item = (exact[Math.min(mark.n, exact.length - 1)] || loose[loose.length - 1])?.closest(".orow, .iv-item");
    const to = item && [...item.querySelectorAll("input"), ...item.querySelectorAll("select")].find(canFocus);
    const add = [...scope.querySelectorAll(mark.sig.includes("k=rods") ? '[data-iv="add"][data-k="rods"]' : mark.keys.includes("delob") ? "[data-addob]" : '.add-room button, [data-iv="add"]')].find(canFocus);
    if (to || add) return to || add;
  }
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
// A press that a redraw swallowed. Pressing a control takes the keyboard out of a number field
// that was being typed in. That commits the number and redraws the panel while the button is
// still down, so the control under the pointer is replaced: the browser has nothing left to
// click, sends no click, and nothing gets the keyboard. The press then goes to the same control
// in the redrawn panel. A control that is still there when the button comes up is the browser's.
let pressed = null;   // { el, mark, x, y, t }: the control the pointer went down on
let replayedAt = -Infinity; // when a press was last handed on: a click the browser sends for that same press is dropped
const sameControl = (mark) => { // that very control after a redraw, never a neighbour
  const el = [...mark.root.querySelectorAll(mark.tag)].filter((x) => focusSig(x) === mark.sig)[mark.n];
  const row = el?.closest(".mods li");
  return el && canFocus(el) && (row ? +row.dataset.index : null) === mark.row ? el : null;
};
document.addEventListener("pointerdown", (e) => {
  pressed = null;
  if (!e.isPrimary || e.button !== 0) return;
  const el = e.target.closest?.("label")?.control || e.target.closest?.("button, input, select, textarea, summary, .mods li");
  const mark = el && markOf(el);
  if (mark) pressed = { el, mark, x: e.clientX, y: e.clientY, t: e.timeStamp };
}, true);
document.addEventListener("mouseup", (e) => {
  const p = pressed;
  pressed = null;
  if (!p || p.el.isConnected || e.timeStamp - p.t > 3000 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) return;
  const el = sameControl(p.mark);
  if (!el) return;
  replayedAt = e.timeStamp;
  el.focus({ preventScroll: true });
  if (!el.matches("select, textarea, input:not([type=checkbox], [type=radio])")) el.click();
}, true);
document.addEventListener("click", (e) => { if (e.isTrusted && e.timeStamp - replayedAt < 50) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

// Spoken updates. Messages from one action are read together. While a window is open a screen
// reader hears nothing outside it, so a window that speaks (My designs) has a live region of its own.
let spoken = [];
function announce(msg) {
  if (!spoken.length) setTimeout(() => { const el = $("dialog[open] .dlg-live") || $("#live"); el.textContent = ""; el.textContent = spoken.join(" "); spoken = []; }, 60);
  if (!spoken.includes(msg)) spoken.push(msg);
}

// Names and states for assistive technology, added after each redraw so the HTML templates stay readable.
const TOGGLES = "button.layout, button.tab, button.seg, button.card, button.chip, button.crown-opt, button.swatch, button.cdot, button[data-cam], button[data-tool]:not([data-tool=clear])";
function polish(root) {
  root.querySelectorAll(TOGGLES).forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("on")));
  root.querySelectorAll(".mods li").forEach((li) => {
    const n = li.parentElement.childElementCount, code = `${li.querySelector(".meta b")?.firstChild?.textContent.trim() || "cabinet"}${n > 1 ? `, ${+li.dataset.index + 1} of ${n}` : ""}`;
    if (li.classList.contains("sel")) li.setAttribute("aria-current", "true");
    li.querySelectorAll('button[data-act]:not([data-act="pick"])').forEach((b) => {
      const text = b.dataset.act === "more" ? "More options" : b.textContent.trim().replace(/…$/, ""); // the words on the button come first; its title stays as the tooltip and description
      b.setAttribute("aria-label", `${text.length > 1 ? text : b.title || text}: ${code}`);
    });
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
function travel(step, say = step < 0 ? "Undone" : "Redone") {
  const i = hist.at + step;
  if (i < 0 || i >= hist.list.length) return;
  hist.at = i;
  const key = document.activeElement; // the Undo or Redo button, when it was pressed from the keyboard
  // The picked cabinet stays picked only when this step leaves its wall's cabinets in the same order:
  // as many as before, and at most one of them changed (its width, style or interior). After a step
  // that adds, removes or reorders cabinets the same number would point at a different cabinet.
  const sel = ui.selected;
  const row = (d) => (sel && d.walls[sel.wall]?.modules || []).map(({ pos, ...m }) => JSON.stringify(m));
  const was = row(D()), old = D();
  ui.design = JSON.parse(hist.list[i]);
  forgetDrawing(old);
  const now = row(D());
  if (sel && (now.length !== was.length || now.filter((m, j) => m !== was[j]).length > 1)) ui.selected = null;
  // so does a corner unit: only where the same one still stands in the same corner
  const unit = (d) => ui.selCorner && JSON.stringify([cornerOn(d, ui.selCorner), d.shape?.ids.length]);
  if (ui.selCorner && unit(old) !== unit(D())) ui.selCorner = null;
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  lastGood = snap();
  momentPassed();
  autosave();
  syncDoc();
  keepShots();
  closeMenu();
  render();
  // At the last step back (or forward) the button greys out, and a greyed-out button can't keep the
  // keyboard: it goes to the other one, so it is not dropped to the top of the page.
  if (key?.disabled && (key.id === "undoBtn" || key.id === "redoBtn")) $(key.id === "undoBtn" ? "#redoBtn" : "#undoBtn").focus();
  toast(say);
}
$("#undoBtn").title = `Undo (${MAC ? "⌘Z" : "Ctrl+Z"})`; $("#redoBtn").title = `Redo (${MAC ? "⇧⌘Z" : "Ctrl+Shift+Z"})`;
$("#undoBtn").addEventListener("click", () => travel(-1));
$("#redoBtn").addEventListener("click", () => travel(1));

// ---- my designs: save, open, rename, copy, delete ---------------------------------------
const docItem = () => find(lib, ui.docId);
const blankDesign = () => { const d = defaultDesign(); d.walls.back.modules = []; return d; };
let baseline = encode(ui.design); // the design as it was opened, to tell whether it has been worked on
// A saved design saves every change by itself. So that changing it can't quietly replace what
// was saved (making "version B" out of A, say), the first change offers to keep it as it was
// opened and carry on in a copy. `kept` is the entry as opened ({ hash, updated }) until then.
const openedAs = (id) => { const it = find(lib, id); return it ? { hash: it.hash, updated: it.updated, shots: readViews(it.hash) } : null; }; // with the views it had for the PDF
let kept = ui.docId ? openedAs(ui.docId) : null;
// The open saved design as this tab last read or wrote it ({ id, hash }), so that syncDoc() can
// tell when another tab has changed it since.
const readAs = (l, id) => { const it = find(l, id); return it ? { id: it.id, hash: it.hash } : null; };
let synced = readAs(lib, ui.docId);
let memLib = null;                // the list, when the browser refuses to keep it (private window, storage full)
const memLibs = new Map();        // such lists of people who signed out of this tab: "until you close this tab" holds for them too
let libWarned = false;
const freshLib = () => (memLib ? JSON.parse(JSON.stringify(memLib)) : loadLibrary(owner));
// Every change re-reads the list first, so a second tab can't wipe out what this one saved.
function saveLib(change) {
  const fresh = freshLib();
  const before = JSON.stringify(fresh);
  const doc = ui.docId;
  const out = change?.(fresh);
  if (ui.docId && !find(fresh, ui.docId)) ui.docId = null; // deleted somewhere else: carry on as an unsaved design
  if (ui.docId !== doc) { synced = readAs(fresh, ui.docId); noteDoc(); } // an entry this tab has just made, or lost
  fresh.current = ui.docId;
  lib = fresh;
  if (JSON.stringify(fresh) === before) return out;
  momentPassed(); // a message about My designs as it was is put away (rule 2, above toast())
  if (memLib || !storeLibrary(owner, fresh)) {
    memLib = fresh;
    if (!libWarned) { libWarned = true; toast("This browser isn’t keeping saved designs (private window, or its storage is full). They last until you close this tab."); }
  }
  return out;
}
// The stored closet is this tab's (Save, a copy, a closet filed): which saved design it now is (see DOC_KEY).
function noteDoc() {
  try { if (localStorage.getItem(STORE_KEY) === encode(D())) localStorage.setItem(DOC_KEY, ui.docId || ""); } catch { /* private mode */ }
}
// Keep the open saved design up to date. If another tab has changed it since this one read it,
// that work is never written over: with nothing new here the entry is left alone, and when it was
// changed here too, both are kept, this tab's as a copy (as an unsaved closet if the list is full).
function syncDoc() {
  let clash = null;
  saveLib((l) => {
    const item = find(l, ui.docId);
    if (!item) return;
    const how = syncDesign(l, item.id, D(), synced && synced.id === item.id ? synced.hash : null);
    if (how === "behind") return;
    if (how !== "clash") { synced = { id: item.id, hash: item.hash }; return; }
    const copy = forkDesign(l, item.id, D(), item);
    ui.docId = copy ? copy.id : null;
    clash = { name: item.name, copy };
  });
  if (!clash) return;
  kept = null;
  baseline = encode(D());
  const base = clash.copy
    ? `“${clash.name}” was changed in another tab. To keep both, your version here is now “${clash.copy.name}”.`
    : `“${clash.name}” was changed in another tab and My designs is full (${MAX_DESIGNS}), so your version here is an unsaved closet now.`;
  const msg = withHeadsUp(base);
  const warned = msg.slice(0, msg.length - base.length).trim(); // said already by commit(): not read out twice
  setTimeout(() => toast(msg, { heard: warned }), 0); // after whatever the change itself has to say; stays until closed, as STAY
}

// Leaving a design never loses it: one that has been worked on but not saved joins the list by itself.
// Returns false (and says why, unless `quiet`) only when the list is full.
let keptName = "";
// The closet on screen is such a one: not saved, worked on, and not a shared design just looked at.
// (A room measured in with no cabinet yet counts: ownWork in library.js.)
const unsavedWork = () => !ui.docId && ownWork(D()) && (!viaLink || encode(D()) !== baseline);
function leaveDesign(quiet = false) {
  keptName = "";
  if (ui.docId) { syncDoc(); return true; }
  if (!unsavedWork()) return true;
  // (One that is in the list already, just as it is, is that one: a second tab with the same closet has put it there.)
  const item = saveLib((l) => { const it = itemFor(l, D(), true) || addDesign(l, D(), suggestName(l, D())); if (it) ui.docId = it.id; return it; });
  if (!item) { if (!quiet) libSay(`My designs is full (${MAX_DESIGNS}). Delete one to make room first.`); return false; }
  keptName = item.name;
  return true;
}
// (When the browser refused to store the list, the closet is only in this tab's copy of it: say so.)
const filedNote = (name) => ` The closet you were working on is in My designs as “${name}”${memLib ? ", kept until you close this tab: this browser isn’t saving designs" : ""}.`;
const keptNote = () => (keptName ? filedNote(keptName) : "");
// The saved design that the closet put aside is, if it is one: the one noted when the link opened
// (`aside`), while it still is that closet; failing that, any saved design with exactly that content.
const asideItem = (l, own) => (own ? itemFor({ ...l, current: l.aside }, own, true) : null);
// The design put aside when a shared link opened belongs to whoever is signed in. When they sign
// out it goes into their list (unless it is there already), so the next person on this browser
// is never offered it as "my own design". Returns its entry in the list, if it has one now.
// (Only for switchOwner: the closet on screen is NOT this design, so ui.docId is left alone.)
function fileOwn() {
  const own = ownDesign();
  try { localStorage.removeItem(OWN_KEY); } catch { /* ignore */ }
  if (!own && !lib.aside) return null;
  return saveLib((l) => {
    const mine = (own ? asideItem(l, own) : find(l, l.aside)) || (ownWork(own) ? addDesign(l, own, suggestName(l, own)) : null);
    l.aside = null;
    return mine;
  });
}
// Signing out files the closet on screen and the one put aside (see switchOwner). With My designs
// full that can't be done, and the sign-in screen would come down over a closet that is about to
// be dropped. So this looks first, changing nothing: if there is no room the sign-out waits, and
// the customer makes room or says to sign out without it.
function beforeSignOut(signOut) {
  const l = freshLib(), own = ownDesign();
  const screen = unsavedWork() && !itemFor(l, D(), true);
  const aside = ownWork(own) && !asideItem(l, own) && !(screen && sameWork(own, D()));
  const room = MAX_DESIGNS - l.items.length;
  const behind = "the design waiting behind “Back to my own design”";
  if ((screen ? 1 : 0) + (aside ? 1 : 0) <= room) {
    // There is room in the list, but will the browser store it? (Its storage can be full while
    // the list is not.) Tried with them added, and put back at once. A list already kept only in
    // this tab's memory was warned about, and keeps them until the tab closes.
    if ((!screen && !aside) || memLib) return true;
    const trial = JSON.parse(JSON.stringify(l));
    if (screen) addDesign(trial, D(), suggestName(trial, D()));
    if (aside) addDesign(trial, own, suggestName(trial, own));
    if (storeLibrary(owner, trial)) { storeLibrary(owner, l); return true; }
    const what = screen && aside ? `the closet on screen and ${behind}` : screen ? "the closet on screen" : behind;
    toast(`This browser’s storage is full, so ${what} can’t be saved in My designs: after signing out, ${screen && aside ? "they" : "it"} would last only until you close this tab. Delete a design to make room first, or sign out anyway.`, { label: "Sign out anyway", run: signOut, scope: "change" });
    return false;
  }
  const what = screen && room > 0 ? behind : screen && aside ? `the closet on screen and ${behind}` : screen ? "the closet on screen" : behind;
  const it = screen && aside && room < 1 ? "them" : "it";
  toast(`My designs is full (${MAX_DESIGNS}), so ${what} can’t be kept in it. Delete a design to make room first, or sign out without ${it}.`, { label: `Sign out without ${it}`, run: signOut, scope: "change" });
  return false;
}

function loadDesign(design, id) {
  const was = openedAs(id);
  opened++; // another design: a message with a button about the last one is put away at commit()
  ui.design = design;
  ui.docId = id;
  synced = was ? { id, hash: was.hash } : null;
  ui.selected = null;
  shotsUnder = pack(design); // its own views; the last design's are kept with that one
  ui.shots = readViews(shotsUnder); shotsKept = ui.shots.length > 0;
  ui.m2 = {}; ui.m2pend = null; ui.vb = {}; // measurements and zoom belonged to the old design
  $("#sendForm").elements.notes.value = ""; // and so did the notes for Artisan
  scene.clearMeasures();
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  depthWall = null;
  hist.list = []; hist.at = -1; // so does the undo history: undo must never write one design over another
  lastGood = null;              // take it as it was saved
  viaLink = false;
  ui.tab = lineItems(design).length ? "cabinets" : "room";
  closeMenu();
  kept = null;
  commit();
  baseline = encode(D());
  kept = was;
  scene.unveil();
}
function offerOriginal() {
  const item = docItem();
  if (!kept || !item || encode(D()) === baseline) return;
  const was = kept;
  kept = null;
  // After the handler that made the change has said its own piece (it is still read out), so
  // the offer is the message that stays on screen. A warning about the room goes with it.
  // If the handler says something of its own after the change, neither is lost: a plain message
  // (a size it corrected, the custom room's cabinets left out, the parts list updated) begins the
  // offer; one with a button of its own (what a custom room left out, with Undo) or one that stays
  // keeps the screen, and the offer is made at the next change instead.
  // (In a browser that isn't keeping anything they are not being saved: the words say what is true.)
  const base = memLib ? `Your changes go into “${item.name}”, kept until you close this tab.` : `Your changes are saving to “${item.name}”.`;
  const msg = withHeadsUp(base);
  const warned = msg.slice(0, msg.length - base.length).trim(); // the warning, said already by commit()
  const said = toastSeq, early = toastSeq > 0 && lastSaid.turn === turnNow() && lastSaid.msg !== headsUp; // the handler spoke before commit()
  setTimeout(() => {
    const offer = { label: "Keep the original", run: () => keepOriginal(was), scope: "design", keep: was };
    if (toastSeq === said && !early) return toast(msg, { ...offer, heard: warned });
    if (lastSaid.button) { kept = was; return; }
    const first = `${lastSaid.msg}${/[.!?]$/.test(lastSaid.msg) ? "" : "."}`;
    toast(`${first} ${msg}`, { ...offer, heard: `${first} ${warned}`.trim() });
  }, 0);
}
// Put the saved design back as it was opened, and carry on with the changes in a copy.
function keepOriginal(was) {
  const from = docItem();
  if (!from) return toast("That design is no longer in your list.");
  // (The list is read again first. If another tab has saved newer work into this design since,
  // that work stays: see keepApart in library.js.)
  const out = saveLib((l) => { const o = keepApart(l, ui.docId, D(), was, synced && synced.id === ui.docId ? synced.hash : null); if (o) ui.docId = o.copy.id; return o; });
  if (!ui.docId) return toast("That design is no longer in your list.");
  if (!out) { kept = was; return toast(`My designs is full (${MAX_DESIGNS}). Delete one to make room first.`); } // the offer is made again at a later change
  kept = null; // the copy is new: there is no original of it to keep
  // the views went along with the changes, so the closet that is back as it was gets its own again
  if (was.shots?.length) try { localStorage.setItem(VIEWS_KEY, keepViews(localStorage.getItem(VIEWS_KEY), was.hash, was.shots)); } catch { /* private mode, or full */ }
  baseline = encode(D());
  render();
  if (libOpen()) renderLib();
  if (!out.elsewhere) return toast(`“${from.name}” is back as it was. Your changes are in “${out.copy.name}”.`);
  toast(`“${from.name}” was changed in another tab since, so it was left as it is there. Your changes are in “${out.copy.name}”${out.original ? `, and the closet as you first opened it is “${out.original.name}”` : ""}.`, STAY);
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
  const name = cleanName(e.target.elements.name.value, "");
  if (!naming || !needName(e.target.elements.name, "Please type a name for this design.") || !name) return;
  $("#nameDlg").close();
  if (naming.id) {
    const item = saveLib((l) => renameDesign(l, naming.id, name));
    // An offer on screen names the design by its old name: it is put away and made again, with the new one, at the next change.
    if (item && naming.id === ui.docId && toastOn?.keep) { kept = kept || toastOn.keep; hideToast(); }
    libSay(item ? `Renamed to “${item.name}”.` : "That design is no longer in your list.");
  } else {
    const item = saveLib((l) => { const it = addDesign(l, D(), name); if (it) ui.docId = it.id; return it; });
    if (item) {
      // Nothing else is written: the stored design and the address stay as they are until the
      // saved closet is changed (see autosave). A reload shows the link again, as this saved design.
      viaLink = false; baseline = encode(D()); kept = null;
      record("save", { layout: layoutName(D()), total: totalPrice(D()), modules: lineItems(D()).filter(isModuleLine).length });
    }
    libSay(!item ? `My designs is full (${MAX_DESIGNS}). Delete one to make room first.`
      : memLib ? `Kept as “${item.name}” until you close this tab: this browser isn’t saving designs.`
      : `Saved as “${item.name}”. Your changes now save by themselves.`);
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
// The small pictures are drawn one at a time, a frame apart: with many closets the window is there at once and they
// come in after it. Each time the open design is put back in the 3D view behind the window.
let drawingThumbs = false;
function drawThumbs() {
  if (drawingThumbs) return;
  drawingThumbs = true;
  const next = () => {
    const item = libOpen() && lib.items.find((it) => !thumbs.has(it.hash));
    if (!item) { drawingThumbs = false; return; }
    const url = scene.thumbnail(designOf(item));
    scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch });
    thumbs.set(item.hash, url);
    const spot = url && $(`#libBody [data-pic="${item.id}"]`);
    if (spot) spot.replaceWith(Object.assign(new Image(96, 72), { src: url, alt: "" }));
    requestAnimationFrame(() => setTimeout(next));
  };
  requestAnimationFrame(() => setTimeout(next));
}
function drawLib() {
  const cards = lib.items.map(cardOf);
  const still = sendable(lib, [...cart]); // an emptied closet's box is greyed out, so it could not be unticked by hand
  for (const id of [...cart]) if (!still.includes(id)) cart.delete(id);
  for (const h of [...thumbs.keys()]) if (!cards.some((c) => c.hash === h)) thumbs.delete(h);
  if (cards.some((c) => !thumbs.has(c.hash))) drawThumbs();
  const chosen = cartOf(lib, [...cart]);
  const n = chosen.cards.length;
  const unsaved = !ui.docId && lineItems(D()).length > 0, others = strays();
  const when = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const row = (c) => {
    const now = c.id === ui.docId, name = esc(c.name);
    return `<li class="${now ? "now" : ""}">
      <input type="checkbox" data-pick="${c.id}" ${cart.has(c.id) ? "checked" : ""} ${c.modules ? "" : "disabled"} aria-label="Include ${name} in the request to Artisan" title="${c.modules ? "Include in the request to Artisan" : "Nothing in this closet yet"}">
      ${thumbs.get(c.hash) ? `<img src="${thumbs.get(c.hash)}" alt="" width="96" height="72">` : `<span class="lib-nopic" data-pic="${c.id}"></span>`}
      <div class="lib-meta"><span class="lib-name"><b title="${name}">${name}</b>${now ? `<span class="lib-tag">Open now</span>` : ""}</span>
        <i>${esc(c.layout)} · ${c.modules} cabinet${c.modules === 1 ? "" : "s"} · saved ${when(c.updated)}</i></div>
      ${priced() ? `<em>${exact(c.total)}</em>` : ""}
      <div class="lib-acts">
        <button type="button" class="btn ghost sm" data-lib="open" data-id="${c.id}" ${now ? "disabled" : ""} aria-label="Open ${name}">Open</button>
        <button type="button" class="btn ghost sm" data-lib="rename" data-id="${c.id}" aria-label="Rename ${name}">Rename</button>
        <button type="button" class="btn ghost sm" data-lib="copy" data-id="${c.id}" aria-label="Duplicate ${name}">Duplicate</button>
        <button type="button" class="btn ghost sm danger" data-lib="del" data-id="${c.id}" aria-label="Delete ${name}">Delete</button>
      </div></li>`;
  };
  $("#libBody").innerHTML = `
    <p class="lib-intro">Save a closet for every room, then send the ones you want to Artisan as one request.</p>
    ${unsaved ? `<div class="lib-unsaved"><span>${viaLink ? "The closet from the link isn’t in your list." : "The closet you’re working on isn’t saved yet."}</span><button type="button" class="btn dark sm" data-lib="save">Save it</button></div>` : ""}
    ${!ownHere && ownBack() ? `<div class="lib-unsaved"><span>Your own design, from before you opened the link, is kept.</span><button type="button" class="btn ghost sm" data-lib="own">Back to my own design</button></div>` : ""}
    ${others ? `<div class="lib-unsaved"><span>${straysText(others)} Yours?</span><button type="button" class="btn ghost sm" data-lib="claim">Add ${others === 1 ? "it" : "them"} here</button></div>` : ""}
    ${cards.length ? `<ul class="lib">${cards.map(row).join("")}</ul>` : `<p class="lib-empty">No saved designs yet.${unsaved ? "" : " Add a cabinet to your closet, then save it here."}</p>`}
    <div class="lib-foot">
      <p class="lib-flash" ${libNote ? "" : "hidden"}>${esc(libNote)}</p>
      <p class="lib-sum">${n ? `<span>${n} closet${n === 1 ? "" : "s"} in this request</span>${priced() ? `<b>${exactHtml(chosen.total)}</b>` : ""}` : `<span>${cards.length ? "Tick the closets you want to send together." : ""}</span>`}</p>
      <div class="dlg-actions">
        <button type="button" class="btn ghost" data-lib="new">New design</button>
        <button type="button" class="btn ghost" data-lib="close">Close</button>
        <button type="button" class="btn primary" data-lib="send" ${n ? "" : "disabled"}>${n > 1 ? `Send ${n} closets to Artisan` : "Send to Artisan"}</button>
      </div>
      <p class="lib-demo">${owner ? "Demo: this list is kept in this browser. With a real account it follows you to any device." : "You are here as a guest, so this list is kept in this browser only. When you sign in, it goes along into your account."}</p>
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
  if (act === "own") { if (backToOwn()) $("#libDlg").close(); else renderLib(); return; }
  if (act === "new") { if (newDesign()) $("#libDlg").close(); else renderLib(); return; }
  if (act === "open") { if (openDesign(id)) $("#libDlg").close(); else renderLib(); return; }
  if (act === "claim") claimStrays();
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

const PRESS = TOUCH ? "tap" : "click";
// A new design in a room of its own shape, with nothing in it yet. False when there is no room to put the closet on the screen aside.
function emptyRoom() {
  if (!leaveDesign()) return false;
  loadDesign(blankDesign(), null);
  if (!ui.mode) setMode("standard");
  ui.tab = "room";
  $('#panel [data-preset="custom"]')?.click();
  return true;
}
// The window opens where it was left: Cancel or Escape in the middle of an outline doesn't cost the corners placed so
// far. With nothing drawn, a room that is more than a plain box shows as it stands, ready to be drawn on.
// `anew` (from the guided start): the drawing becomes a new design. The closet on the screen stays there until it is used.
function openDraw(anew = false) {
  if (draw.of !== opened || !draw.pts.length || draw.anew !== anew) {
    Object.assign(draw, { pts: [], closed: null, hover: null, dir: "R", box: [...DRAW_VIEW], msg: "", of: opened, anew });
    const now = isCustom(D()) && !anew ? D().shape.pts : [];
    if (now.length > 4) {
      draw.closed = now.map((p) => [...p]); draw.pts = now.map((p) => [...p]);
      draw.msg = "This is your room as it stands. Undo opens it again to change it, or Start again.";
    }
  } else draw.msg = draw.closed ? "Here is the room you drew. Use it, or Undo to change it." : `Here is your drawing so far: ${draw.pts.length} corner${draw.pts.length === 1 ? "" : "s"}. Carry on, or Start again.`;
  $("#drawIntro").textContent = `Looking down from above, ${PRESS} to place each corner. Walls stay square to each other. ${TOUCH ? "Tap" : "Click"} the first corner again to close the room.`;
  showAtTop("#drawDlg");
  fitDraw();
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
// Inches of floor to one pixel of the screen. (A phone's drawing area is small: what a finger has to hit goes by this.)
const drawPx = () => { const svg = $("#drawSvg"); return Math.max(draw.box[2] / (svg.clientWidth || 640), draw.box[3] / (svg.clientHeight || 427)); }; // inches to a pixel (on a phone on its side it is the height that has the drawing small)
// Where a click at floor position (x, z) puts the next corner: square to the last wall, on the
// snap grid, and in line with an earlier corner when it is close to one.
function drawTarget(x, z) {
  const g = draw.snap, grid = (v) => Math.round(v / g) * g;
  if (!draw.pts.length) return [grid(x), grid(z)];
  const last = draw.pts[draw.pts.length - 1];
  const tol = Math.max(draw.box[2] / 55, 12 * drawPx()); // about a dozen pixels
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
  const px = drawPx();
  const fs = 12.5 * px;
  const taken = []; // where a length stands already: one that would lie on it is left out, the list beside the drawing has them all
  const label = (a, b, cls = "") => {
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, horiz = a[1] === b[1];
    const text = `${+segLen(a, b).toFixed(2)}"`;
    const w = text.length * fs * 0.62 + fs * 0.7;
    const tx = horiz ? mx : mx + w / 2 + 5 * px, tz = horiz ? mz - 11 * px : mz;
    const at = [tx - w / 2, tz - fs * 0.75, tx + w / 2, tz + fs * 0.75];
    if (taken.some((o) => at[0] < o[2] && at[2] > o[0] && at[1] < o[3] && at[3] > o[1])) return "";
    taken.push(at);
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
  // the wall being drawn first, then the longest
  const words = (hv && last && !hv.close && segLen(last, hv.p) > 0 ? label(last, hv.p, hv.bad ? "next bad" : "next") : "")
    + [...segs].sort((p, q) => segLen(...q) - segLen(...p)).map(([a, b]) => label(a, b)).join("");
  svg.setAttribute("viewBox", draw.box.join(" "));
  svg.innerHTML = `
    <defs><pattern id="drawGrid" width="12" height="12" patternUnits="userSpaceOnUse" x="${gx0}" y="${gz0}"><path d="M12 0H0V12" class="dgrid"/></pattern>
      <pattern id="drawGrid5" width="60" height="60" patternUnits="userSpaceOnUse" x="${Math.floor(bx / 60) * 60}" y="${Math.floor(bz / 60) * 60}"><path d="M60 0H0V60" class="dgrid five"/></pattern></defs>
    <rect x="${bx}" y="${bz}" width="${bw}" height="${bh}" fill="url(#drawGrid)"/><rect x="${bx}" y="${bz}" width="${bw}" height="${bh}" fill="url(#drawGrid5)"/>
    ${draw.closed ? `<polygon class="droom" points="${pts.map((p) => p.join(",")).join(" ")}"/>` : ""}
    ${segs.map(([a, b]) => `<line class="dwall" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`).join("")}
    ${hv && last && !hv.close ? `<line class="dwall next ${hv.bad ? "bad" : ""}" x1="${last[0]}" y1="${last[1]}" x2="${hv.p[0]}" y2="${hv.p[1]}"/>` : ""}
    ${hv && hv.close ? `<line class="dwall next" x1="${last[0]}" y1="${last[1]}" x2="${first[0]}" y2="${first[1]}" stroke-dasharray="${6 * px} ${5 * px}"/>` : ""}
    ${words}
    ${draw.closed ? "" : draw.pts.map((p, i) => `<circle class="dpt ${i === 0 ? "first" : ""} ${i === 0 && hv?.close ? "hit" : ""}" cx="${p[0]}" cy="${p[1]}" r="${(i === 0 ? 6 : 4) * px}"/>`).join("")}
    ${hv && !hv.close && !last ? `<circle class="dpt ghost" cx="${hv.p[0]}" cy="${hv.p[1]}" r="${5 * px}"/>` : ""}
    <text class="dscale" x="${bx + 8 * px}" y="${bz + bh - 8 * px}" font-size="${fs}">Each square is 1 ft</text>`;
  svg.setAttribute("aria-label", draw.closed ? `A closed room with ${n} walls.` : n ? `${n} corner${n === 1 ? "" : "s"} placed. The room is not closed yet.` : `Empty drawing area. ${TOUCH ? "Tap" : "Click"} to place the first corner.`);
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
  const reach = Math.max(draw.box[2] / 45, (TOUCH && e.pointerType !== "mouse" ? 22 : 10) * drawPx()); // a finger covers more than a pointer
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
    if (!draw.anew && isCustom(D()) && JSON.stringify(D().shape.pts) === JSON.stringify(draw.closed)) return $("#drawDlg").close(); // the room as it stands
    if (draw.anew && !emptyRoom()) return $("#drawDlg").close();
    const hadCabinets = lineItems(D()).length > 0;
    if (!applyOutline(D(), draw.closed)) { draw.msg = "That outline can’t be used as a room."; return renderDraw(); }
    $("#drawDlg").close();
    ui.selected = null;
    ui.wall = walls()[0];
    ui.m2 = {}; ui.m2pend = null; ui.vb = {};
    scene.clearMeasures();
    commit({ room: true, anew: true });
    record("draw", { walls: draw.closed.length });
    draw.pts = []; // it is the room now: the next time, the window opens on that
    return toast(`Your room is drawn: ${draw.closed.length} walls.${hadCabinets ? " Undo brings back the old room and its cabinets." : " Tick the walls that get cabinets, and move the door if it’s in the wrong place."}${draw.anew ? keptNote() : ""}`);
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
  const p = [last[0] + v[0] * len, last[1] + v[1] * len], first = draw.pts[0];
  if (draw.pts.length >= 3 && p[0] === first[0] && p[1] === first[1]) drawShut(); // back on the first corner: that closes the room, as a click there does
  else if (!drawAddPoint(p) && !started) draw.pts.pop();
  keepFocusIn("#drawDlg", renderDraw);
});
// Open a window that has fields to fill in, at its top. On a touch screen none of them is chosen yet: that would bring the
// keyboard up over the rest of it.
function showAtTop(sel) {
  const dlg = $(sel), title = dlg.querySelector("h2");
  dlg.showModal();
  if (TOUCH) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  dlg.scrollTop = 0;
}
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

// Someone else is at the designer from here on (`user`: null when they signed out): the list and the open design are
// theirs, not the last person's. `how`: { guest, stay }, see joinAccount.
function switchOwner(user, { guest = false, stay = false } = {}) {
  const next = user?.email || null;
  if ((next || "").toLowerCase() === (owner || "").toLowerCase()) return;
  keptTold = true; // what is kept from here on is said below
  // Nobody was signed in, and what is in this browser was made by whoever signs in now: they had been here as a guest,
  // or no one else has an account in it.
  if (!owner && (guest || !othersHere(next))) return joinAccount(next, guest, stay);
  const leaving = owner; // null: someone else's guest closet may still be here
  const hadDoc = !!ui.docId;
  // (No message here: the sign-in screen is going up or coming down. Before a sign-out,
  // beforeSignOut() has already made sure there is room, or the customer chose to go without.)
  leaveDesign(true);
  const wasSaved = hadDoc || !!ui.docId;
  // So is the design that was put aside for a shared link (a guest's goes into the guest list).
  const aside = fileOwn();
  if (leaving) {
    // With nothing else of theirs open, it is the one they come back to: ui.docId only carries that into the list (saveLib
    // writes `current`), and is cleared a few lines down, before anything can be saved under it.
    if (aside && !ui.docId) { ui.docId = aside.id; saveLib(); }
    ownHere = true; // nothing is aside now
  }
  newOwner(next);
  ui.docId = null;
  if (!next) { // no message for the person who has just left stays for the next one, nor their closets and prices in windows that are shut
    hideToast();
    for (const q of ["#sendWhat", "#libBody", "#ivBody", "#ctx", "#fly", "#tip"]) $(q).replaceChildren();
  }
  openingReady = false; // what there is to say to the next one comes as one message, once greet() has run
  if (viaLink && next) {
    // Signing in on someone's link: it stays on screen. The design this person had open waits in
    // My designs and behind "Back to my own design", as it does when a link opens while signed in.
    // What this browser had stored was left by whoever used it signed out; from here it is theirs.
    const mine = find(lib, lib.current);
    try {
      if (mine) { localStorage.setItem(OWN_KEY, mine.hash); localStorage.setItem(STORE_KEY, mine.hash); }
      else localStorage.removeItem(OWN_KEY);
    } catch { /* private mode */ }
    if (mine) saveLib((l) => { l.aside = l.current; });
    render();
    // (said here, not at start-up: then it was behind the sign-in screen, about the sample closet)
    if (mine) tellOpening("This closet came with the link you opened. Your own is kept.", false, OWN_AGAIN);
    return tellStrays();
  }
  const item = find(lib, lib.current), design = designOf(item);
  if (design) loadDesign(design, item.id);
  else if (wasSaved || leaving) loadDesign(defaultDesign(), null); // after a sign-out the next person starts clean: no room and no undo history of the last one
  else render();
  tellStrays();
}
// The list on show is `next`'s from here on.
function newOwner(next) {
  if (memLib) memLibs.set(owner, memLib);
  owner = next;
  memLib = memLibs.get(next) || null; libWarned = false;
  cart.clear(); thumbs.clear();
  lib = freshLib();
  making++; $("#printFrame")?.remove(); $("#live").textContent = ""; // nor does their PDF stay in the page, or the last words read out
  momentPassed(); // a message with a button, or news, for the person before is not for this one
}
// Closets that were saved in this browser without an account, while somebody else has one here: only the person who made them
// knows whose they are, so whoever signs in is told, and adds them in My designs.
const strays = () => (owner && !memLib ? loadLibrary(null).items.length : 0);
const straysText = (n) => `${n === 1 ? "1 closet was" : `${n} closets were`} made in this browser without signing in.`;
function tellStrays() {
  const n = strays();
  if (n) tellOpening(`${straysText(n)} If ${n === 1 ? "it is" : "they are"} yours, add ${n === 1 ? "it" : "them"} in My designs.`, true, { label: "My designs", run: openLib, scope: "design" });
}
function claimStrays() {
  const had = loadLibrary(null);
  let moved = new Map();
  saveLib((l) => { moved = takeAlong(l, had.items); });
  const left = had.items.filter((it) => !moved.has(it.id));
  if (!memLib) storeLibrary(null, { ...had, items: left, current: null, aside: null });
  const n = moved.size, name = n === 1 && find(lib, moved.values().next().value)?.name;
  libSay([n && (name ? `“${name}” is in your list now.` : `${n} closets are in your list now.`), left.length && `My designs is full (${MAX_DESIGNS}). Delete one to make room for ${!n ? (left.length === 1 ? "it" : "them") : left.length === 1 ? "the other one" : `the other ${left.length}`}.`].filter(Boolean).join(" "));
}
// A guest signs in. It is the same person, with an account now: the closet on the screen stays there with its undo history,
// and what they saved as a guest goes along into the account's list. (So it is for someone who signs in at the front screen,
// where no one else has an account in this browser.) `stay`: they came for something about the closet on the screen, its
// price or its PDF. Otherwise, with nothing of theirs on it, the closet they had open last comes up.
function joinAccount(next, guest, stay) {
  const open = docItem(); // as this tab knew it last: when they signed in in another tab, that one has taken the list along already
  if (ui.docId) syncDoc();
  const had = freshLib(), doc = ui.docId, theirs = stay || viaLink || !!open || ownWork(D()), ticked = [...cart];
  newOwner(next);
  const last = find(lib, lib.current);
  let moved = new Map();
  ui.docId = null;
  saveLib((l) => {
    moved = takeAlong(l, had.items, doc);
    const there = open && find(l, open.id);
    ui.docId = moved.get(doc) || (there && sameWork(designOf(there), D()) ? there.id : null);
    l.aside = moved.get(had.aside) || l.aside;
  });
  if (naming?.id) naming.id = moved.get(naming.id) || naming.id;
  for (const id of ticked) { const to = moved.get(id) || id; if (find(lib, to)) cart.add(to); } // what they were about to send is still that
  for (const c of sending?.cards || []) c.id = moved.get(c.id) || c.id;
  const left = had.items.filter((it) => !moved.has(it.id)), rest = { ...had, items: left, current: null, aside: null };
  if (memLibs.has(null)) memLibs.set(null, rest);
  else if (had.items.length && !memLib) storeLibrary(null, rest); // (not while the account's list is only in this tab: then they stay where they are as well)
  let back = false; // a closet of theirs waits behind "Back to my own design"
  if (viaLink && last && !ownWork(ownDesign())) {
    try { localStorage.setItem(OWN_KEY, last.hash); localStorage.setItem(STORE_KEY, last.hash); back = true; } catch { /* private mode */ }
    if (back) saveLib((l) => { l.aside = last.id; });
  }
  if (!theirs && last) loadDesign(designOf(last), last.id); else render();
  if ($("#sendDlg").open) fillSend();
  if (libOpen()) renderLib();
  const n = moved.size, full = left.length && `My designs is full (${MAX_DESIGNS}), so ${left.length === 1 ? "one closet" : `${left.length} closets`} you saved here didn’t fit. Delete a design, then add ${left.length === 1 ? "it" : "them"} in My designs.`;
  const along = [n && `${n === 1 ? `“${find(lib, moved.values().next().value)?.name}”` : `The ${n} closets you saved here`} ${n === 1 ? "is" : "are"} in your account now.`, full].filter(Boolean).join(" ");
  if (guest) toast(["You’re signed in, and the prices are showing.", along].filter(Boolean).join(" "), full ? STAY : undefined);
  else if (along || back) tellOpening([back && "This closet came with the link you opened. Your own is kept.", along].filter(Boolean).join(" "), !!full, back ? OWN_AGAIN : null);
}
function icon(look, w) {
  return `<svg viewBox="-2 -6 ${w + 4} ${HEIGHT + 10}" class="mini">${drawModule(0, w, look, "", false)}</svg>`;
}
const exactHtml = (n) => exact(n).replace(/\.\d\d$/, "<small>$&</small>"); // a large total: its cents are smaller
// Small pictures of the cabinets, drawn with the closet's own light: one strip for each color, side by side in this order.
const PICS = ["open", "5s", "2hr", "1lhr", "door", "door2hr", "glass", "glasshr", "3dr", "3gdr", "3gdrhr", "shoe", "custom", "corner", "filler", "corner2hr", "corner2d2hr", "corner1s"];
const pic = (id) => `<i class="pic" style="--n:${Math.max(0, PICS.indexOf(id))}" aria-hidden="true"></i>`;
const picOf = (m, look) => (m.custom ? ownPic(m, look) : pic(m.style));
const cornerPic = ({ interior }) => pic(interior === "5s" ? "corner" : `corner${interior}`);
// An interior of the customer's own has its picture taken in a quiet moment, and kept. Until then, and where there is no
// lifelike view, it is drawn in lines.
const ownPics = new Map(), ownWanted = new Map();
let ownLater = 0;
function ownPic(m, look) {
  const one = { finish: D().finish, w: m.w, depth: m.depth, hinge: m.hinge || "L", custom: normalizeCustom(m.custom) }, key = JSON.stringify(one), url = ownPics.get(key);
  if (url) return `<i class="pic own" style="--r:${+(m.w / 30).toFixed(3)};background-image:url(${url})" aria-hidden="true"></i>`;
  if (scene.lifelike && !ownWanted.has(key)) { ownWanted.set(key, one); clearTimeout(ownLater); ownLater = setTimeout(takeOwn, 400); }
  return icon(look, m.w);
}
function takeOwn() {
  if (!ownWanted.size || !scene.lifelike) return;
  const field = document.activeElement, typing = field?.matches("input") && field.value !== field.defaultValue; // redrawn now, the panel would take a number that is half typed
  if (typing || mdrag || idrag || wdrag || pdrag || document.querySelector("dialog[open]")) { ownLater = setTimeout(takeOwn, 700); return; }
  if (ownPics.size > 60) ownPics.clear();
  for (const [key, one] of [...ownWanted].slice(0, 6)) {
    const url = scene.cabinetPicture(alone(one, one.finish), 60, { x: 0, y: 0, w: one.w, h: HEIGHT, far: 230 }, [Math.round(one.w * 2.8), HEIGHT * 2.8], { most: 8, type: "image/jpeg" });
    if (url) ownPics.set(key, url);
    ownWanted.delete(key);
  }
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // the closet itself again
  render(); // and these pictures in its lists
}
// One cabinet by itself, 60" along a wall painted as the closet's walls are.
const alone = ({ style = "5s", w, depth, hinge, custom, _seed = 0 }, finish) => ({ ...defaultDesign(), room: { ...D().room }, finish, crown: null, ceiling: 108, walls: { left: { width: 72, modules: [] }, right: { width: 72, modules: [] },
  back: { width: w + 120, modules: [{ style, w, depth, hinge: hinge || "L", custom: normalizeCustom(custom), pos: 60, _seed }] } } });
const picFile = (name) => new URL(`img/pick/${name}.webp`, document.baseURI).href;
const picture = (name, w, h) => `<img src="img/pick/${name}.webp" alt="" width="${w}" height="${h}" loading="lazy">`;
// Under a small picture there is room for a short name; the full one is on its card.
const SHORT = { open: "One shelf", "5s": "Open shelves", "2hr": "Double hanging", "1lhr": "Long hanging", door: "Solid door", door2hr: "Door, hanging", glass: "Glass door", glasshr: "Glass, hanging", "3dr": "Door and drawers", "3gdr": "Glass and drawers", "3gdrhr": "Glass, hanging, drawers", shoe: "Shoe rack" };

// ---- panel: the room ------------------------------------------------------------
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
      <button class="icon-btn" data-split="${w.i}" title="Add a 12&quot; jog in the middle of ${WALL_NAMES[w.k].toLowerCase()}" aria-label="Add a jog in ${WALL_NAMES[w.k].toLowerCase()}">⌐</button>
    </div>`).join("");
  return `<div class="custom-room">
      <button class="btn dark full draw-open" id="drawBtn">${ico("draw")}Draw the walls yourself</button>
      <div class="shape-row"><span>Or start from</span>${shapes}</div>
      <div class="wrows"><div class="wrow head"><span>Wall · cabinets</span><span>Length</span><span>Jog</span></div>${rows}</div>
      <p class="tiny">Tick the walls that get cabinets. Drag a wall on the floor plan to move it, or type its length; the walls next to it stretch to match.</p>
    </div>`;
}

function roomPane() {
  const d = D();
  const walk = isWalk(d);
  const pk = presetKey(d);
  const custom = isCustom(d);
  const presetBtns = Object.entries(PRESETS).map(([k, v]) => `
    <button class="layout ${pk === k ? "on" : ""}" data-preset="${k}" aria-label="${esc(v.name)}">${picture(`room-${k}`, 400, 300)}
      <span>${esc(v.name.replace("Walk-in, ", "").replace(/^./, (c) => c.toUpperCase()))}</span></button>`).join("") + `
    <button class="layout wide-tile ${custom ? "on" : ""}" data-preset="custom">${picture("room-custom", 400, 300)}
      <span>Any other shape<small>Draw your walls, or start from an L</small></span></button>`;
  const cabChecks = custom ? "" : walk ? `<div class="cabwalls"><span>Cabinets on</span>${SIDES.map((k) =>
    `<label class="check"><input type="checkbox" data-cab="${k}" ${d.cab[k] ? "checked" : ""}> ${WALL_NAMES[k].replace(" wall", "")}</label>`).join("")}</div>` : "";
  const sizeInputs = `
    ${custom ? "" : `<label class="field"><span>${walk ? "Back wall" : "Width"}</span>
      ${num(`min="24" max="400" step="0.25" data-roomw`, d.walls.back.width)}<small>${ftIn(d.walls.back.width)}</small></label>`}
    ${walk ? `<label class="field"><span>Side walls</span>
      ${num(`min="36" max="400" step="0.25" data-roomd`, d.walls.left.width)}<small>${ftIn(d.walls.left.width)}</small></label>` : ""}
    <label class="field"><span>Ceiling height</span>
      ${num(`min="${CEILING.min}" max="${CEILING.max}" step="0.25" data-ceiling`, d.ceiling)}<small>${d.ceiling < cabinetTop(d) ? `<b class="bad">Under the ${esc(topLabel(d))}</b>` : ftIn(d.ceiling)}</small></label>
    ${pro() ? `<label class="field"><span>Wall thickness</span>
      ${num(`min="${WALL_T.min}" max="${WALL_T.max}" step="0.25" data-wallthick`, d.wallT)}<small>Drywall over 2×4 studs is about 4.5"</small></label>` : ""}`;
  const depthInputs = walls().map((k) => {
    const dep = wallDepth(d, k);
    return `<label class="field"><span>${walls().length > 1 ? `Depth, ${WALL_NAMES[k].toLowerCase()}` : "Cabinet depth"}</span>
        <select data-walldepth="${k}">
          ${dep === "mixed" ? `<option value="" selected disabled>Mixed</option>` : ""}
          ${Object.entries(DEPTHS).map(([dk, v]) => `<option value="${dk}" ${dep === dk ? "selected" : ""}>${v.label}</option>`).join("")}
        </select></label>`;
  }).join("");
  const cornerInputs = cornerSpots(d).filter((key) => cornerPlace(d, key).walls.every((k) => d.cab[k])).map((key) => {
    const c = cornerOn(d, key);
    const opts = [`<option value="">No corner unit</option>`, ...CORNERS.flatMap((cc) =>
      CORNER_INTERIORS.filter((i) => !i.only || i.only === cc.code).map((i) =>
        `<option value="${cc.code}|${i.id}" ${c && c.code === cc.code && c.interior === i.id ? "selected" : ""}>${cc.code} · ${cc.size}" ${DEPTHS[cc.depth].label} · ${i.name}</option>`))].join("");
    return `<label class="field wide"><span>${cornerName(d, key)}</span><select data-corner="${key}">${opts}</select></label>`;
  }).join("");

  // windows and doors
  const openWalls = custom ? d.shape.ids : walk ? ["back", "left", "right", "front"] : ["back"];
  const openRows = d.openings.map((o, i) => {
    if (!openWalls.includes(o.wall)) return "";
    const along = custom ? "From wall start" : o.wall === "left" || o.wall === "right" ? "From back" : "From left";
    return `<div class="orow" data-oi="${i}">
      <div class="orow-h"><b>${o.kind === "window" ? "Window" : "Door"}</b>
        <select data-o="wall">${openWalls.map((k) => `<option value="${k}" ${o.wall === k ? "selected" : wallLength(d, k) < o.w ? "disabled" : ""}>${WALL_NAMES[k]}</option>`).join("")}</select>
        <button class="icon-btn del" data-delopen="${i}" title="Remove">${ico("close")}</button></div>
      <div class="orow-f">
        <label>${along}${num(`step="0.25" min="0" data-o="at"`, o.at)}</label>
        <label>Width${num(`step="0.25" min="12" data-o="w"`, o.w)}</label>
        <label>Height${num(`step="0.25" min="12" data-o="h"`, o.h)}</label>
        ${o.kind === "window" ? `<label>Sill${num(`step="0.25" min="0" data-o="sill"`, o.sill)}</label>`
          : `<label class="wide">Swings<select data-o="swing"><option value="in" ${o.swing !== "out" ? "selected" : ""}>Into the closet</option><option value="out" ${o.swing === "out" ? "selected" : ""}>Out / sliding</option></select></label>`}
      </div></div>`;
  }).join("");
  const obRows = d.obstacles.map((b, i) => `<div class="orow" data-bi="${i}">
      <div class="orow-h"><b>${b.kind === "column" ? "Column" : "Soffit / beam"}</b><button class="icon-btn del" data-delob="${i}" title="Remove">${ico("close")}</button></div>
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
        <select data-slope="wall"><option value="">None</option>${slopeWalls.map((k) => `<option value="${k}" ${sl?.wall === k ? "selected" : ""}>Low at the ${WALL_NAMES[k].toLowerCase()}</option>`).join("")}</select></div>
      ${sl ? `<div class="orow-f">
        <label>Height at that wall${num(`step="0.25" min="24" data-slope="knee"`, sl.knee)}</label>
        <label>Slope width${num(`step="0.25" min="6" data-slope="run"`, sl.run)}</label>
      </div><p class="tiny">Attic rooms: the ceiling rises from the low wall to full height over the slope width.</p>` : ""}
    </div>`;
  const nRoom = d.openings.filter((o) => openWalls.includes(o.wall)).length + d.obstacles.length + (sl ? 1 : 0);
  return `
      <h3>Shape</h3>
      <div class="layouts" aria-label="Shape of the closet">${presetBtns}</div>
      <p class="tiny guide-line">Not sure where to start? <button type="button" class="link" data-guide>Answer 4 questions</button> and we lay it out for you.</p>
      ${cabChecks}
      ${custom ? customRoomHtml(d) : ""}
      <h3>Size <small>wall to wall, in inches</small></h3>
      <div class="fields">${sizeInputs}</div>
      <p class="tiny">The cabinets are ${HEIGHT}" tall, so the ceiling has to be at least that.${custom ? " Walls are numbered clockwise, seen from above." : ""}</p>
      <h3>Cabinet depth${cornerInputs ? " and corners" : ""}</h3>
      <div class="fields">${depthInputs}${cornerInputs}</div>
      <details class="roomx" ${ui.roomOpen ? "open" : ""}><summary>${pro() ? `Windows, doors, columns${custom ? "" : " and slopes"}` : d.obstacles.length || d.slope ? `Windows, doors${d.obstacles.length ? ", columns" : ""}${d.slope ? " and slopes" : ""}` : "Windows and doors"}${nRoom ? ` <em>${nRoom}</em>` : ""}</summary>
        <p class="tiny">Cabinets can’t go over a window (unless its sill is above ${cabinetTop(d)}"${stackTop(d) ? ", the top of the tallest cabinets" : d.crown ? ", the cabinets with crown" : ""}), a door or its swing, a column, a low soffit, or a sloped ceiling under ${cabinetTop(d)}".</p>
        ${d.type === "reach" ? `<p class="tiny">The closet’s own door is at its front, across from the cabinets, so it takes nothing off this wall.</p>` : ""}
        ${openRows}${obRows}${slopeRow}
        <div class="add-room">
          <button class="btn ghost sm" data-addopen="window">+ Window</button>
          ${d.type === "reach" ? "" : `<button class="btn ghost sm" data-addopen="door">+ Door</button>`}
          ${pro() ? `<button class="btn ghost sm" data-addob="column">+ Column</button>
          <button class="btn ghost sm" data-addob="soffit">+ Soffit</button>` : ""}
        </div>
      </details>`;
}

// ---- panel: the cabinets --------------------------------------------------------------
// The corners the unit `cn` can't go in as the closet stands, and why (cornerTrouble). Kept for the closet it was worked out
// for, and while something is carried as it was.
let fullKept = null;
function cornersFull(d, cn) {
  const key = JSON.stringify([d, cn.code]);
  if (fullKept?.key !== key && !(ui.dragShow && fullKept)) fullKept = { key, is: Object.fromEntries(cornerSpots(d).map((k) => [k, cornerTrouble(d, k, cn)]).filter(([, why]) => why)) };
  return fullKept.is;
}
// A problem as it is said of the corner unit itself, after its corner has been named: "it would hit the door on wall 4".
const ofIt = (d, key, problem) => problem.replace(new RegExp(`${cornerRef(d, key)}\\b`, "i"), "it");
// What the chosen corner unit asks of its two walls, or why it can't go there yet.
function cornerHint(d, cn, full) {
  const { walls: on } = cornerPlace(d, cn.side), [a, b] = isCustom(d) ? [...on].sort((p, q) => p.slice(1) - q.slice(1)) : on, { size } = cornerByCode[cn.code];
  const over = /^(.*) would be over by ([\d.]+)"\.$/.exec(full || ""), wall = over && over[1].replace(/^./, (c) => c.toLowerCase());
  const cabs = over && on.some((k) => wallRef(k) === wall && d.walls[k].modules.length); // there is something on that wall to take off
  if (over) return `<p class="hint full">No room for it here${cabs ? " yet" : ""}: ${wall} needs ${over[2]}" more. ${cabs ? `Take a cabinet off ${wall}, or make one narrower.` : `Pick a smaller one or another corner, or make ${wall} longer.`}</p>`;
  if (full) return `<p class="hint full">It can’t go here: ${esc(ofIt(d, cn.side, full))}</p>`;
  return `<p class="hint">It takes ${size}" of ${wallRef(a)} and ${size}" of ${wallRef(b)}, so the cabinets there need to leave that much room.</p>`;
}
// A custom room from above, small, with a button in every corner that can take a corner unit. It shows what stands in the
// room, and the unit to be added in the corner that is picked. All of it is to scale, but that a part of the room too narrow
// for its buttons is drawn wider than it is.
function cornerMap(d, spots, cn, full) {
  const pad = 20, box = shapeBox(d), s = Math.min(216 / box.W, 136 / box.D), LEAST = CORNERS[0].size;
  const scale = (i, most) => { // from inches to the drawing's points, along one side of it
    const at = [...new Set(d.shape.pts.map((p) => p[i]))].sort((a, b) => a - b), gaps = at.slice(1).map((v, n) => v - at[n]);
    const steps = (k) => gaps.map((g) => Math.max(g * k, g < LEAST ? 0 : Math.min(52, most / gaps.length))), sum = (l) => l.reduce((a, b) => a + b, 0);
    let k = s;
    while (sum(steps(k)) > most + 0.1 && k > 0.01) k *= 0.97;
    const wide = steps(k), to = (v) => { let x = 0; for (let n = 0; n < gaps.length; n++) { if (v <= at[n + 1] || n === gaps.length - 1) return x + ((v - at[n]) / gaps[n]) * wide[n]; x += wide[n]; } return x; };
    return { to, long: Math.round(sum(wide)) + 2 * pad };
  };
  const X = scale(0, 216), Y = scale(1, 136), w = X.long, h = Y.long;
  const at = ([x, z], dx = 0, dy = 0) => [+(pad + X.to(x) + dx).toFixed(1), +(pad + Y.to(z) + dy).toFixed(1)], line = (pts) => pts.map((p) => at(p).join(",")).join(" ");
  const ell = (u, S, dd) => line([[0, 0], [S, 0], [S, dd], [dd, dd], [dd, S], [0, S]].map(([x, z]) => cornerPoint(u, x, z)));
  const cc = cornerByCode[cn.code], now = cornerOn(d, cn.side), same = now?.code === cn.code && now.interior === cn.interior;
  const cabs = footprints(d).filter((b) => b.wall !== `c${cn.side}`).map((b) => `<polygon class="cm-cab" points="${line([[b.x[0], b.z[0]], [b.x[1], b.z[0]], [b.x[1], b.z[1]], [b.x[0], b.z[1]]])}"/>`).join("");
  const sides = shapeWalls(d).map((f) => {
    const P = (t) => [f.A[0] + f.u[0] * t, f.A[1] + f.u[1] * t], [tx, ty] = at(P(f.len / 2), -10 * f.n[0], -10 * f.n[1]), on = d.cab[f.k] ? " on" : "";
    const doors = d.openings.filter((o) => o.wall === f.k && o.kind === "door").map((o) => `<polyline class="cm-door" points="${line([P(o.at), P(o.at + o.w)])}"/>`).join("");
    return `<polyline class="cm-wall${on}" points="${line([f.A, f.B])}"/>${doors}<text class="cm-no${on}" x="${tx}" y="${(ty + 4).toFixed(1)}">${f.k.slice(1)}</text>`;
  }).join("");
  const middles = spots.map((key) => { // each button's middle, a little way into the room
    const u = cornerPlace(d, key), o = at(u.P), [i, j] = [u.a, u.b].map((way, n) => { const q = at([u.P[0] + way[0] * u.lens[n], u.P[1] + way[1] * u.lens[n]]); return Math.min(14, Math.hypot(q[0] - o[0], q[1] - o[1]) * 0.28); });
    return [o[0] + u.a[0] * i + u.b[0] * j, o[1] + u.a[1] * i + u.b[1] * j];
  });
  const apart = Math.min(...middles.flatMap(([x, y], i) => middles.slice(i + 1).map(([a, b]) => Math.hypot(a - x, b - y)))); // in a room of very many walls some are close together all the same
  const words = (key) => { const there = cornerOn(d, key); return `${cornerName(d, key)}${there ? `: ${cornerInfo(there).code} is there` : full[key] ? ": no room for this one yet" : ""}`; };
  const dots = spots.map((key, i) => {
    const [x, y] = middles[i], there = cornerOn(d, key);
    return `<button type="button" class="cdot${key === cn.side ? " on" : ""}${there ? " has" : full[key] ? " nofit" : ""}" data-cside="${key}" style="left:${((x / w) * 100).toFixed(2)}%;top:${((y / h) * 100).toFixed(2)}%" title="${words(key)}" aria-label="${words(key)}">${there ? ico("check") : ico("plus")}</button>`;
  }).join("");
  return `<div class="cmap" role="group" aria-label="Which corner" style="width:${w}px;aspect-ratio:${w}/${h}${apart < 26 ? `;--dot:clamp(12px, ${(((apart - 3) / w) * 100).toFixed(1)}cqw, 22px)` : ""}">
      <svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><polygon class="cm-floor" points="${line(d.shape.pts)}"/>${cabs}<polygon class="cm-unit${full[cn.side] && !same ? " bad" : ""}" points="${ell(cornerPlace(d, cn.side), cc.size, DEPTHS[cc.depth].inches)}"/>${sides}</svg>${dots}</div>
      <select class="cmap-is" data-cpick aria-label="Which corner">${spots.map((key) => `<option value="${key}" ${key === cn.side ? "selected" : ""}>${cornerName(d, key)}${cornerOn(d, key) ? ` · ${cornerInfo(cornerOn(d, key)).code}` : full[key] ? " · no room yet" : ""}</option>`).join("")}</select>`;
}

// What is open on each wall for a cabinet (openWall), kept for the closet it was worked out for. While a cabinet is carried it stays as it was.
let openKept = null;
function openWalls(d) {
  const key = JSON.stringify([d.type, d.cab, d.walls, d.corners, d.openings, d.obstacles, d.slope, d.ceiling, d.shape, d.crown, d.island, ui.depth]);
  if (openKept?.key !== key && !(ui.dragShow && openKept)) openKept = { key, is: Object.fromEntries(walls().map((k) => [k, openWall(d, k, ui.depth)])) };
  return openKept.is;
}
function cabinetPane() {
  const d = D();
  if (!walls().includes(ui.wall)) ui.wall = walls()[0];
  if (depthWall !== ui.wall) { depthWall = ui.wall; ui.depth = usualDepth(d, ui.wall); }
  const geo = wallGeometry(d);
  const g = geo[ui.wall], opens = openWalls(d), openOn = (k) => (geo[k].free > 0 && opens[k] ? opens[k] : { free: geo[k].free, longest: geo[k].free, by: "" }), open = openOn(ui.wall);
  const tabs = walls().length < 2 ? "" : `<div class="tabs" role="group" aria-label="Which wall">${walls().map((k) => {
    const { free } = openOn(k);
    return `<button class="tab ${ui.wall === k ? "on" : ""}" data-wall="${k}">${WALL_NAMES[k]}<small class="${free < 0 ? "bad" : ""}">${free < 0 ? `${-free}" over` : `${free}" free`}</small></button>`;
  }).join("")}</div>`;
  const depthBtns = Object.entries(DEPTHS).map(([k, v]) => `<button class="seg ${ui.depth === k ? "on" : ""}" data-depth="${k}">${v.label}</button>`).join("");
  const made = styleById[ui.style]?.filler ? null : styleById[ui.style]?.depths; // the depths the picked style comes in: beside its sizes only those can be chosen
  const depthPick = !made || made.length > 1 ? `<div class="segs">${depthBtns}</div>` : `<div class="segs">${Object.entries(DEPTHS).map(([k, v]) => `<button class="seg ${ui.depth === k ? "on" : ""}" data-depth="${k}" ${made.includes(k) ? "" : "disabled"}>${v.label}</button>`).join("")}</div><p class="hint">This one is only made ${DEPTHS[made[0]].label}.</p>`;
  const available = STYLES.filter((s) => s.depths.includes(ui.depth));
  const custom = ui.style === "custom", filler = ui.style === "filler", corner = ui.style === "corner";
  if (!custom && !filler && !corner && !available.find((s) => s.id === ui.style)) ui.style = available[0].id;
  const cornerSides = cornerSpots(d);
  const cn = ui.corner;
  if (!CORNER_INTERIORS.some((i) => i.id === cn.interior && (!i.only || i.only === cn.code))) cn.interior = CORNER_INTERIORS[0].id;
  const cornerFull = corner && cornerSides.length ? cornersFull(d, cn) : {}; // why it can't go in a corner, for those where it can't
  if (corner && cornerSides.length && !cornerSides.includes(cn.side)) { // the first free corner where it fits, best one between two walls of cabinets
    const good = (k) => (cornerFull[k] || cornerOn(d, k) ? 0 : 4) + cornerPlace(d, k).walls.filter((w) => d.cab[w]).length;
    cn.side = cornerSides.reduce((a, k) => (good(k) > good(a) ? k : a));
  }
  const cornerNow = cornerSides.includes(cn.side) ? cornerOn(d, cn.side) : null;
  const cornerPick = !corner ? "" : !cornerSides.length
    ? `<p class="hint corner-hint">${isCustom(d) ? `A corner unit goes where two walls meet, and takes at least ${CORNERS[0].size}" of both. No corner of this room has walls that long.`
      : "A corner unit goes where two walls meet, and a reach-in has only its back wall. Under Room, pick a walk-in or a room of your own shape, then come back here."}</p>`
    : `<h3>Which corner</h3>${isCustom(d) ? cornerMap(d, cornerSides, cn, cornerFull)
      : `<div class="segs" aria-label="Which corner">${cornerSides.map((k) => `<button class="seg ${cn.side === k ? "on" : ""}" data-cside="${k}">${k === "left" ? "Back-left" : "Back-right"}${d.corners[k] ? " ✓" : ""}</button>`).join("")}</div>`}
      <h3>Size</h3><div class="chips">${CORNERS.map((c) => `<button class="chip ${cn.code === c.code ? "on" : ""}" data-ccode="${c.code}" title="${c.code}: ${c.size}&quot; along each wall, ${DEPTHS[c.depth].label}">${c.size}" · ${DEPTHS[c.depth].label}</button>`).join("")}</div>
      <h3>Inside</h3><div class="chips">${CORNER_INTERIORS.filter((i) => !i.only || i.only === cn.code).map((i) => `<button class="chip ${cn.interior === i.id ? "on" : ""}" data-cint="${i.id}">${esc(i.name.replace(/^Corner (with )?/, "").replace(/^./, (ch) => ch.toUpperCase()))}</button>`).join("")}</div>
      ${cornerHint(d, cn, cornerFull[cn.side])}`;
  // One compact grid, in the catalog's group order, then "build your own", the corner unit and the filler strip.
  const card = (id, name, on) => `<button class="card ${on ? "on" : ""}" data-style="${id}" aria-haspopup="dialog" aria-expanded="${ui.fly && on}"><i class="shelf-pic">${pic(id)}</i><span>${esc(name)}</span></button>`;
  const styleCards = `<div class="cards" aria-label="Cabinet type">${GROUPS.flatMap((grp) => available.filter((s) => s.group === grp)).map((s) => card(s.id, SHORT[s.id] || s.name, ui.style === s.id)).join("")}
      ${card("custom", "Build your own", custom)}${card("corner", "Corner unit", corner)}${pro() || filler ? card("filler", "Filler strip", filler) : ""}</div>`;
  const widths = custom ? WIDTHS : filler || corner ? [] : allowedWidths(ui.style, ui.depth);
  if (!filler && !corner && !widths.includes(ui.width)) ui.width = widths.find((w) => w <= open.longest) || widths[widths.length - 1];
  const fw = clampFiller(ui.fillerW);
  const gapFits = g.free >= FILLER_MIN && g.free <= FILLER_MAX;
  const fit = fitFiller(g.free); // a quarter-inch size that goes into the gap
  const fillerPick = `<div class="chips">${gapFits ? `<button class="chip ${fw === fit ? "on" : ""}" data-fw="${fit}" title="The space left on this wall, to the quarter inch below">Fit the ${g.free}" gap</button>` : ""}${
      [1, 1.5, 2, 3, 4, 6].filter((w) => !(gapFits && w === fit)).map((w) => `<button class="chip ${fw === w ? "on" : ""} ${w > g.free + 0.001 ? "nofit" : ""}" data-fw="${w}" ${w > g.free + 0.001 ? `title="Wider than the ${g.free}&quot; left on this wall" aria-label="${w} inches, wider than the space left"` : ""}>${w}"</button>`).join("")}
      <label class="fw any">or ${num(`min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" data-fwpick aria-label="Filler width, inches"`, fw)}</label></div>
    <div class="segs filler-side" aria-label="Where the filler goes"><button class="seg ${ui.fillerSide === "L" ? "on" : ""}" data-fside="L">At the ${ends(ui.wall).lo} end</button><button class="seg ${ui.fillerSide === "R" ? "on" : ""}" data-fside="R">At the ${ends(ui.wall).hi} end</button></div>`;
  const widthChips = filler || corner ? "" : WIDTHS.map((w) => {
    const ok = widths.includes(w);
    const fits = w <= open.longest + 0.001;
    return `<button class="chip ${ui.width === w ? "on" : ""} ${ok && !fits ? "nofit" : ""}" data-width="${w}" ${ok ? "" : "disabled"} ${ok && !fits ? `title="Wider than the ${open.longest}&quot; that is open on this wall" aria-label="${w} inches, wider than the space left"` : ""}>${w}"</button>`;
  }).join("");
  const preview = custom ? { code: customCode(ui.width, ui.depth), price: null }
    : corner ? cornerInfo({ code: cn.code, interior: cn.interior })
    : moduleInfo({ style: ui.style, w: filler ? fw : ui.width, depth: ui.depth, hinge: "L" });
  const rest = custom || filler || corner ? null : keptFillRest(d, ui.wall, ui.style, ui.depth, !!ui.dragShow); // only what can really be placed
  const fill = rest ? rest.widths : [];
  const sameCorner = cornerNow && cornerNow.code === cn.code && cornerNow.interior === cn.interior;
  const addLabel = custom ? "Add and design"
    : corner ? (cornerNow ? "Change this corner" : cornerSides.length ? `Add to ${cornerRef(d, cn.side)}` : "Add")
    : `Add to ${WALL_NAMES[ui.wall].toLowerCase()}`;
  const fillFill = rest ? rest.fillers : [];
  const gapFill = gapFillers(d, ui.wall);
  const fillerBtn = gapFill.length
    ? `<button class="btn ghost full filler-btn" id="fillerBtn">${gapFill.length === 1
        ? `Close the ${gapFill[0].w}" gap with a filler`
        : `Close the gaps with ${gapFill.length} fillers: ${gapFill.map((f) => `${f.w}"`).join(", ")}`}</button>`
    : "";
  const clash = clashWords(d);
  // The same options as the right-click menu, for the keyboard and for touch: on every row.
  const moreBtn = `<button class="icon-btn" data-act="more" aria-haspopup="dialog" title="More options: depth, ${pro() ? "fillers, a stacker on top, " : ""}move to another wall">${ico("more")}</button>`;
  const gone = `<button class="icon-btn del" data-act="remove" title="Remove">${ico("close")}</button>`;
  listed = d.walls[ui.wall].modules.slice();
  const list = d.walls[ui.wall].modules.map((m, i) => {
    const info = moduleInfo(m);
    const why = clash.get(`${ui.wall}:${i}`), bad = why ? " clash" : "";
    const st = styleById[m.style];
    const sel = picked(ui.selected, ui.wall, i);
    const moves = d.walls[ui.wall].modules.length > 1 ? moveBtns(ui.wall, i, d.walls[ui.wall].modules.length, true) : "";
    if (st.filler) {
      return `<li class="${sel ? "sel" : ""} filler-row${bad}" data-index="${i}">
      ${pic("filler")}
      <button type="button" class="meta" data-act="pick" aria-expanded="${sel}"><b>Filler strip${bad ? ` <em class="clash-tag">⚠ ${why}</em>` : ""}</b><span>${m.w}" wide · ${info.code}${cost(info.price)}</span></button>
      <div class="order">${moreBtn}${gone}</div>
      ${sel ? `<div class="row-ctl">${pro() ? `<label class="fw">Width ${num(`min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" data-act="fwidth"`, m.w)}</label>` : ""}<div class="row-acts">${moves}</div></div>` : ""}</li>`;
    }
    const widthOpts = (m.custom ? WIDTHS : st.widths.filter((w) => st.depths.includes(m.depth))).map((w) => `<option value="${w}" ${w === m.w ? "selected" : ""}>${w}"</option>`).join("");
    const styleOpts = (m.custom ? `<option value="" selected>Custom interior</option>` : "") +
      STYLES.filter((s) => s.depths.includes(m.depth) && s.widths.includes(m.w)).map((s) => `<option value="${s.id}" ${!m.custom && s.id === m.style ? "selected" : ""}>${esc(s.name)}</option>`).join("");
    const hasDoors = m.custom ? m.custom.doors : st.hinged;
    const up = stackInfo(m);
    const hinge = hasDoors && doorLeaves(m.w, info.look.drawers) === 1 ? `<button class="mini-btn" data-act="hinge" title="Door hinge side">Hinge ${m.hinge === "R" ? "right" : "left"}</button>` : "";
    // one line each; the picked one opens
    return `<li class="${sel ? "sel" : ""}${bad}" data-index="${i}">
      ${picOf(m, info.look)}
      <button type="button" class="meta" data-act="pick" aria-expanded="${sel}"><b>${esc(info.custom ? "Your own interior" : info.name)}${bad ? ` <em class="clash-tag">⚠ ${why}</em>` : ""}</b><span>${m.w}" wide · ${info.code}${cost(info.price)}${up ? `${cost(up.price, " + ") || " +"} stacker` : ""}</span></button>
      <div class="order">${moreBtn}${gone}</div>
      ${sel ? `<div class="row-ctl"><select data-act="style">${styleOpts}</select><select data-act="width" title="Width">${widthOpts}</select>
        <div class="row-acts"><button class="mini-btn" data-act="interior" title="Choose shelves, rods, drawers and doors">${ico("interior")}Interior…</button>
          <button class="mini-btn" data-act="dup" title="Duplicate: add a copy next to it, same interior (D)">${ico("copy")}Duplicate</button>${hinge}${moves}</div></div>` : ""}</li>`;
  }).join("");
  flyParts = { custom, filler, corner, fw, cn, depthPick, widthChips, fillerPick, cornerPick, preview, addLabel,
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
      <div class="segs" aria-label="Where the cabinets stand on this wall"><button class="seg ${atLo ? "on" : ""}" data-slide="lo">${loName}</button><button class="seg ${atMid ? "on" : ""}" data-slide="mid">Center</button><button class="seg ${atHi ? "on" : ""}" data-slide="hi">${hiName}</button></div>
      <label class="fw gap">Gap before the first cabinet ${num(`min="0" max="${g.room}" step="0.25" data-lead aria-label="Gap before the first cabinet, inches"`, g.lead)}</label>
      <p class="tiny">The cabinets move together and keep the gaps between them. To move one, drag it in the 3D view or on the floor plan${TOUCH ? "" : `; ${MAC ? "⌘" : "Ctrl"} or Shift-click to pick several`}.</p>
    </div>` : "";
  const over = g.free < 0, taken = +(g.free - open.free).toFixed(2), room = +(g.space - taken).toFixed(2); // of the wall, by a window, a door or something else in the way
  return `
      ${tabs}
      <div class="meter"><div style="width:${Math.min(100, (g.used / Math.max(room, 1)) * 100)}%" class="${over ? "bad" : ""}"></div></div>
      <p class="meter-words"><span>${g.used}" of ${room}" used on ${wallRef(ui.wall)}</span><b class="${over ? "bad" : ""}">${over ? `${-g.free}" over` : `${open.free}" free`}</b></p>
      ${taken > 0 ? `<p class="tiny taken">${open.by ? `The ${open.by} take${/^cabinets|s$/.test(open.by) ? "" : "s"}` : "What is in the way takes"} ${taken}" of this wall.</p>` : ""}
      <div class="h-row"><h3>Add a cabinet</h3><div class="segs" aria-label="Cabinet depth">${depthBtns}</div></div>
      ${styleCards}
      ${corner ? cornerPick : `<h3>Width</h3>${filler ? fillerPick : `<div class="chips widths">${widthChips}</div>`}`}
      <div class="add-row">
        <div class="add-info">${priced() || preview.price == null ? `<b>${preview.price == null ? "Your own" : money(preview.price)}</b><span>${custom ? "You choose the interior next" : preview.code}</span>` : `<b>${preview.code}</b>${seePrice()}`}</div>
        <button class="btn primary" id="addBtn" ${corner && (!cornerSides.length || sameCorner) ? "disabled" : ""}>${addLabel}</button>
      </div>
      <div class="more-add">
      ${corner && cornerNow ? `<button class="btn ghost full" id="cornerOff">Remove ${isCustom(d) ? "the unit in this corner" : `${cornerRef(d, cn.side)} unit`} (${cornerInfo(cornerNow).code})</button>` : ""}
      ${fill.length ? `<button class="btn ghost full" id="fillBtn">Fill the rest with ${esc(styleById[ui.style].name.toLowerCase())}: ${fill.map((w) => w + '"').join(" + ")}${fillFill.length ? ` + ${fillFill.map((w) => w + '"').join(" + ")} filler` : ""}</button>` : ""}
      ${fillerBtn}
      </div>
      <h3>On ${wallRef(ui.wall)}${n ? ` <small>${n}</small>` : ""}</h3>
      ${list ? `<ul class="mods">${list}</ul>` : `<p class="empty">Nothing here yet. Pick a cabinet above and add it.</p>`}
      ${wallActs}
      ${slideHtml}`;
}

// Stacker cabinets (Pro): one height for the whole closet here; one cabinet at a time in its own menu.
function stackHtml(d) {
  const mods = walls().flatMap((k) => d.walls[k].modules).filter((m) => !styleById[m.style].filler);
  const ups = mods.map(stackInfo).filter(Boolean);
  const head = `<div class="extra">${picture("x-stack", 480, 360)}<h3>Stacker cabinets${ups.length ? ` <small>${ups.length}${cost(ups.reduce((a, s) => a + s.price, 0))}</small>` : ""}</h3>`;
  if (!pro()) return `${head}<p>${!ups.length ? "Closed cabinets on top of the closet, up to the ceiling, for what you seldom need." : `${ups.length} on top of your cabinets. ${proOpen ? "Change them in Pro mode." : "To change one, open its options (the three dots in the cabinet list)."}`}</p></div>`;
  const all = (h) => mods.length > 0 && mods.every((m) => (m.stack || 0) === h);
  const fits = STACK_HEIGHTS.filter((h) => stackFits(d, h)), need = HEIGHT + (CROWNS[d.crown]?.h || 0) + STACK_HEIGHTS[0];
  return `${head}<p>${fits.length ? "A row of cabinets with doors on top of your closet, up to the ceiling." : `Cabinets with doors on top of your closet. They need a ceiling of at least ${need}"${d.crown ? " with this crown" : ""}; yours is ${d.ceiling}".`}</p>
    <div class="segs" aria-label="Stacker cabinets on top">${[0, ...STACK_HEIGHTS].map((h) => `<button class="seg ${all(h) ? "on" : ""}" data-stackall="${h}" ${mods.length && (!h || fits.includes(h)) ? "" : "disabled"}>${h ? `${h}" high` : "None"}</button>`).join("")}</div>
    ${fits.length ? `<p class="tiny">This sets all of them; to change one, open its options (the three dots in the cabinet list).${fits.length < STACK_HEIGHTS.length ? ` The ${STACK_HEIGHTS[1]}" ones need a ceiling of ${need - STACK_HEIGHTS[0] + STACK_HEIGHTS[1]}".` : ""}</p>` : ""}</div>`;
}

// An island (Pro) of kitchen cabinets in the middle of the room.
function islandHtml(d) {
  const on = islandOn(d);
  const what = `Island cabinets are Artisan’s kitchen base cabinets, not closet cabinets: ${ISLAND_H}" high, with drawers or doors.`;
  const head = `<div class="extra" id="islandBox">${picture("x-island", 480, 360)}<h3>Island</h3>`;
  if (!pro() && !on) return `${head}<p>Drawers or doors in the middle of the room, made of Artisan’s kitchen base cabinets.</p></div>`;
  if (d.type === "reach") return `${head}<p>An island goes in the middle of a room. Under Room, pick a walk-in or a room of your own shape to add one.</p></div>`;
  if (!on) return `${head}<p>${what}</p><button class="btn ghost full" data-iact="add">Add an island</button></div>`;
  const il = d.island, b = islandBox(d), g = islandGaps(d), price = islandItems(d).reduce((a, it) => a + Math.round(it.price * 100), 0) / 100;
  const size = `${+(b.x[1] - b.x[0]).toFixed(2)}" × ${+(b.z[1] - b.z[0]).toFixed(2)}"`;
  if (!pro()) return `${head}<p>${size}${cost(price, ", ")}.${proOpen ? " Change it in Pro mode." : ""}</p><button class="btn ghost full" data-iact="remove">Remove the island</button></div>`;
  const styles = (v) => ISLAND_STYLES.map((s) => `<option value="${s.id}" ${s.id === v ? "selected" : ""}>${s.name}</option>`).join("");
  const rows = il.units.map((u, i) => `<div class="orow" data-iu="${i}">
      <div class="orow-h"><b>Cabinet ${i + 1}</b><span class="grow"></span><button class="icon-btn del" data-iact="less" title="Remove" aria-label="Remove cabinet ${i + 1}" ${il.units.length > 1 ? "" : "disabled"}>${ico("close")}</button></div>
      <div class="orow-f isl-f">
        <label>Width<select data-i="w">${ISLAND_WIDTHS.map((w) => `<option value="${w}" ${w === u.w ? "selected" : ""}>${w}"</option>`).join("")}</select></label>
        <label>${il.two ? "Side 1" : "Front"}<select data-i="front">${styles(u.front)}</select></label>
        ${il.two ? `<label>Side 2<select data-i="back">${styles(u.back)}</select></label>` : ""}
      </div></div>`).join("");
  const walk = [["left", g.left], ["right", g.right], ["back", g.back], ["front", g.front]].filter(([, v]) => v != null);
  return `${head}
      <p><b>${size}${cost(price)}</b> ${what}</p>
      <div class="segs" aria-label="Cabinets on">${[["one", "One side"], ["two", "Both sides"]].map(([v, t]) => `<button class="seg ${!!il.two === (v === "two") ? "on" : ""}" data-iact="${v}">${t}</button>`).join("")}</div>
      ${rows}
      <button class="btn ghost full" data-iact="more" ${il.units.length < ISLAND_MAX ? "" : "disabled"}>+ Cabinet, to make it longer</button>
      <h4>Where it stands</h4>
      <div class="orow-f">
        <label>From left${num(`step="0.25" min="0" data-ipos="x"`, il.x)}</label>
        <label>From back${num(`step="0.25" min="0" data-ipos="z"`, il.z)}</label>
      </div>
      <div class="wall-acts"><button class="btn ghost sm" data-iact="turn">Turn it</button><button class="btn ghost sm" data-iact="best">Put it in the roomiest spot</button><button class="btn ghost sm" data-iact="remove">Remove the island</button></div>
      <p class="tiny">Room to walk: ${walk.map(([k, v]) => `${v}" ${k === "back" || k === "front" ? `at the ${k}` : `on the ${k}`}`).join(", ")}. It needs at least ${WALKWAY}" all around. You can also drag it on the floor plan or in the 3D view.</p>
      <p class="tiny"><b>No countertop in the price.</b> The pictures show a plain one so you can see the finished height.</p>
    </div>`;
}
function islandClick(b) {
  const d = D(), act = b.dataset.iact, il = d.island;
  const i = +(b.closest("[data-iu]")?.dataset.iu ?? -1);
  if (act === "add") {
    const first = firstIsland(d);
    if (!first) return refuse(`There is no room for an island here: it needs ${WALKWAY}" to walk on every side of it.`);
    d.island = first;
    ui.say = "Island added.";
  }
  if (act === "remove") { delete d.island; ui.say = "Island removed."; return commit(); }
  if (act === "one" || act === "two") reshapeIsland(d, { two: act === "two" });
  if (act === "turn") {
    // an island with fronts on both sides looks the same turned half way round, so it has two ways to stand, not four
    reshapeIsland(d, { rot: (il.rot + 1) % (il.two ? 2 : 4) });
  }
  if (act === "less") reshapeIsland(d, { units: il.units.filter((_, j) => j !== i) });
  if (act === "best") {
    const at = placeIsland(d, il, [il.rot, (il.rot + 1) % 4]);
    if (!at) return refuse("There is no roomier spot for it. Make it smaller, or make room around it.");
    d.island = at;
  }
  if (act === "more") {
    const last = il.units[il.units.length - 1];
    // as wide as the last one, or else the widest that still leaves room to walk
    const w = ISLAND_WIDTHS.filter((v) => v <= last.w).reverse().find((v) => {
      const t = JSON.parse(JSON.stringify(d));
      reshapeIsland(t, { units: [...il.units, { ...last, w: v }] });
      return !islandProblems(t).length;
    });
    if (!w) return refuse(`There is no room for a longer island: it needs ${WALKWAY}" to walk on every side.`);
    reshapeIsland(d, { units: [...il.units, { ...last, w }] });
  }
  ui.selected = null; ui.selCorner = null; ui.selIsland = true;
  return commit();
}

// ---- panel: colors, crown and the look of the room --------------------------------------
function finishPane() {
  const d = D();
  return `
      ${colorHtml(d)}
      ${crownHtml(d)}
      <h3>Walls <small>in the pictures only</small></h3>
      <div class="swatches" aria-label="Wall color">${Object.entries(ROOM_WALLS).map(([k, v]) =>
        `<button class="swatch ${d.room.wall === k ? "on" : ""}" data-wallcolor="${k}" title="${v.name} walls"><i style="background-color:${v.color}"></i><span>${v.name}</span></button>`).join("")}</div>
      <h3>Floor <small>in the pictures only</small></h3>
      <div class="swatches" aria-label="Floor">${Object.entries(ROOM_FLOORS).map(([k, v]) =>
        `<button class="swatch ${d.room.floor === k ? "on" : ""}" data-floor="${k}" title="${v.name} floor"><i style="background-color:${v.color};background-image:url(${picFile(`floor-${k}`)})"></i><span>${v.name}</span></button>`).join("")}</div>
      <label class="check"><input type="checkbox" data-decor ${d.room.decor ? "checked" : ""}> Show clothes, baskets and a rug</label>`;
}

// Crown moulding: none or one of the profiles, each as it looks on a closet.
function crownHtml(d) {
  const item = crownItem(d);
  const btn = (id, label, note) => `<button class="crown-opt ${(d.crown || "") === id ? "on" : ""}" data-crown="${id}" title="${esc(note)}">${picture(`crown-${id || "none"}`, 256, 176)}<span>${label}</span></button>`;
  return `<h3>Crown moulding <small>${item ? `${priced() ? `${money(item.price)} · ` : ""}${Math.ceil(item.inches / 12)} ft` : "optional"}</small></h3>
    <div class="crowns" aria-label="Crown moulding">${btn("", "None", "No crown moulding")}${Object.entries(CROWNS).map(([k, cr]) => btn(k, cr.name, `${cr.name}: ${cr.note}, ${cr.h}" tall`)).join("")}</div>
    <p class="tiny">${d.crown ? `${CROWNS[d.crown].name} crown runs along the tops of all the cabinets in the cabinet finish and turns back along open ends. It adds ${CROWNS[d.crown].h}", so the closet is ${cabinetTop(d)}" tall and needs a ceiling at least that high.` : `Finishes the tops of the cabinets in the cabinet finish. Adds ${Object.values(CROWNS).map((c) => `${c.h}"`).join(" or ")} to the height: pick by how much room there is below the ceiling.`}</p>`;
}

// Cabinet color: Slab Oak is in stock and priced. Any other that is offered (design.js) is made to order.
const colorOf = (k, v) => `background-color:${v.color}${v.grain ? `;background-image:url(${picFile(`sw-${k}`)})` : ""}`;
function colorHtml(d) {
  const f = finishOf(d), now = OFFERED.find((k) => FINISHES[k] === f);
  const more = `<div class="ask"><b>Other colors</b>
      <p>Only for wardrobes, and for closets with doors on every cabinet. Contact us about those:</p>
      <p><a href="tel:+1${PHONE_NUMBER.replace(/\D/g, "")}">${PHONE_NUMBER}</a> (call or text)<br><a href="mailto:${SALES_EMAIL}">${SALES_EMAIL}</a></p></div>
    <p class="tiny"><a href="${CATALOG}" download>Download our closet catalog</a> (PDF, 13.3 MB)</p>`;
  if (OFFERED.length === 1) return `<h3>Cabinet color <small>in stock</small></h3>
    <div class="now-color"><i style="${colorOf(now, f)}"></i><div><b>${esc(f.name)}</b><span>Artisan’s in-stock color, inside and out. The prices are for it.</span></div></div>
    ${more}`;
  return `<h3>Cabinet color <small>${f.stock ? "in stock" : "made to order"}</small></h3>
    <div class="swatches finishes" aria-label="Cabinet color">${OFFERED.map((k) => [k, FINISHES[k]]).map(([k, v]) =>
      `<button class="swatch ${f === v ? "on" : ""}" data-finish="${k}" title="${esc(v.name)}${v.code ? ` · ${v.code}` : ""}${v.stock ? " · in stock" : " · made to order"}"><i style="${colorOf(k, v)}"></i><span>${esc(v.name.replace("Light Natural ", "").replace("Natural ", ""))}</span></button>`).join("")}</div>
    <p class="tiny">${f.stock ? "Slab Oak is Artisan’s in-stock color, and the prices shown are for it." : `${esc(f.name)} is made to order: the price shown is for Slab Oak, and Artisan confirms the price for this color with your quote.`} Colors on screen are close, not exact: ask Artisan for a sample.</p>
    ${more}`;
}

// ---- panel: extras (Pro): stackers and an island -------------------------------------------
function extrasPane() {
  const d = D();
  return `
      ${stackHtml(d)}
      ${islandHtml(d)}
      ${pro() ? "" : proOpen ? `<div class="pro-note"><b>Extras are picked in Pro mode</b><p>Pro also has filler strips, exact positions, sloped ceilings, columns and measuring.</p><button type="button" class="btn dark sm" data-do="pro">Switch to Pro</button></div>`
        : `<div class="pro-note"><b>Pro mode <em class="soon">Coming soon</em></b><p>Stacker cabinets and an island are part of it, with filler strips, exact positions, sloped ceilings, columns and measuring.</p></div>`}`;
}

// The panel: one part of it on show at a time, under the tabs. All of them are drawn, so that what
// points at one of them (the tour, a message, the keyboard) finds it.
const PANES = { room: ["Your room", roomPane], cabinets: ["Cabinets", cabinetPane], finish: ["Colors and finish", finishPane], extras: ["Extras", extrasPane] };
const tabNow = () => (ui.tab === "closet" && !PHONE.matches ? "cabinets" : ui.tab); // the price has its own card beside the picture on a wider screen
const tabTop = {}; // how far down each part was scrolled
// On a phone the kinds of cabinet are one row to swipe through. It stays where it was left.
let swiped = 0;
function keepSwipe() { const row = PHONE.matches && $("#panel .cards"); if (row && row.offsetParent) swiped = row.scrollLeft; }
function drawPanel() {
  const now = tabNow();
  keepSwipe();
  $("#panel").innerHTML = Object.entries(PANES).map(([k, [title, draw]]) => `<section class="pane" data-pane="${k}" ${k === now ? "" : "hidden"}><h2>${title}</h2>${draw()}</section>`).join("");
}
// What is on show, without drawing anything again.
function showParts() {
  const now = tabNow();
  document.querySelectorAll("#panel .pane").forEach((p) => { p.hidden = p.dataset.pane !== now; });
  document.querySelectorAll("#sideTabs [data-tab]").forEach((b) => { const on = b.dataset.tab === now; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  $("#panel").hidden = now === "closet";
  $("#summary").hidden = PHONE.matches && now !== "closet";
  $("#summary").classList.toggle("open", ui.closet);
  $("#side").inert = ui.closet && OVER.matches; // covered: the keyboard passes it by
  const seen = PHONE.matches ? now === "closet" : ui.closet;
  $("#priceBtn").setAttribute("aria-expanded", seen);
  if (swiped && PHONE.matches && now === "cabinets") $("#panel .cards").scrollLeft = swiped;
  fitStage();
}
function openTab(tab, { top = false } = {}) {
  if (tab !== "closet" && ui.closet && OVER.matches) openCloset(false); // it lies over the options
  const was = tabNow(), panel = $("#panel");
  keepSwipe();
  if (tab === "closet" && !PHONE.matches) return openCloset(true);
  if (was !== tab) { closeFly(); hideTip(); tabTop[was] = panel.scrollTop; }
  ui.tab = tab;
  showParts();
  if (was === tab && !top) return;
  if (!PHONE.matches) { panel.scrollTop = top ? 0 : tabTop[tab] || 0; return; }
  // A phone's page scrolls as a whole: a part starts at its top, right under the tabs. (Where the picture is pinned it can't
  // be asked for its place. On its side it isn't, and the options are a screen further down: the page goes to them.)
  const start = $(".app").offsetTop + $("#stage").offsetHeight - (parseFloat(getComputedStyle($("#sideTabs")).top) || 0);
  if (scrollY > start || getComputedStyle($("#stage")).position !== "sticky") scrollTo(0, start);
}
function openCloset(on) {
  if (PHONE.matches) return openTab(on ? "closet" : "cabinets");
  ui.closet = on;
  try { localStorage.setItem(CLOSET_KEY, on ? "1" : ""); } catch { /* private mode: for this visit */ }
  showParts();
}
$("#sideTabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  const was = tabNow();
  openTab(b.dataset.tab, { top: was === b.dataset.tab });
  if (b.dataset.tab === "closet" && was !== "closet") askForPrice();
});
$("#priceBtn").addEventListener("click", () => {
  const on = PHONE.matches ? tabNow() !== "closet" : !ui.closet;
  openCloset(on);
  if (ui.closet && !PHONE.matches) $("#summary").focus({ preventScroll: true });
  if (on) askForPrice();
});

// The depth of the next cabinet. Not every style is made in both: one that isn't makes way for the first that is, which is
// said, and is picked again when its depth is.
let outOfDepth = null; // that style, and the one picked in its place
function pickDepth(z) {
  const made = (id) => styleById[id]?.depths?.includes(z), own = ["custom", "corner", "filler"].includes(ui.style);
  ui.depth = z;
  if (outOfDepth && ui.style === outOfDepth.now && made(outOfDepth.was)) { ui.style = outOfDepth.was; outOfDepth = null; }
  else if (!own && !made(ui.style)) {
    const was = styleById[ui.style], now = STYLES.find((s) => s.depths.includes(z));
    outOfDepth = { was: was.id, now: now.id };
    ui.style = now.id;
    toast(`${SHORT[was.id] || was.name} is only made ${DEPTHS[was.depths[0]].label}. ${SHORT[now.id] || now.name} is picked instead.`);
  } else return render();
  render();
  $("#panel .card.on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// ---- what a guest has to sign in for --------------------------------------------------------
// The sign-in window says what it is for; once they are in, `then` goes on with it. True when it is in the way.
const NEEDS = {
  price: ["Sign in to see your price", "Your closet stays exactly as it is. The total and the price of every cabinet show as soon as you’re in."],
  pdf: ["Sign in to download your PDF", "It shows your closet from four angles, with the floor plan, a drawing of every wall, the price of every cabinet and the parts list."],
};
function needAccount(what, then) {
  if (owner) return false;
  const [title, text] = NEEDS[what];
  askSignIn({ title, text, stay: true, then });
  return true;
}
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-see]")) needAccount("price"); });
// The price in the top bar opens the closet's card, which a guest needs as well: it has the list and the link to share.
// So the window comes up with it once a visit; after that the card has a button for it.
let askedForPrice = false;
function askForPrice() {
  if (owner || askedForPrice) return;
  askedForPrice = true;
  needAccount("price");
}
for (const q of [PHONE, OVER]) q.addEventListener("change", () => showParts());

// How much of the picture the cards and bars cover: the closet stays in the middle of what is left.
let bars = { t: 58, b: 84 };
function fitStage() {
  if (frame.on) return placeFrame(); // a picture is being framed: the panels are away
  const st = $("#stage"), W = st.clientWidth, H = st.clientHeight;
  if (!W || !H) return;
  const gap = PHONE.matches ? 0 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gap")) || 0;
  const l = PHONE.matches ? 0 : $("#side").offsetWidth + gap, r = !PHONE.matches && ui.closet && !OVER.matches ? $("#summary").offsetWidth + gap : 0;
  st.style.setProperty("--l", `${l}px`);
  st.style.setProperty("--r", `${r}px`);
  // the bars at the top and at the foot are measured: how many rows they take goes by the window
  if (ui.view === "3d" && !ui.look) bars = { t: Math.max(...[".stage-tabs", "#cams"].map((q) => $(q).offsetTop + $(q).offsetHeight)) - 4, b: H - $(".dock").offsetTop - 6 };
  scene.setInsets({ l, r, ...bars });
}

// ---- summary ---------------------------------------------------------------------------
let spokenState = null; // price and problems as last read out
// Something stands where something else is: not only a ceiling that is too low, or an interior that can't be built, which are red as well.
const overlaps = (d) => [...clashWords(d).values()].includes("Overlaps");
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
  const news = [priced() && `Estimated price ${money(total)}.`, warn.length && `${warn.length === 1 ? "1 problem" : `${warn.length} problems`} to fix: ${warn[0]}`].filter(Boolean).join(" ");
  if (spokenState !== null && state !== spokenState && news) announce(news);
  spokenState = state;
  if (priced()) $("#total").textContent = money(total); else $("#total").innerHTML = `${ico("lock")}See price`;
  $("#priceBtn").title = priced() ? "The price, the cabinets and the parts of your closet" : "Sign in to see the price";
  const doc = docItem();
  const n = items.filter(isModuleLine).length;
  // which closet this is, along the top (and again in its card)
  $("#docbar").innerHTML = doc
    ? `<button type="button" class="doc-name" data-doc="rename" title="Rename “${esc(doc.name)}”"><b>${esc(doc.name)}</b><small>${memLib ? "Kept until you close this tab" : `${ico("cloud")}${owner ? "Saved" : "Saved in this browser"}`}</small></button>`
    : `<span class="doc-name"><b>${viaLink ? "Opened from a link" : items.length ? "Unsaved closet" : "New closet"}</b><small>${unkept ? "This browser isn’t keeping it" : "Not in My designs yet"}</small></span><button type="button" class="btn ghost sm" data-doc="save" ${items.length ? "" : "disabled"} title="Keep this closet in My designs">Save</button>`;
  $("#fixBtn").hidden = !warn.length || !!ui.dragShow; // while a cabinet is on its way, the picture itself says where it can't go
  $("#fixBtn").innerHTML = `${ico("warn")}${warn.length === 1 ? "1 problem" : `${warn.length} problems`} to fix`;
  const snap = (name) => `<img class="thumb" src="img/pick/${name}.webp" alt="" loading="lazy">`;
  const thumb = (it) => (it.module ? picOf(it.module, it.module.custom ? moduleInfo(it.module).look : null) : it.crown ? snap(`crown-${d.crown}`) : it.stack ? snap("x-stack") : it.island ? snap("x-island") : cornerPic({ interior: it.interior }));
  $("#summary").innerHTML = `
    <div class="sum-head"><h2>Your closet</h2><button type="button" class="icon-btn" id="sumClose" title="Close" aria-label="Close your closet’s price and list">${ico("close")}</button></div>
    ${priced() ? "" : `<div class="total-card locked"><span>Estimated MSRP</span>
      <p>Sign in to see the price of your closet and of every cabinet in it.</p>
      <button type="button" class="btn dark full" data-see>${ico("lock")}Sign in to see the price</button></div>`}
    ${!priced() ? "" : `<div class="total-card"><span>Estimated MSRP</span><b>${exactHtml(total)}</b>
      ${PRICES_ARE_SAMPLE ? `<small class="sample">Sample prices for the demo. Final pricing confirmed by Artisan.</small>` : ""}
      ${madeToOrder(d) ? `<small class="sample">Priced in Slab Oak. ${esc(finishOf(d).name)} is made to order: Artisan confirms its price.</small>` : ""}</div>`}
    <div class="doc">${doc
      ? `<span><small>${memLib ? "Kept until you close this tab" : "Saved in My designs"}</small><b>${esc(doc.name)}</b></span><button class="btn ghost sm" id="renameBtn" aria-label="Rename this design">Rename</button>
        <p class="doc-note">${memLib ? "This browser isn’t saving designs, so nothing here outlasts this tab." : "Changes save as you go."} <button type="button" class="link" id="copyBtn">Save a copy</button> to keep this one as it is.</p>`
      : `<span><small>${viaLink ? "Opened from a link" : "Not saved yet"}</small><b>${items.length ? "Unsaved closet" : "New closet"}</b></span><button class="btn dark sm" id="saveBtn" ${items.length ? "" : "disabled"} title="Keep this closet in My designs">Save</button>
        ${unkept ? `<p class="doc-note">This browser isn’t keeping your closet: it lasts until you close or reload this tab.</p>` : ""}`}</div>
    ${!ownHere && ownBack() ? `<button class="btn ghost full" id="ownBtn" title="The design you had before you opened the link">Back to my own design</button>` : ""}
    ${warn.length ? `<div class="warn-box" id="warnBox" tabindex="-1"><b>${warn.length === 1 ? "1 problem" : `${warn.length} problems`} to fix before ordering</b>${warn.map((w) => `<p class="warn">${esc(w)}</p>`).join("")}${overlaps(d) ? "<small>Cabinets in red overlap something. Undo, move or remove them.</small>" : ""}</div>` : ""}
    <button class="btn primary full" id="sendBtn2" ${items.length ? "" : "disabled"}>Send design to Artisan</button>
    <h3>What’s in it <small>${n} cabinet${n === 1 ? "" : "s"}</small></h3>
    <ul class="lines">${items.map((it) => `<li>${thumb(it)}<span><b>${esc(it.name)}</b><i>${esc(it.wall)} · ${it.code}</i></span>${priced() ? `<em>${exact(it.price)}</em>` : ""}</li>`).join("") || `<li class="empty">Nothing added yet.</li>`}</ul>
    ${holds.length ? `<h3>Storage</h3><dl class="storage">${holds.map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? ` <small>${note}</small>` : ""}</dd></div>`).join("")}</dl>` : ""}
    <details data-keep="parts" ${ui.open.parts ? "open" : ""}><summary>Parts list (${parts.reduce((a, p) => a + p.qty, 0)} parts)</summary>
      <table class="parts"><thead><tr><th>Part</th><th>Qty</th>${priced() ? "<th>Total</th>" : ""}</tr></thead>
      <tbody>${parts.map((p) => `<tr><td>${esc(p.part)}</td><td>${p.qty}</td>${priced() ? `<td>${exact(p.total)}</td>` : ""}</tr>`).join("")}</tbody></table>
    </details>
    <details class="words" data-keep="words" ${ui.open.words ? "open" : ""}><summary>Read this design as text</summary>
      <ul>${words.lines.map((l) => `<li>${esc(l)}</li>`).join("")}${priced() ? `<li>Estimated MSRP ${exact(total)}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}.</li>` : ""}</ul>
    </details>
    <div class="side-actions">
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
  if (ui.selected || ui.selCorner || !islandOn(D())) ui.selIsland = false;
  if (!mdrag) seen = JSON.stringify({ selected: ui.selected, wall: ui.wall }); // a drag's preview is not a pick
  document.body.style.setProperty("--cabs", `url(${picFile(`cabs-${OFFERED.includes(D().finish) ? D().finish : "oak"}`)}?n=${PICS.length})`); // the small pictures wear the closet's color (n: a strip with other pictures on it is not taken from the browser's memory)
  $("#stage").dataset.view = ui.view;
  $("#stage").classList.toggle("inside", ui.look && ui.view === "3d");
  keepFocus(() => {
    drawPanel();
    renderSummary();
    drawFly();
    drawPicked();
    drawCams();
  });
  polish($("#panel"));
  showParts();
  if (ui.view === "3d") { scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch, drag: ui.dragShow }); scene.setGhost(D(), ui.dragShow); }
  else drawDrawings();
  renderTools();
  $("#libBtn").innerHTML = `My designs${lib.items.length ? ` <b>${lib.items.length}</b>` : ""}`;
  $("#libBtn").setAttribute("aria-label", `My designs, ${lib.items.length} saved`);
  $("#undoBtn").disabled = hist.at <= 0;
  $("#redoBtn").disabled = hist.at >= hist.list.length - 1;
  const label = (sel, words) => { $(`${sel} span`).textContent = words; };
  label("#doorsBtn", ui.doorsOpen ? "Close doors" : "Open doors");
  document.querySelectorAll(".only3d").forEach((b) => b.classList.toggle("off3d", ui.view !== "3d"));
  label("#lookBtn", ui.look ? "Step outside" : "Step inside");
  $("#lookBtn .ico").outerHTML = ico(ui.look ? "outside" : "inside");
  $("#lookBtn").classList.toggle("active", ui.look);
  $("#lookBtn").setAttribute("aria-pressed", ui.look);
  $("#sketchBtn").classList.toggle("active", ui.sketch);
  $("#sketchBtn").setAttribute("aria-pressed", ui.sketch);
  $("#doorsBtn").setAttribute("aria-pressed", ui.doorsOpen);
  $("#motionBtn").hidden = !(ui.look && TOUCH);
  label("#motionBtn", scene.motion ? "Stop phone motion" : "Use phone motion");
  label("#shotBtn", ui.shots.length ? `Add to PDF (${ui.shots.length})` : "Add to PDF");
  $("#hint").textContent = ui.measure ? (TOUCH ? "Tap two points to measure" : "Click two points to measure · hold Shift for a straight line · Esc to stop")
    : ui.view === "plan" ? (TOUCH ? "Drag a cabinet to move it · tap it to pick it" : "Drag a cabinet to move it · right-click it to change it · scroll to zoom")
    : ui.view !== "3d" ? (TOUCH ? "Tap a cabinet to pick it · use + and − to zoom" : "Click a cabinet to pick it · right-click to change it · pinch or Ctrl+scroll to zoom")
    : ui.look ? (scene.motion ? "Move your phone to look around · buttons step you back" : TOUCH ? "Drag to look around · use the buttons to step back or in" : "Drag to look around · scroll or use the buttons to step back or in")
    : TOUCH ? "Drag to turn · hold a cabinet to move it or change it"
    : "Drag a cabinet to move it · right-click it to change it · drag the room to turn it";
  document.querySelectorAll("[data-view]").forEach((b) => { b.classList.toggle("on", b.dataset.view === ui.view); b.setAttribute("aria-pressed", b.dataset.view === ui.view); });
}

// ---- view tools: camera views, measuring, zoom ------------------------------------------
function renderTools() {
  keepFocus(drawTools);
  polish($("#tools"));
  polish($("#cams"));
}
// Where the camera stands (Pro): a row of buttons, or a list to choose from where the picture is narrow (app.css shows one of them).
function drawCams() {
  const c = $("#cams"), names = Object.entries(VIEWS).filter(([k, v]) => !v.pdf && !(D().type === "reach" && (k === "left" || k === "right"))) // a reach-in has no cabinets on its sides
    .map(([k, v]) => [k, k === "overview" ? "Overview" : v.name, v.title || "The opening view, from above"]);
  c.hidden = !(ui.view === "3d" && pro() && !ui.look);
  c.innerHTML = c.hidden ? "" : names.map(([k, name, title]) => `<button type="button" class="${scene.viewName === k ? "on" : ""}" data-cam="${k}" title="${esc(title)}">${name}</button>`).join("")
    + `<select data-campick aria-label="Where to look from">${names.map(([k, name]) => `<option value="${k}" ${scene.viewName === k ? "selected" : ""}>${name}</option>`).join("")}</select>`;
}
function drawTools() {
  const t = $("#tools");
  drawCams();
  const btn = (attrs, icon, label, on, title) => `<button type="button" class="tb${on ? " on" : ""}" ${attrs} title="${esc(title)}">${ico(icon)}<span>${label}</span></button>`;
  if (ui.view === "3d") {
    if (ui.look) {
      // standing in the closet: walk in or back out (also the scroll wheel)
      t.innerHTML = btn('data-step="-18"', "back", "Step back", false, "Walk backwards, out through the wall if you like, to see more of the closet") + btn('data-step="18"', "ahead", "Step in", false, "Walk towards what you are looking at") + btn('data-step="0"', "start", "Start spot", false, "Go back to where you started");
      t.querySelector('[data-step="0"]').disabled = !scene.stepped;
      return;
    }
    const n = scene.measures.length;
    // a custom room always leaves out the walls in the way (scene.js _cutaway), so it has no switch for it
    const cut = isCustom(D()) ? "" : btn('data-tool="cut"', "walls", "Cut walls", ui.cut, "Leave out the walls between you and the closet");
    const dims = btn('data-tool="dims"', "sizes", "Sizes", ui.dims, "Show the sizes in the picture");
    const fit = btn('data-tool="fit"', "fit", "Fit", false, "Show the whole closet again"), astray = scene.strayed;
    t.innerHTML = !pro() ? cut + dims + fit : cut + btn('data-tool="flat"', "flat", "Flat", scene.flat, "No perspective, like a technical drawing") + dims
      + btn('data-tool="measure"', "measure", "Measure", ui.measure, "Click two points to measure the distance") + (n ? btn('data-tool="clear"', "clear", `Clear ${n}`, false, "Remove your measurements") : "") + fit;
    t.querySelector('[data-tool="fit"]').disabled = !astray; // nothing to bring back while all of the closet shows
    return;
  }
  const n = Object.entries(ui.m2).filter(([k]) => k.startsWith(ui.view)).reduce((a, [, l]) => a + l.length, 0);
  t.innerHTML = btn('data-zoom="in"', "plus", "Zoom in", false, "Zoom in") + btn('data-zoom="out"', "minus", "Zoom out", false, "Zoom out") + btn('data-zoom="fit"', "fit", "Fit", false, "Show the whole drawing")
    + (ui.view === "plan" ? btn('data-tool="grid"', "grid", "Grid", ui.grid, "Show a 1 ft grid") + (isWalk(D()) ? btn('data-tool="clearance"', "walk", "Walkways", ui.clear, "Show the walking room between cabinets") : "") : "")
    + (pro() ? btn('data-tool="measure"', "measure", "Measure", ui.measure, "Click two points to measure the distance") : "") + (n ? btn('data-tool="clear"', "clear", `Clear ${n}`, false, "Remove your measurements") : "");
}

// The picked cabinet, on a card over the picture: what it is, and what is done with it most.
function drawPicked() {
  const el = $("#picked"), sel = shownSel(), d = D();
  const act = (k, icon, words, cls = "", title = words) => `<button type="button" class="${cls}" data-pact="${k}" title="${esc(title)}">${ico(icon)}<span>${words}</span></button>`;
  // `short`: what it is called where the card is narrow (app.css); the code is left out there too
  const show = (pict, name, facts, acts, short) => {
    el.innerHTML = `${pict}<div class="picked-words">${short && short !== name ? `<b class="long">${esc(name)}</b><b class="short">${esc(short)}</b>` : `<b>${esc(name)}</b>`}<span>${facts}</span></div>${acts ? `<div class="picked-acts">${acts}</div>` : ""}`;
    el.setAttribute("aria-label", `${name}, picked`);
  };
  el.hidden = !sel || !!ui.dragShow || ui.measure;
  if (el.hidden) { el.innerHTML = ""; return; }
  if (sel.island) {
    const b = islandBox(d);
    return show("", "Island", `${+(b.x[1] - b.x[0]).toFixed(2)}" × ${+(b.z[1] - b.z[0]).toFixed(2)}"${cost(islandItems(d).reduce((a, it) => a + Math.round(it.price * 100), 0) / 100)}`, act("island", "interior", "Options", "main") + act("noisland", "close", "Remove", "del"));
  }
  if (sel.corner) {
    const c = cornerInfo(d.corners[sel.wall]);
    return show(cornerPic(d.corners[sel.wall]), c.name, priced() ? `<i>${c.code} · </i>${money(c.price)}` : c.code, act("corner", "interior", "Options", "main") + act("nocorner", "close", "Remove", "del"));
  }
  if (sel.indices?.length > 1) return show("", `${sel.indices.length} cabinets picked`, "Drag one to move them together", act("dup", "copy", "Duplicate", "", "Add a copy of each one after them (D)") + act("remove", "close", "Remove", "del", "Remove them (Delete)"));
  const m = d.walls[sel.wall].modules[sel.index], info = moduleInfo(m), up = stackInfo(m), filler = styleById[m.style].filler;
  show(filler ? pic("filler") : picOf(m, info.look), info.custom ? "Your own interior" : filler ? "Filler strip" : info.name, priced() ? `${m.w}" · <i>${info.code} · </i>${money(info.price)}${up ? ` + ${money(up.price)}` : ""}` : `${m.w}" · ${info.code}`,
    (filler ? "" : act("interior", "interior", "Interior", "main", "Choose shelves, rods, drawers and doors") + act("dup", "copy", "Duplicate", "", "Add a copy next to it (D)")) + act("remove", "close", "Remove", "del", "Remove it (Delete)") + act("more", "more", "More", "", "Style, width, depth, and moving it to another wall"), m.custom || filler ? "" : SHORT[m.style]);
}
$("#picked").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-pact]"), sel = shownSel();
  if (!b || !sel) return;
  const act = b.dataset.pact, r = b.getBoundingClientRect(), at = { wall: sel.wall, index: sel.index };
  if (act === "island") return showIsland();
  if (act === "corner") return openMenu({ wall: sel.wall, corner: true }, r.left, r.top - 8);
  if (act === "interior") return openInterior(at);
  if (act === "more") return openMenu(at, r.right - 312, r.top - 8);
  if (act === "noisland") { delete D().island; ui.say = "Island removed."; }
  else if (act === "nocorner") { ui.say = "Corner unit removed."; putCorner(D(), sel.wall, null); }
  else actOnPick(sel, act);
  commit();
  if (!canFocus(b) && document.activeElement === document.body) $("#sideTabs .on")?.focus({ preventScroll: true });
});
// A cabinet was picked in the picture: its line in the list comes into view (when the list is on show).
function revealPick() {
  if (!ui.selected || PHONE.matches || tabNow() !== "cabinets") return;
  $("#panel .mods li.sel")?.scrollIntoView({ block: "nearest", behavior: CALM.matches ? "auto" : "smooth" });
}

function setMeasure(on) {
  ui.measure = on;
  ui.m2pend = null;
  scene.setMeasuring(on && ui.view === "3d");
  if (on) closeMenu();
  render();
}

$("#cams").addEventListener("change", (e) => { if (e.target.matches("[data-campick]")) { scene.setView(e.target.value); renderTools(); } });
for (const bar of ["#tools", "#cams"]) $(bar).addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.cam) { scene.setView(b.dataset.cam); return renderTools(); }
  if (b.dataset.step != null) {
    const n = +b.dataset.step;
    if (!n) { scene.setLook(false, { forPicture: true }); scene.setLook(true); scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); announce("Back at the starting spot."); }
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
  if (t === "fit") return scene.fit();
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
  return wallOrder(d).map((k) => withMeasures(wallSvg(d, k, selected), `elev-${k}`)).join("")
    + islandViews(d).map((key) => withMeasures(islandSvg(d, key, selected), `elev-island-${key}`)).join("");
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
    if (el.closest(".m2, .m2live, .dim, .grid, .hmarks, .grab")) continue; // .grab: the invisible strips for dragging a custom room's walls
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
  // On the plan a press on a cabinet, a wall or a movable corner drags that. Nothing is dragged in a
  // front drawing, so there a press on a cabinet moves the zoomed drawing like a press beside it.
  if (!svg || e.button !== 0 || ui.measure || pinch || e.target.closest('figure[data-key="plan"] :is(.mod, .isl), .cwall, .cnr.movable') || !svg.classList.contains("zoomed")) return;
  pan = { svg, id: e.pointerId, x: e.clientX, y: e.clientY, vb: [...ui.vb[svg.closest("figure").dataset.key]], k: 1 / svg.getScreenCTM().a, on: false };
});
$("#elev").addEventListener("pointermove", (e) => {
  if (pan) {
    if (!pan.on) {
      if (Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 5) return; // still a click: it picks the cabinet under it
      pan.on = true;
      if (pan.svg.isConnected) pan.svg.setPointerCapture(pan.id);
    }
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
const endPan = () => {
  if (pan?.on) noClickUntil = performance.now() + 350; // the click that ends a drag must not pick the cabinet it started on
  pan = null;
};
addEventListener("pointerup", endPan);
addEventListener("pointercancel", endPan);

// Two fingers on the floor plan zoom it, about the point between them. (The front drawings scroll with the page until they are zoomed.)
const fingers = new Map();
let pinch = null; // { a, b: the two fingers, far: how far apart they last were }
$("#elev").addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  if (e.isPrimary) { fingers.clear(); pinch = null; }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size !== 2 || pdrag?.on || wdrag?.on || ui.measure || !$('#elev figure[data-key="plan"] svg')) return;
  pdrag = wdrag = pan = null; // the first finger has not carried anything yet: it is the start of this
  const [a, b] = [...fingers.keys()];
  pinch = { a, b, far: Math.hypot(fingers.get(a).x - fingers.get(b).x, fingers.get(a).y - fingers.get(b).y) };
}, true);
addEventListener("pointermove", (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const svg = pinch && $('#elev figure[data-key="plan"] svg');
  if (!svg) return;
  const p = fingers.get(pinch.a), q = fingers.get(pinch.b), far = Math.hypot(p.x - q.x, p.y - q.y), at = svgPoint(svg, (p.x + q.x) / 2, (p.y + q.y) / 2);
  if (pinch.far > 12 && far > 12) zoomSvg(svg, far / pinch.far, at.x, at.y);
  pinch.far = far;
});
const liftFinger = (e) => { fingers.delete(e.pointerId); if (pinch && (e.pointerId === pinch.a || e.pointerId === pinch.b)) { pinch = null; noClickUntil = performance.now() + 350; } };
addEventListener("pointerup", liftFinger);
addEventListener("pointercancel", liftFinger);

// Floor plan of a custom room: drag a wall to move it in or out. The drawing is held still
// while dragging (the room's corner stays at 0,0, so the view follows that shift).
let wdrag = null, noClickUntil = 0;
// The plan is drawn again on every step, and with it goes the shape that was touched: the finger is held on to by the box the plan is in.
const holdPointer = (id) => { try { $("#elev").setPointerCapture(id); } catch { /* an event made up by a script has no live pointer to keep */ } };
// After Escape (putBack) the button is still down. Letting it go is not a click.
const letUp = () => { if (letGo) { letGo = false; noClickUntil = performance.now() + 350; } };
addEventListener("pointerup", letUp);
addEventListener("pointercancel", letUp);
$("#elev").addEventListener("pointerdown", (e) => {
  const g = e.target.closest('figure[data-key="plan"] .cwall');
  if (!g || e.button !== 0 || ui.measure || pdrag || wdrag || pinch || !isCustom(D())) return; // one thing at a time: a second finger takes hold of nothing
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
  if (!wdrag.on) holdPointer(wdrag.id);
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
  commit({ room: true, still: hadVb });
}
addEventListener("pointerup", endWallDrag);
addEventListener("pointercancel", endWallDrag);

// Floor plan: drag a module along its wall or onto another wall. The plan is redrawn on
// every move, so the pointer is tracked on the window and the svg looked up each time.
let pdrag = null;
$("#elev").addEventListener("pointerdown", (e) => {
  const g = e.target.closest('figure[data-key="plan"] :is(.mod, .cnr, .isl)');
  if (!g || e.button !== 0 || ui.measure || pdrag || wdrag || pinch) return;
  if (g.dataset.island) { pdrag = { from: { island: true }, x: e.clientX, y: e.clientY, id: e.pointerId, on: false }; return; }
  if (g.dataset.corner && !canDragCorner(g.dataset.corner)) return; // nowhere to drag it: a click picks it
  if (!g.dataset.corner && (e.metaKey || e.ctrlKey || e.shiftKey)) return; // adding to a group: a click
  const from = g.dataset.corner ? { wall: g.dataset.corner, corner: true } : { wall: g.dataset.wall, index: +g.dataset.index };
  pdrag = { from, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
});
addEventListener("pointermove", (e) => {
  if (!pdrag || e.pointerId !== pdrag.id) return;
  if (!pdrag.on) {
    if (Math.hypot(e.clientX - pdrag.x, e.clientY - pdrag.y) < 5) return;
    pdrag.on = true;
    holdPointer(pdrag.id);
    $("#elev").classList.add("dragging");
    if (!pdrag.from.corner && !pdrag.from.island && !picked(ui.selected, pdrag.from.wall, pdrag.from.index)) { ui.selected = pdrag.from; ui.wall = pdrag.from.wall; }
    render();
  }
  const svg = $('#elev figure[data-key="plan"] svg');
  if (!svg) return;
  const p = svgPoint(svg, e.clientX, e.clientY);
  pdrag.from = pdrag.from.island ? dragIsland(pdrag.from, p.x, p.y) : pdrag.from.corner ? { wall: dragCorner(pdrag.from.wall, p.x, p.y), corner: true } : dragModule(pdrag.from, p.x, p.y);
});
function endPlanDrag(e) {
  if (!pdrag || e.pointerId !== pdrag.id) return;
  const moved = pdrag.on;
  pdrag = null;
  $("#elev").classList.remove("dragging");
  if (!moved) return;
  noClickUntil = performance.now() + 350;
  endCarry();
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
  if (document.querySelector("dialog[open]") || document.body.classList.contains("gated")) return;
  // In a field the keys belong to the field. Undo and redo are the exception where the field has no undo of its
  // own: a drop-down or a tick box, or a size just typed and taken (the panel was redrawn under it).
  if (e.key === "Escape" && putBack()) return e.preventDefault();
  const field = e.target.closest?.("input, textarea, select, [contenteditable]");
  const undoKey = (e.metaKey || e.ctrlKey) && ["z", "y"].includes((e.key || "").toLowerCase());
  if (field && !(undoKey && undoFromField(field))) return;
  // Esc ends measuring only when it is not doing something else: leaving a field or closing a window
  // (the line above), a cabinet's menu or the options panel. Those take one Esc, measuring the next.
  if (e.key === "Escape" && ui.measure && $("#ctx").hidden && !ui.fly) {
    if (ui.m2pend || scene.pending) { ui.m2pend = null; scene.cancelMeasure(); render(); }
    else setMeasure(false);
    return;
  }
  // Then what is picked, when there is nothing else for Esc to close (each of those has its own listener).
  if (e.key === "Escape") { if (shownSel() && !$(ESCAPE_FIRST) && ($("#toast").hidden || !$("#toast .toast-act"))) { unpick(); render(); } return; }
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (mod && k === "z") { e.preventDefault(); return travel(e.shiftKey ? 1 : -1); }
  if (mod && k === "y") { e.preventDefault(); return travel(1); }
  if (mod || e.altKey) return;
  // Letter shortcuts act only from the pictures or the cabinet list, so a stray letter on some other control does nothing.
  const letters = e.target === document.body || e.target.id === "panel" || !!e.target.closest?.(".stage, .mods"); // a click on a row leaves the keyboard on the panel itself
  if (k === "m") { if (letters && pro() && !(ui.look && ui.view === "3d")) setMeasure(!ui.measure); return; } // no measuring while looking around
  const sel = ui.selected;
  if ((ui.selIsland || ui.selCorner) && (k === "delete" || k === "backspace") && (e.target === document.body || e.target.closest?.("#view3d, #elev, #picked, #ctx"))) {
    e.preventDefault();
    if (ui.selIsland) delete D().island; else putCorner(D(), ui.selCorner, null);
    ui.say = ui.selIsland ? "Island removed." : "Corner unit removed.";
    commit();
    return closeMenu();
  }
  if (!sel || !D().walls[sel.wall]?.modules[sel.index]) return;
  // D, Delete and the arrows act on the picked cabinet only from the pictures, the cabinet list or its menu (cabinetKey)
  const where = e.target === document.body || e.target.closest?.("#view3d, #elev") ? "page" : e.target.id === "panel" ? "panel"
    : e.target.closest?.(".mods") ? "list" : e.target.closest?.("#ctx, #picked") ? "menu" : "other"; // the card of the picked cabinet has the same buttons as its menu
  const act = cabinetKey(k, where, turnedWall(isCustom(D()), sel.wall));
  if (!act) return;
  e.preventDefault();
  closeMenu();
  actOnPick(sel, act);
  commit();
});

// ---- events ---------------------------------------------------------------------------
function panelClick(e) {
  const b = e.target.closest("button");
  if (!b) {
    const li = e.target.closest(".mods li");
    if (li && !e.target.closest("select, input, label")) { ui.selected = { wall: ui.wall, index: +li.dataset.index }; render(); }
    return;
  }
  const d = D();
  if (b.dataset.iact) return islandClick(b);
  if (b.dataset.stackall != null) {
    const h = +b.dataset.stackall, left = stackAll(d, h), n = walls().flatMap((k) => d.walls[k].modules).filter((m) => m.stack === h).length;
    ui.say = h ? `${n} stacker cabinets, ${h} inches high, on top of the closet.` : "Stacker cabinets removed.";
    const ok = commit();
    if (ok && left) toast(`${left === 1 ? "One cabinet has" : `${left} cabinets have`} no room for a ${h}" stacker, so ${left === 1 ? "it was" : "they were"} left as before.`);
    return ok;
  }
  if (b.dataset.preset === "custom") {
    if (isCustom(d)) return;
    const sloped = !!d.slope;
    const offer = kept; // the first change to a saved design offers to keep the original (offerOriginal)
    toCustom(d);
    ui.selected = null;
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    if (!sloped) toast("Draw the walls yourself, pick a shape, or type each wall’s length.");
    const ok = commit({ room: true });
    // What was left out is said in one message, after commit()'s own, because toast() only shows the last one.
    // With a button it stays until it is closed. The offer it may have covered is made again at the next change.
    if (sloped) { kept = offer; toast("Sloped ceilings aren’t available in custom rooms yet, so yours was left out.", { label: "Undo", run: () => travel(-1), scope: "change" }); }
    return ok;
  }
  if (b.id === "drawBtn") return openDraw();
  if (b.dataset.guide != null) return openGuide();
  if (b.dataset.shape) {
    const had = lineItems(d).length > 0;
    applyShape(d, b.dataset.shape);
    ui.selected = null;
    ui.wall = walls()[0];
    toast(`${ROOM_SHAPES[b.dataset.shape].name} room.${had ? " Undo brings your cabinets back." : " Drag its walls on the floor plan, or type their lengths."}`);
    return commit({ room: true, anew: true });
  }
  if (b.dataset.split != null) {
    if (d.shape.pts.length + 2 > LIMITS.shapeWalls) return toast(`That is the most walls a room can have (${LIMITS.shapeWalls}).`);
    const i = +b.dataset.split, ids = [...d.shape.ids], now = (k) => { const n = ids.indexOf(k); return n < 0 ? k : `w${n > i ? n + 3 : n + 1}`; }; // the two walls of the jog come after wall i
    if (!splitShapeWall(d, i)) return refuse("That wall is too short for a jog.");
    ui.selected = null; // its cabinets may be on the other half now
    ui.wall = now(ui.wall); ui.corner.side = now(ui.corner.side); ui.selCorner = ui.selCorner && now(ui.selCorner);
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    return commit({ room: true });
  }
  if (b.dataset.preset) {
    const count = () => activeWalls(d).reduce((n, k) => n + d.walls[k].modules.length, 0);
    const empty = isCustom(d) && d.shape.blank && !d.shape.ids.some((k) => d.walls[k].modules.length);
    const left = applyPreset(d, b.dataset.preset);
    ui.selected = null;
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    // the closet set aside by a start shape or a drawn room is back (said first, so a Heads up from commit() wins)
    if (empty && count()) toast("Your cabinets from before are back.");
    commit({ room: true });
    if (left) toast("The custom room’s cabinets were left out of this layout. Undo brings them back.");
    return;
  }
  if (b.dataset.addopen) { addOpening(b.dataset.addopen); ui.roomOpen = true; return commit({ room: true }); }
  if (b.dataset.addob) { addObstacle(b.dataset.addob); ui.roomOpen = true; return commit({ room: true }); }
  if (b.dataset.delopen) { d.openings.splice(+b.dataset.delopen, 1); return commit({ room: true }); }
  if (b.dataset.delob) { d.obstacles.splice(+b.dataset.delob, 1); return commit({ room: true }); }
  if (b.dataset.act === "pick") { ui.selected = { wall: ui.wall, index: +b.closest(".mods li").dataset.index }; ui.selCorner = null; ui.selIsland = false; return render(); }
  if (b.dataset.do === "pro" && proOpen) { setMode("pro"); return toast("Pro mode: every tool is showing."); }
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
    return render();
  }
  if (b.dataset.depth) return pickDepth(b.dataset.depth);
  if (b.dataset.do === "closefly") return closeFly();
  if (b.dataset.style) {
    // picking a style opens its sizes, options and specs beside the picker; picking it again closes them
    const again = ui.fly && ui.style === b.dataset.style;
    ui.style = b.dataset.style; outOfDepth = null;
    const free = wallGeometry(d)[ui.wall].free;
    if (ui.style === "filler" && free >= FILLER_MIN && free <= FILLER_MAX) ui.fillerW = fitFiller(free); // start at the size of the gap
    hideTip();
    if (again) return closeFly();
    if (ui.style === "corner") { // start from the unit that stands there: the picked one, or the one in the corner last looked at
      const side = ui.selCorner || (cornerOn(d, ui.corner.side) ? ui.corner.side : cornersOn(d)[0]?.key || ui.corner.side);
      ui.corner = { ...ui.corner, side, ...cornerOn(d, side) };
    }
    ui.fly = true;
    render();
    $("#fly").focus({ preventScroll: true });
    return;
  }
  const isAdd = b.id === "addBtn" || b.dataset.do === "add" || b.dataset.do === "addcustom";
  // adding from the options panel closes it, unless the cabinet didn't fit
  const added = (placing) => {
    const fromFly = ui.fly;
    ui.fly = false;
    if (commit({ placing })) { if (fromFly) $(".cards .card.on")?.focus({ preventScroll: true }); return true; }
    if (fromFly) { ui.fly = true; render(); }
    return false;
  };
  if (b.dataset.width) { ui.width = +b.dataset.width; return render(); }
  if (b.dataset.fw) { ui.fillerW = clampFiller(b.dataset.fw); return render(); }
  if (b.dataset.cside) { ui.corner.side = b.dataset.cside; Object.assign(ui.corner, cornerOn(d, ui.corner.side)); return render(); }
  if (b.dataset.ccode) { ui.corner.code = b.dataset.ccode; return render(); }
  if (b.dataset.cint) { ui.corner.interior = b.dataset.cint; return render(); }
  if (b.id === "cornerOff") {
    const k = ui.corner.side;
    if (!cornerOn(d, k)) return;
    ui.say = `Corner unit removed from ${cornerRef(d, k)}.`;
    putCorner(d, k, null);
    return commit();
  }
  if (isAdd && ui.style === "corner") {
    const { side, code, interior } = ui.corner;
    if (!putCorner(d, side, { code, interior })) return;
    ui.selected = null;
    ui.say = `${cornerInfo(d.corners[side]).code} added to ${cornerRef(d, side)}.`;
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
    const at = { wall: ui.wall, index: placeNew(d, ui.wall, m) }; // after the last cabinet, or past whatever is in the way there
    ui.selected = at;
    ui.say = `${moduleInfo(m).code} added to ${wallRef(ui.wall)}.`;
    if (!added({ m, wall: ui.wall })) return;
    if (!custom) record("add", { style: m.style, w: m.w, depth: m.depth }); // one of the customer's own counts once it is used (#ivApply)
    if (edit) openInterior(at, custom ? "own" : "style");
    return;
  }
  if (b.id === "fillBtn") {
    const rest = fillRest(d, ui.wall, ui.style, ui.depth); // the same plan the button offered
    if (!rest) return;
    ui.design = rest.design;
    if (commit()) for (const w of rest.widths) record("add", { style: ui.style, w, depth: ui.depth });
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
    if (plan?.length) toast(plan.length === 1 ? "Filler added. Artisan cuts it to fit on site." : `${plan.length} fillers added. Artisan cuts them to fit on site.`);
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
  if (isCustom(d)) { // in a corner of the room, for a column the one furthest to the right at the back, for a soffit to the left
    const w = Math.min(def.w, W), at = shapeWalls(d).map((f, i, ws) => insideCornerAt(ws, i) && [f.A[0] + (f.u[0] + f.n[0] < 0 ? -w : 0), f.A[1] + (f.u[1] + f.n[1] < 0 ? -def.d : 0)]).filter(Boolean)
      .filter(([x, z]) => boxInShape(d.shape.pts, { x: [x, x + w], z: [z, z + def.d] })).sort((p, q) => p[1] - q[1] || (kind === "column" ? q[0] - p[0] : p[0] - q[0]));
    if (at.length) return d.obstacles.push({ kind, ...def, w, x: +at[0][0].toFixed(2), z: +at[0][1].toFixed(2) });
  }
  if (kind === "column") d.obstacles.push({ kind, ...def, x: +(W - def.w).toFixed(2), z: 0 });
  else d.obstacles.push({ kind, ...def, w: Math.min(W, def.w), x: 0, z: 0 });
}

// ---- the options panel and the hover card beside the picker -------------------------------
// Picking a style opens a panel next to it with that cabinet's sizes, options and full specs,
// so nothing has to be scrolled to. Pointing at a style (or tabbing to it) shows a few facts.
// Both read the same choices as the picker below the cards, so the two always agree.
let flyParts = null; // set each time the picker is drawn
const SEE_IN = "Sign in to see it";
const tipText = {
  custom: () => `<b>Build your own</b><p>Choose your own shelves, rods, drawers and doors, in any width from ${WIDTHS[0]}" to ${WIDTHS[WIDTHS.length - 1]}".</p>`,
  corner: () => `<b>Corner unit</b><p>An L-shaped unit for the corner where two walls of cabinets meet.</p><dl><dt>Sizes</dt><dd>${CORNERS.map((c) => `${c.size}"`).join(", ")} along each wall</dd><dt>Inside</dt><dd>Shelves, hanging or doors</dd><dt>Price</dt><dd>${!priced() ? SEE_IN : `from ${money(Math.min(...CORNERS.flatMap((c) => CORNER_INTERIORS.filter((i) => !i.only || i.only === c.code).map((i) => cornerInfo({ code: c.code, interior: i.id }).price))))}`}</dd></dl>`,
  filler: () => `<b>Filler strip</b><p>Closes a gap between the cabinets and a wall. Cut to fit on site.</p><dl><dt>Width</dt><dd>${FILLER_MIN}" to ${FILLER_MAX}"</dd><dt>Price</dt><dd>${priced() ? money(moduleInfo({ style: "filler", w: 3, depth: ui.depth, hinge: "L" }).price) : SEE_IN}</dd></dl>`,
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
      <dt>Price</dt><dd>${!priced() ? SEE_IN : g.from === g.to ? money(g.from) : `${money(g.from)} to ${money(g.to)}`}${PRICES_ARE_SAMPLE && priced() ? " (sample)" : ""}</dd></dl>`;
}
// Put a floating box beside the picker, level with the card it belongs to.
function placeBeside(el, id) {
  const card = $(`#panel .cards [data-style="${id}"]`);
  if (PHONE.matches || !card) { el.style.left = el.style.top = ""; return; } // phones: a sheet along the bottom (CSS)
  const pr = $("#side").getBoundingClientRect(), cr = card.getBoundingClientRect();
  el.style.left = `${Math.round(pr.right + 10)}px`;
  el.style.top = `${Math.round(Math.max(72, Math.min(cr.top - 10, innerHeight - el.offsetHeight - 12)))}px`;
}
let tipFor = null, tipShow = 0, tipHide = 0;
function showTip(id) {
  clearTimeout(tipHide);
  if (ui.fly || tipFor === id) return;
  const el = $("#tip"), html = tipHtml(id);
  if (!html) return;
  el.innerHTML = `${pic(id)}<div>${html}<p class="tip-more">Click for sizes, parts and options</p></div>`;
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
    : `<h3>Width</h3><div class="chips widths">${p.widthChips}</div><h3>Depth</h3>${p.depthPick}`;
  el.innerHTML = `
    <div class="fly-top">${p.corner ? cornerPic(p.cn) : pic(ui.style)}<div>
      <div class="fly-head"><div><b>${esc(title)}</b><span>${esc(p.preview.code)}</span>${p.preview.price == null ? "" : !priced() ? seePrice() : `<span class="fly-price">${money(p.preview.price)}${PRICES_ARE_SAMPLE ? " <small>sample</small>" : ""}</span>`}</div>
        <button class="icon-btn" data-do="closefly" title="Close" aria-label="Close these options">${ico("close")}</button></div>
      ${options}</div></div>
    <h3>What you get</h3>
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
  if (act === "dup") { const c = JSON.parse(JSON.stringify(m)); to.index = placeNew(d, at.wall, c, i); } // right after it, or past whatever is in the way there
  if (act === "fwidth") m.w = clampFiller(value);
  if (act === "stack") { if (+value) m.stack = +value; else delete m.stack; }
  if (act === "addfiller") {
    const g = wallGeometry(d)[at.wall], free = g.free;
    const w = free >= FILLER_MIN ? fitFiller(Math.min(free, 3)) : 3;
    const k = value === "L" ? i : i + 1;
    const f = { style: "filler", w, depth: m.depth, hinge: "L" };
    if (value === "L") { // just before it, in the gap if there is one, else it moves along to make room
      const prevEnd = i ? g.xs[i - 1] + mods[i - 1].w : g.runStart;
      f.pos = Math.max(0, Math.max(prevEnd, g.xs[i] - w) - g.runStart);
    }
    mods.splice(k, 0, f);
    to.index = k;
    if (free < w) toast(`The wall has only ${Math.max(0, free)}" free. Narrow the filler or a cabinet.`);
  }
  if (act === "towall") { mods.splice(i, 1); delete m.pos; d.walls[value].modules.push(m); to = { wall: value, index: d.walls[value].modules.length - 1 }; }
  if (act === "style") {
    delete m.custom;
    m.style = value;
    const s = styleById[value];
    if (!s.widths.includes(m.w)) {
      const was = m.w;
      m.w = s.widths.reduce((a, w) => (Math.abs(w - was) < Math.abs(a - was) ? w : a));
      toast(`${s.name} isn’t made ${was}" wide, so this one is ${m.w}" now.`);
    }
  }
  if (act === "width") {
    m.w = +value;
    if (m.custom) {
      if (m.custom.shoe && !CUSTOM_SHOE_WIDTHS.includes(m.w)) { m.custom.shoe = false; toast(`Shoe racks don’t come ${m.w}" wide, so it was taken out.`); }
    } else if (!styleById[m.style].widths.includes(m.w)) m.style = "5s";
  }
  if (act === "depth") {
    const old = setModuleDepth(m, value);
    if (old === DOORS_OFF) toast(`Doors over hanging clothes aren’t made ${DEPTHS[value].label}, so the doors were taken off.`);
    else if (old) toast(`${old} isn’t made ${DEPTHS[value].label}, so it became ${styleById[m.style].name.toLowerCase()}.`);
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
let iv = null; // { at, w, depth, c, added: "own" or "style" when Add opened it, done: it was used }
function openInterior(at, added = null) {
  const m = D().walls[at.wall]?.modules[at.index];
  if (!m || styleById[m.style].filler) return;
  closeMenu();
  iv = { at, added, style: m.style, w: m.w, depth: m.depth, c: normalizeCustom(m.custom || customFromLook(moduleInfo(m).look)) };
  renderInterior();
  $("#interiorDlg").showModal();
  $("#ivTags").innerHTML = ivTags();
  $("#interiorDlg").scrollTop = 0; // on a small phone, focusing its first drop-down scrolled the title away
  // On a short window that drop-down is then below the fold: the keyboard starts at the title instead
  if ($("#interiorDlg").contains(document.activeElement) && document.activeElement.getBoundingClientRect().bottom > $("#interiorDlg").getBoundingClientRect().bottom) { $("#ivTitle").tabIndex = -1; $("#ivTitle").focus({ preventScroll: true }); }
}
const lockedShelf = (y) => iv.c.drawers && y === DRAWER_TOP;
// Shelf and rod heights are kept from the room's floor, but shown the way a cabinet is measured:
// inside it, up from the cabinet's own floor (above the toe kick and the bottom panel).
const inside = (y) => +(y - INSIDE_FLOOR).toFixed(2);
// The cabinet in this window is looked at straight from the front, from `far` away: what the picture shows of the plane its
// front is in, in inches from its bottom left corner. There is room on the left for the grips and on the right for the heights.
const ivSee = () => ({ x: -7, y: -4.5, w: iv.w + 22, h: HEIGHT + 9.5, far: 230 });
const MID = -4.5 + (HEIGHT + 9.5) / 2; // the height the camera looks from: what lies deeper in the cabinet is drawn nearer to it
const deeper = () => 230 / (230 + DEPTHS[iv.depth].inches + T - Math.min(DEPTHS[iv.depth].inches / 2, 11)); // the rods
const seenAt = (k, y) => (k === "rods" && iv.photo ? MID + (y - MID) * deeper() : y);
const heightAt = (k, y) => (k === "rods" && iv.photo ? MID + (y - MID) / deeper() : y);
const ivItems = () => [...iv.c.shelves.map((y, i) => ({ k: "shelves", i, y, locked: lockedShelf(y) })), ...iv.c.rods.map((y, i) => ({ k: "rods", i, y }))];
const ivHeld = (it) => ivDrag && ivDrag.k === it.k && ivDrag.i === it.i;
// Without the lifelike picture (or until it is there): the cabinet in lines.
function ivGraphic() {
  const { w, c } = iv;
  const doors = c.doors ? `<rect x="0.4" y="0.4" width="${w - 0.8}" height="${HEIGHT - (c.drawers ? DRAWER_TOP : TOE) - 0.4}" class="ivdoor ${c.doors}"/>` : "";
  return drawModule(0, w, { ...customLook(c), doors: null }, "", false) + doors;
}
// Things at these heights, from low to high, moved apart until there is `gap` between any two.
function apart(list, gap) {
  for (let n = 0; n < 6; n++) for (let i = 1; i < list.length; i++) { const over = gap - (list[i].at - list[i - 1].at); if (over > 0) { list[i - 1].at -= over / 2; list[i].at += over / 2; } }
  return list;
}
// What is dragged: a grip and a line for each shelf and rod. A shelf and the rod under it have their grips one over the other.
const GRIP = TOUCH ? 1.45 : 1; // a finger gets larger ones, further apart
const ivGrips = () => (iv.shut ? "" : ivItems().map((it, _, all) => {
  const y = HEIGHT - seenAt(it.k, it.y);
  const own = (o) => !o.locked && o.k === it.k && o.i === it.i;
  const up = it.locked ? 0 : HEIGHT - apart(all.filter((o) => !o.locked).map((o) => ({ ...o, at: seenAt(o.k, o.y) })).sort((a, b) => a.at - b.at), 5 * GRIP).find(own).at;
  return `<g class="ivh ${it.k}${it.locked ? " locked" : ""}${ivHeld(it) ? " held" : ""}" data-k="${it.k}" data-i="${it.i}">
      <rect x="-7" y="${y - 2}" width="${iv.w + 21}" height="4" class="hit"/><line x1="0.4" x2="${iv.w - 0.4}" y1="${y}" y2="${y}" class="at"/>${it.locked ? "" : `<g class="grip" transform="translate(-3.7 ${up}) scale(${GRIP})"><rect x="-1.6" y="-2.3" width="3.2" height="4.6" rx="1.6"/><path d="M-.65-.75L0-1.4l.65.65M-.65.75L0 1.4l.65-.65"/></g>`}</g>`;
}).join(""));
// How high each one is, beside it. Two that are close together make room for each other.
function ivTags() {
  if (iv.shut) return "";
  const see = ivSee(), tall = $("#ivPic")?.clientHeight || 480, gap = 18 / tall; // of the picture's height
  const tags = apart(ivItems().map((it) => ({ ...it, at: (see.y + see.h - seenAt(it.k, it.y)) / see.h })).sort((a, b) => a.at - b.at), gap);
  return tags.map((t) => `<b class="${t.k}${t.locked ? " locked" : ""}${ivHeld(t) ? " held" : ""}" style="top:${(t.at * 100).toFixed(2)}%">${inside(t.y)}"</b>`).join("");
}
function ivMark() {
  $("#ivG").innerHTML = ivGrips();
  $("#ivTags").innerHTML = ivTags();
  if (!iv.photo) $("#ivFlat").innerHTML = ivGraphic();
}

// The picture in the window, kept through its redraws. A new one fades in over the last.
const ivPhoto = document.createElement("canvas");
ivPhoto.id = "ivPhoto"; ivPhoto.setAttribute("aria-hidden", "true");
let ivAsked = 0, ivFade = 0;
function ivPaint(from) {
  const copy = (c) => { const n = document.createElement("canvas"); n.width = c.width; n.height = c.height; n.getContext("2d").drawImage(c, 0, 0); return n; };
  const was = iv.photo ? copy(ivPhoto) : null, now = copy(from), run = ++ivFade, start = performance.now();
  ivPhoto.width = now.width; ivPhoto.height = now.height;
  const g = ivPhoto.getContext("2d"), step = () => {
    if (run !== ivFade) return;
    const k = !was || CALM.matches ? 1 : Math.min(1, (performance.now() - start) / 240);
    g.globalAlpha = 1; g.drawImage(was || now, 0, 0, now.width, now.height);
    g.globalAlpha = k; g.drawImage(now, 0, 0);
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}
// The cabinet on its own, with the clothes that hang in it where it stands.
const ivDesign = () => alone({ style: iv.style, w: iv.w, depth: iv.depth, hinge: D().walls[iv.at.wall].modules[iv.at.index]?.hinge, custom: iv.c, _seed: iv.at.index * 31 + iv.at.wall.length }, D().finish);
function ivSnap() {
  const ask = ++ivAsked;
  if (!scene.lifelike) return;
  requestAnimationFrame(() => setTimeout(() => { // once the window has been drawn: the picture takes the graphics card a moment
    if (ask !== ivAsked || !iv || ivDrag || !$("#interiorDlg").open) return;
    const see = ivSee(), px = (($("#ivPic").clientHeight || 480) * Math.min(devicePixelRatio || 1, 2)) / see.h;
    const took = scene.cabinetPicture(ivDesign(), 60, see, [Math.round(see.w * px), Math.round(see.h * px)], { most: TOUCH ? 8 : 16, doorsOpen: !iv.shut, into: (c) => { ivPaint(c); return true; } });
    if (took === null) return;
    scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // the closet itself again
    if (iv.photo) return;
    iv.photo = true;
    $("#ivPic").classList.add("photo");
    $("#ivFlat").innerHTML = "";
    ivMark();
  }));
}
$("#interiorDlg").addEventListener("close", () => {
  ivAsked++; ivFade++; ivPhoto.width = ivPhoto.height = 1;
  if (!iv) return;
  iv.photo = false; ivDrag = null;
  const { added, done } = iv;
  iv.added = null;
  if (!added || done) return;
  if (added === "style") return toast("Added with its usual interior.");
  // "Build your own", then Cancel: the cabinet that was put up for it comes down again, as if it had never been added
  travel(-1, "Not added.");
  hist.list.length = hist.at + 1;
  render();
});
// Escape does one thing at a time here too: it puts back a shelf in hand, then a height being typed, and then closes the window.
$("#interiorDlg").addEventListener("cancel", (e) => {
  const t = document.activeElement, typing = t?.matches("#ivBody input") && t.value !== t.defaultValue;
  if (!ivDrag && !typing) return;
  e.preventDefault();
  if (ivDrag) { iv.c[ivDrag.k][ivDrag.i] = ivDrag.from; ivDrag = null; return renderInterior(); }
  t.value = t.defaultValue; t.select();
});

function renderInterior() {
  const { w, depth, c } = iv;
  const probs = customProblems(w, depth, c);
  const info = moduleInfo({ style: iv.style || "5s", w, depth, custom: c }); // priced as it will be ordered
  const parts = info.parts;
  const price = info.price;
  const bottom = c.drawers ? "drawers" : c.shoe ? "shoe" : "none";
  const list = (k, label) => c[k].map((y, i) => lockedShelf(y)
    ? `<div class="iv-item locked"><span>Shelf over the drawers</span><span>${inside(y)}"</span></div>`
    : `<div class="iv-item"><span>${label}</span>${num(`step="${SNAP}" min="${+(inside(y) % SNAP).toFixed(2)}" max="${INSIDE_H}" data-iv="${k}" data-i="${i}" aria-label="${label} ${i + 1} height inside the cabinet, inches"`, inside(y))}<button class="icon-btn del" data-iv="del" data-k="${k}" data-i="${i}" title="Remove" aria-label="Remove ${label.toLowerCase()} ${i + 1} at ${inside(y)} inches">${ico("close")}</button></div>`).join("");
  keepFocus(() => drawInterior(list, { w, depth, c, probs, info, parts, price, bottom }));
  polish($("#ivBody"));
  $("#ivApply").disabled = probs.length > 0;
  ivSnap();
}
function drawInterior(list, { w, depth, c, probs, info, parts, price, bottom }) {
  const frame = `-7 -5 ${w + 22} ${HEIGHT + 9.5}`; // the same part of the cabinet's front as the picture shows (ivSee)
  if (!c.doors) iv.shut = false;
  $("#ivBody").innerHTML = `
    <div class="iv-draw"><div class="iv-pic${iv.photo ? " photo" : ""}" id="ivPic" style="--a:${((w + 22) / (HEIGHT + 9.5)).toFixed(4)}">
        <svg id="ivFlat" aria-hidden="true" viewBox="${frame}">${iv.photo ? "" : ivGraphic()}</svg>
        <svg id="ivSvg" aria-hidden="true" viewBox="${frame}"><g id="ivG">${ivGrips()}</g></svg><div id="ivTags" aria-hidden="true"></div><div id="ivHold" aria-hidden="true" style="--strip:${((7.4 / (w + 22)) * 100).toFixed(2)}%"></div></div>
      ${c.doors && scene.lifelike ? `<button type="button" class="btn ghost sm" data-iv="shut" aria-pressed="${!!iv.shut}">${ico("doors")}${iv.shut ? "Open the doors" : "Close the doors"}</button>` : ""}
      <p class="tiny">${TOUCH ? "Drag a handle on the left to move its shelf or rod" : "Drag a shelf or rod to move it"}, or type its height in the list. Heights are measured inside the cabinet, up from its floor<span class="more">. The inside is ${INSIDE_H}" tall: ${HEIGHT}" less the ${TOE}" toe kick and the ${T}" panels top and bottom</span>.</p></div>
    <div class="iv-ctl">
      <div class="ctx-head"><b>${info.code}</b><span>${info.custom ? "" : `Same as the catalog ${esc(info.name.toLowerCase())} · `}${w}" wide · ${DEPTHS[depth].label}${cost(price)}</span></div>
      <label class="ctx-row"><span>Start from a catalog style</span><select data-iv="from"><option value="">Choose…</option>
        ${STYLES.filter((st) => st.depths.includes(depth)).map((st) => `<option value="${st.id}">${esc(st.name)}</option>`).join("")}</select></label>
      <div class="ctx-row"><span>Doors</span><div class="segs">${[["", "None"], ["solid", "Solid"], ["glass", "Glass"]].map(([v, l]) =>
        `<button class="seg ${(c.doors || "") === v ? "on" : ""}" data-iv="doors" data-v="${v}">${l}</button>`).join("")}</div></div>
      <div class="ctx-row"><span>Bottom</span><div class="segs">${[["none", "Open"], ["drawers", "3 drawers"], ["shoe", "Shoe rack"]].map(([v, l]) =>
        `<button class="seg ${bottom === v ? "on" : ""}" data-iv="bottom" data-v="${v}">${l}</button>`).join("")}</div></div>
      <div class="iv-list"><div class="iv-lh"><b>Shelves</b><button class="btn ghost sm" data-iv="add" data-k="shelves">+ Shelf</button></div>
        ${list("shelves", "Shelf") || `<p class="tiny">No shelves.</p>`}</div>
      <div class="iv-list"><div class="iv-lh"><b>Hanging rods</b><button class="btn ghost sm" data-iv="add" data-k="rods">+ Rod</button></div>
        ${list("rods", "Rod") || `<p class="tiny">No rods.</p>`}</div>
    </div>`;
  // beside the buttons, so that a reason why it can't be used is read where that shows
  $("#ivSay").innerHTML = `${iv.note ? `<p class="warn">${esc(iv.note)}</p>` : ""}${probs.length ? probs.map((p) => `<p class="warn">${esc(p)}</p>`).join("") : `<p class="ok">Made from ${parts.reduce((a, [, q]) => a + q, 0)} Artisan catalog parts.</p>`}`;
  $("#ivPic").insertBefore(ivPhoto, $("#ivSvg"));
  $("#ivTags").innerHTML = ivTags(); // now that it is known how high the picture is
}
// Put a new shelf or rod in the biggest open space that can take it (addHeight). Returns false if none can.
function ivAdd(k) {
  const trial = addHeight(iv.c, k, iv.w, iv.depth);
  if (trial) iv.c = trial;
  return !!trial;
}
$("#ivBody").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-iv]");
  if (!b) return;
  const c = iv.c, k = b.dataset.iv;
  iv.note = null;
  if (k === "shut") iv.shut = !iv.shut;
  if (k === "doors") c.doors = b.dataset.v || null;
  if (k === "add" || k === "del") iv.kept = null;
  if (k === "bottom") {
    // One bottom after the other can be tried: what had to make room for one is back with the next, until something else is changed.
    // (Without the fixed shelf over the drawers, which goes with them. One of the customer's own may stand at that very height.)
    iv.kept ||= { shelves: c.shelves.filter((y) => !lockedShelf(y)), rods: [...c.rods] };
    c.shelves = [...iv.kept.shelves]; c.rods = [...iv.kept.rods];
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
  iv.note = iv.kept = null;
  if (t.dataset.iv === "from" && t.value) iv.c = customFromLook(styleById[t.value].look());
  else if (t.dataset.iv === "shelves" || t.dataset.iv === "rods") {
    const k = t.dataset.iv, list = iv.c[k], i = +t.dataset.i, what = k === "rods" ? "rod" : "shelf";
    // the nearest quarter inch inside the cabinet, within the range the editor accepts; emptied: the old height goes back
    const { y, note, range } = typedHeight(t.value, iv.c, what);
    if (y == null) return renderInterior();
    // two at one height would be merged into one (and one part taken off the order): say so instead
    if (sameHeight(list, i, y)) iv.note = `${note ? `${range}. ` : ""}There is already a ${what} at ${inside(y)}". Type another height, or remove one of the two.`;
    else {
      list[i] = y;
      iv.note = note;
      iv.c = normalizeCustom(iv.c);
      t.dataset.i = iv.c[k].indexOf(y); // the list is sorted again: the keyboard follows this one, not whatever took its place
      return renderInterior();
    }
  }
  else return;
  iv.c = normalizeCustom(iv.c);
  renderInterior();
});
let ivDrag = null;
// The strip lies over the grips, so they are told when the mouse is by them.
$("#ivBody").addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || ivDrag) return;
  const near = e.target.id === "ivHold" ? ivNear(e.clientY) : null;
  for (const h of document.querySelectorAll("#ivG .ivh")) h.classList.toggle("near", h === near);
});
const ivPoint = (svg, k, e) => { const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return heightAt(k, HEIGHT - pt.matrixTransform(svg.getScreenCTM().inverse()).y); }; // the height under the pointer
// The grip nearest to where the strip on the left was pressed.
function ivNear(y) {
  const near = [...document.querySelectorAll("#ivG .ivh:not(.locked)")].map((h) => { const r = h.querySelector(".grip").getBoundingClientRect(); return { h, off: Math.abs(y - (r.top + r.bottom) / 2) }; }).sort((a, b) => a.off - b.off)[0];
  return near && near.off < 30 ? near.h : null;
}
$("#ivBody").addEventListener("pointerdown", (e) => {
  const h = e.target.id === "ivHold" ? ivNear(e.clientY) : e.pointerType === "touch" ? null : e.target.closest(".ivh"); // a finger on the picture itself scrolls the window
  if (!h || h.classList.contains("locked") || e.button !== 0 || ivDrag) return;
  const svg = $("#ivSvg");
  const k = h.dataset.k, i = +h.dataset.i, from = iv.c[k][i];
  // `off`: it moves in half-inch steps from where it is, so it can be put back and a whole inch stays whole.
  // `grab`: how far off its height it was taken hold of, which stays so (a grip can stand a little above or below)
  ivDrag = { id: e.pointerId, k, i, svg, off: from % SNAP, from, grab: ivPoint(svg, k, e) - from };
  svg.setPointerCapture(e.pointerId);
  e.preventDefault();
  ivMark();
});
$("#ivBody").addEventListener("pointermove", (e) => {
  if (!ivDrag || e.pointerId !== ivDrag.id) return; // (another finger on the picture has no say)
  const { svg, k, i, off, grab } = ivDrag;
  const { lo, hi } = heightRange(iv.c, k === "rods" ? "rod" : "shelf"), y = Math.max(lo, Math.min(hi, Math.round((ivPoint(svg, k, e) - grab - off) / SNAP) * SNAP + off));
  if (iv.c[k][i] === y) return;
  iv.c[k][i] = y;
  ivMark();
});
const ivDrop = (e) => {
  if (!ivDrag || e.pointerId !== ivDrag.id) return;
  const { k, i, from } = ivDrag, y = iv.c[k][i];
  ivDrag = null;
  if (y !== from) iv.kept = null;
  // dropped on another one's height: the two would be merged into one, so it goes back and the editor says why
  iv.note = sameHeight(iv.c[k], i, y) ? `There is already a ${k === "rods" ? "rod" : "shelf"} at ${inside(y)}", so this one went back to ${inside(from)}".` : null;
  if (iv.note) iv.c[k][i] = from;
  iv.c = normalizeCustom(iv.c);
  renderInterior();
};
$("#ivBody").addEventListener("pointerup", ivDrop);
$("#ivBody").addEventListener("pointercancel", ivDrop);
$("#ivApply").addEventListener("click", () => {
  const m = D().walls[iv.at.wall]?.modules[iv.at.index];
  if (!m || customProblems(iv.w, iv.depth, iv.c).length) return;
  m.custom = normalizeCustom(iv.c);
  const same = matchStyle(iv.w, iv.depth, m.custom);
  if (same) { m.style = same.id; delete m.custom; } // it is one of the catalog's, so that is what it is called everywhere
  iv.done = true;
  if (iv.added === "own") record("add", { style: "custom", w: iv.w, depth: iv.depth });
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
  const back = ["#picked [data-pact=more]", "#panel .mods li.sel [data-act=more]"]; // the two buttons that open it
  if (had) [...(menuFromList ? back.reverse() : back), "#picked button", "#addBtn", "#sideTabs .on"].map((q) => $(q)).find((x) => x && canFocus(x))?.focus({ preventScroll: true }); // back to where the keyboard was
}
let menuFromList = false; // it was opened from the list of the wall's cabinets
function openMenu(at, x, y) {
  if (at.island) return showIsland();
  menuFromList = !!document.activeElement?.closest?.("#panel .mods");
  menuNote = "";
  menuAt = at;
  if (!at.corner) { ui.selected = { wall: at.wall, index: at.index }; ui.wall = at.wall; render(); }
  renderMenu();
  const el = $("#ctx");
  el.hidden = false;
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - r.width - 8))}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - r.height - 8))}px`;
  // the keyboard starts on a button (or a filler's width), not on a list, where a typed letter (D for Duplicate) would pick a style
  ['button[data-cact="interior"]', "input", "button:not(.danger, .ctx-x)", "select, button"].map((q) => [...el.querySelectorAll(q)].find(canFocus)).find(Boolean)?.focus({ preventScroll: true });
}
function renderMenu() {
  keepFocus(drawMenu);
  if (!menuAt) return;
  const el = $("#ctx");
  el.insertAdjacentHTML("afterbegin", `<button type="button" class="icon-btn ctx-x" data-cact="close" title="Close" aria-label="Close the options">${ico("close")}</button>`);
  if (menuNote) el.querySelector(".ctx-head")?.insertAdjacentHTML("afterend", `<p class="warn ctx-note" role="alert">${esc(menuNote)}</p>`);
  el.setAttribute("aria-label", `Options for ${el.querySelector(".ctx-head b")?.textContent || "this cabinet"}`);
  polish(el);
  // a note or an extra row made it taller: keep all of it on screen (openMenu() places it when it opens)
  if (!el.hidden) el.style.top = `${Math.max(8, Math.min(parseFloat(el.style.top) || 8, innerHeight - el.getBoundingClientRect().height - 8))}px`;
}
function drawMenu() {
  const d = D();
  const at = menuAt;
  if (!at) return;
  if (at.corner) {
    const c = d.corners[at.wall];
    if (!c) return closeMenu();
    const info = cornerInfo(c), custom = isCustom(d);
    const other = at.wall === "left" ? "right" : "left";
    const opts = CORNERS.flatMap((cc) => CORNER_INTERIORS.filter((i) => !i.only || i.only === cc.code).map((i) =>
      `<option value="${cc.code}|${i.id}" ${c.code === cc.code && c.interior === i.id ? "selected" : ""}>${cc.code} · ${cc.size}" · ${i.name}</option>`)).join("");
    $("#ctx").innerHTML = `
      <div class="ctx-head"><b>${info.code}</b><span>${esc(info.name)}${cost(info.price)}</span></div>
      <label class="ctx-row"><span>Corner</span><select data-cact="corner">${opts}</select></label>
      ${custom && canDragCorner(at.wall) ? `<label class="ctx-row"><span>Where it stands</span><select data-cact="cmove">${cornerSpots(d).map((k) => `<option value="${k}" ${k === at.wall ? "selected" : ""}>${cornerName(d, k)}</option>`).join("")}</select></label>` : ""}
      <div class="ctx-acts">${custom ? "" : `<button data-cact="cmove">Move to the back-${other} corner</button>`}<button data-cact="remove" class="danger">Remove corner</button></div>`;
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
      <div class="ctx-head"><b>${info.code}</b><span>Filler strip · ${esc(WALL_NAMES[at.wall])}${cost(info.price)}</span></div>
      <label class="ctx-row"><span>Width (${FILLER_MIN}–${FILLER_MAX}")</span><input type="number" min="${FILLER_MIN}" max="${FILLER_MAX}" step="0.25" value="${m.w}" data-cact="fwidth"></label>
      <p class="ctx-note">Fillers close the gap between the cabinets and a wall. Artisan cuts them to fit on site.</p>
      <div class="ctx-acts">
        ${moveBtns(at.wall, at.index, n, false)}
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
  const up = stackInfo(m);
  $("#ctx").innerHTML = `
    <div class="ctx-head"><b>${info.code}</b><span>${m.custom ? esc(info.name) + " · " : ""}${esc(WALL_NAMES[at.wall])}${cost(info.price)}</span></div>
    <label class="ctx-row"><span>Style</span><select data-cact="style">${styleOpts}</select></label>
    <button class="btn ghost full sm" data-cact="interior">Customize interior…</button>
    <div class="ctx-row"><span>Width</span><div class="chips">${widths}</div></div>
    <div class="ctx-row"><span>Depth</span><div class="segs">${depths}</div></div>
    ${pro() || up ? `<div class="ctx-row"><span>Stacker on top${up ? ` · ${up.code}${cost(up.price)}` : ""}</span><div class="segs">${[0, ...STACK_HEIGHTS].map((h) =>
      `<button class="seg ${(m.stack || 0) === h ? "on" : ""}" data-cact="stack" data-v="${h}" ${!h || h === m.stack || stackFits(d, h) ? "" : `disabled title="Needs a higher ceiling"`}>${h ? `${h}"` : "None"}</button>`).join("")}</div></div>` : ""}
    ${hasDoors && doorLeaves(m.w, info.look.drawers) === 1 ? `<div class="ctx-row"><span>Door hinge</span><div class="segs">
      <button class="seg ${m.hinge !== "R" ? "on" : ""}" data-cact="hinge" data-v="L">Left</button>
      <button class="seg ${m.hinge === "R" ? "on" : ""}" data-cact="hinge" data-v="R">Right</button></div></div>` : ""}
    <div class="ctx-acts">
      ${moveBtns(at.wall, at.index, n, false)}
      ${otherWalls.map((k) => `<button data-cact="towall" data-v="${k}">To ${WALL_NAMES[k].toLowerCase()}</button>`).join("")}
      <button data-cact="dup">Duplicate</button>
      ${pro() ? `<button data-cact="addfiller" data-v="L">${ends(at.wall).fillLo}</button>
      <button data-cact="addfiller" data-v="R">${ends(at.wall).fillHi}</button>` : ""}
      <button data-cact="remove" class="danger">Remove</button>
    </div>`;
}
// The menu's module or corner is still there (the room can change while the menu is open).
function menuOk() {
  const at = menuAt, d = D();
  if (!at) return false;
  if (at.corner) return !!cornerOn(d, at.wall) || !!(at.was && cornerOn(d, at.was)); // `was`: a move that is just being tried
  return walls().includes(at.wall) && !!d.walls[at.wall].modules[at.index];
}
function menuAct(act, v) {
  const d = D();
  if (act === "close" || !menuOk()) return closeMenu();
  if (act === "towall" && !walls().includes(v)) return closeMenu();
  if (menuAt.corner) {
    if (act === "remove") {
      putCorner(d, menuAt.wall, null);
      ui.selCorner = null;
      const at = $("#ctx").contains(document.activeElement);
      commit(); closeMenu();
      if (at && document.activeElement === document.body) $("#sideTabs .on")?.focus({ preventScroll: true });
      return;
    }
    if (act === "cmove") {
      const from = menuAt.wall, to = v || (from === "left" ? "right" : "left"); // a custom room's list says which corner
      if (!moveCorner(d, from, to)) return;
      ui.say = `${cornerInfo(d.corners[to]).code} moved to ${cornerRef(d, to)}.`;
      menuAt = { wall: to, corner: true, was: from }; // before the redraw, which closes a menu whose unit is gone
      ui.selCorner = to;
      if (!commit()) { menuAt = { wall: from, corner: true }; ui.selCorner = from; render(); menuNote = `It can’t go in ${cornerRef(d, to)}: ${ofIt(d, to, ui.refused || "it would overlap the cabinets there.")}`; return renderMenu(); }
      menuAt = { wall: to, corner: true };
      menuNote = ""; ui.corner.side = to;
      return renderMenu();
    }
    if (act === "corner") {
      const at = menuAt.wall, [code, interior] = v.split("|");
      putCorner(d, at, { code, interior });
      const said = commit() ? "" : `That one has no room here: ${ofIt(d, at, ui.refused || "it would overlap the cabinets there.")}`;
      if (!menuAt) return; // the unit is gone, and its menu with it
      menuNote = said;
    }
    return renderMenu();
  }
  if (act === "hinge") { const m = d.walls[menuAt.wall].modules[menuAt.index]; if (m.hinge === v || (!m.hinge && v === "L")) return; }
  if (act === "interior") return openInterior({ ...menuAt });
  if (act === "style" && !v) return;
  const fixed = act === "fwidth" ? fillerNote(v, clampFiller(v)) : ""; // a typed filler width that had to change
  const to = modAction(menuAt, act, v);
  if (!commit()) {
    // say why right here: the message at the bottom of the screen is easy to miss behind the menu
    const what = act === "depth" ? `It can’t be ${DEPTHS[v].label} here` : act === "width" ? `It can’t be ${v}" wide here` : "That change doesn’t fit";
    const other = act === "depth" && / wall would be over by /.test(ui.refused || "") && !(ui.refused || "").toLowerCase().includes(WALL_NAMES[menuAt.wall].toLowerCase());
    menuNote = `${fixed ? `${fixed} ` : ""}${what}: ${ui.refused || "it would overlap something."}${other ? " A deeper cabinet here reaches further along that wall, so make room there first." : ""}`;
    return renderMenu();
  }
  menuNote = fixed;
  if (!to) return closeMenu();
  menuAt = to;
  renderMenu();
}
$("#ctx").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cact]");
  if (b && !b.disabled) menuAct(b.dataset.cact, b.dataset.v);
});
$("#ctx").addEventListener("change", (e) => {
  if (e.target.matches('input[type="number"]') && e.target.value.trim() === "") return renderMenu(); // emptied: the old value goes back
  if (e.target.dataset.cact) menuAct(e.target.dataset.cact, e.target.value);
});
document.addEventListener("pointerdown", (e) => {
  if ($("#ctx").hidden || e.target.closest("#ctx")) return;
  // a width typed in the menu counts, as it does when Tab or Enter leaves the field: take it before the menu goes
  if ($("#ctx").contains(document.activeElement)) {
    menuNote = "";
    document.activeElement.blur();
    if (menuNote) toast(menuNote); // what that width had to say (it was changed, or refused): the menu is going, so say it below
  }
  if (!e.target.closest("#view3d")) closeMenu();
});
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
// The window changed: the menu closes. Only not where just its height did, on a touch screen: that is the keyboard coming up
// for the menu's own field, or the address bar going away under a finger. There it stays, all of it on the screen.
let menuWide = innerWidth;
addEventListener("resize", () => {
  const same = innerWidth === menuWide;
  menuWide = innerWidth;
  if (!TOUCH || !same) return closeMenu();
  const el = $("#ctx");
  if (!el.hidden) el.style.top = `${Math.max(8, Math.min(parseFloat(el.style.top) || 8, innerHeight - el.getBoundingClientRect().height - 8))}px`;
});
// A finger on a sheet that has nothing to scroll must not scroll the page behind it.
for (const q of ["#ctx", "#fly"]) $(q).addEventListener("touchmove", (e) => { const el = $(q); if (el.scrollHeight <= el.clientHeight && e.cancelable) e.preventDefault(); }, { passive: false });
// The buttons at the foot of a window stay in sight, in one row or in three: a field that is scrolled into view, by the
// keyboard say, stops above them (scroll-padding in css/app.css).
for (const foot of document.querySelectorAll(":is(.iv-dlg, .draw-dlg, #sendForm) > .dlg-actions")) new ResizeObserver(() => foot.closest("dialog").style.setProperty("--acts", `${foot.offsetHeight}px`)).observe(foot);
addEventListener("resize", () => fitStage());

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
  if (t.matches('input[type="number"]') && t.value.trim() === "") return render(); // emptied, or not a number: the old value goes back
  if (t.dataset.decor !== undefined) { d.room.decor = t.checked; return commit(); }
  if (t.dataset.cpick !== undefined) { ui.corner.side = t.value; Object.assign(ui.corner, cornerOn(d, t.value)); return render(); }
  if (t.dataset.fwpick !== undefined) { ui.fillerW = clampFiller(t.value); const said = fillerNote(t.value, ui.fillerW); if (said) toast(said); return render(); }
  if (t.dataset.lead !== undefined) {
    const lead = setRunLead(d, ui.wall, +t.value);
    ui.say = `The cabinets on ${wallRef(ui.wall)} now start ${lead}" along.`;
    return commit();
  }
  if (t.dataset.cab) {
    const k = t.dataset.cab;
    if (!t.checked && walls().length === 1) { t.checked = true; return toast(`${isCustom(d) ? "A room" : "A walk-in"} needs cabinets on at least one wall.`); }
    d.cab[k] = t.checked;
    if (d.lent) d.lent = d.lent.filter((w) => w !== k); // it is on because it was asked for now (putCorner)
    if (!walls().includes(ui.wall)) ui.wall = walls()[0];
    ui.selected = null;
    return commit({ room: true, stay: true });
  }
  if (t.dataset.wlen !== undefined) {
    const i = +t.dataset.wlen;
    const want = bounded(t, 6, 600, 0, "A wall");
    if (!setShapeWallLength(d, i, want.v)) { refuse("That length doesn’t fit with the other walls. Change the wall after it first."); return render(); }
    return commit({ room: true }), want.say();
  }
  const iu = t.closest("[data-iu]");
  if (iu && t.dataset.i) {
    const k = t.dataset.i, v = k === "w" ? +t.value : t.value;
    reshapeIsland(d, { units: d.island.units.map((u, j) => (j === +iu.dataset.iu ? { ...u, [k]: v } : u)) });
    ui.selected = null; ui.selCorner = null; ui.selIsland = true;
    return commit();
  }
  if (t.dataset.ipos) { d.island[t.dataset.ipos] = Math.max(0, Math.round((+t.value || 0) * 4) / 4); return commit(); }
  if (t.dataset.roomw !== undefined) { const b = bounded(t, 24, 400, 96, isWalk(d) ? "The room width" : "The closet width"); d.walls.back.width = b.v; return commit({ room: true }), b.say(); }
  if (t.dataset.roomd !== undefined) { const b = bounded(t, 36, 400, 72, "The room depth"); d.walls.left.width = d.walls.right.width = b.v; return commit({ room: true }), b.say(); }
  if (t.dataset.ceiling !== undefined) { const b = bounded(t, CEILING.min, CEILING.max, CEILING.def, "The ceiling height"); d.ceiling = b.v; if (d.slope) d.slope.knee = Math.min(d.slope.knee, d.ceiling); return commit({ room: true }), b.say(); }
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
    // keep it in the room: a typo such as 300 for 30 would put it where no picture shows it
    const W = isCustom(d) ? shapeBox(d).W : d.walls.back.width, RD = roomDepth(d);
    const typed = JSON.stringify(b);
    b.w = Math.min(b.w, W); b.d = Math.min(b.d, RD);
    b.x = Math.min(b.x, W - b.w); b.z = Math.min(b.z, RD - b.d);
    const ok = commit({ room: true });
    if (JSON.stringify(b) !== typed) toast(`The room is ${fmtIn(W, { feet: false })} by ${fmtIn(RD, { feet: false })}, so the ${b.kind === "column" ? "column" : "soffit"} was kept inside it.`);
    return ok;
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
    const styles = [...new Set(swapped)].filter((name) => name !== DOORS_OFF);
    const said = [
      styles.length ? `${styles.join(", ")} isn’t made ${DEPTHS[t.value].label}, so the nearest style was used.` : "",
      swapped.includes(DOORS_OFF) ? `Doors over hanging clothes aren’t made ${DEPTHS[t.value].label}, so those doors were taken off.` : "",
    ].filter(Boolean).join(" ");
    if (said) toast(said);
    return commit();
  }
  if (t.dataset.wallwidth) {
    const v = Math.max(15, Math.min(400, +t.value || 0));
    d.walls[t.dataset.wallwidth].width = v;
    return commit();
  }
  if (t.dataset.corner !== undefined) {
    const [code, interior] = t.value.split("|");
    putCorner(d, t.dataset.corner, code ? { code, interior } : null);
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
    const said = t.dataset.act === "fwidth" ? fillerNote(t.value, m.w) : "";
    if (said) toast(said);
    if (!commit() && said) refuse(`${said} Not placed: ${ui.refused}`); // the refusal is about the width that was tried, so say which
    return;
  }
}
$("#panel").addEventListener("change", panelChange);
$("#fly").addEventListener("change", panelChange);
$("#panel").addEventListener("focusin", pickNumber);
$("#fly").addEventListener("focusin", pickNumber);

document.querySelector(".stage-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-view]");
  if (!b) return;
  if (b.dataset.view === "3d" && scene === NO_SCENE) return toast(NO_3D);
  if (b.dataset.view === "3d" && ui.view === "3d" && !ui.look) scene.setView("overview"); // pressed again: back to how it opened
  ui.view = b.dataset.view;
  ui.m2pend = null;
  if (ui.view === "3d" && ui.look) ui.measure = false; // back in Look around, which has no measuring
  scene.setMeasuring(ui.measure && ui.view === "3d");
  $("#view3d").hidden = ui.view !== "3d";
  $("#elev").hidden = ui.view === "3d";
  render();
});
$("#elev").addEventListener("contextmenu", (e) => {
  if (ui.measure) { e.preventDefault(); ui.m2pend = null; return render(); }
  const c = e.target.closest("[data-corner]");
  if (e.target.closest("[data-island]")) { e.preventDefault(); return showIsland(); }
  if (c) { e.preventDefault(); return pickCorner(c.dataset.corner, e.clientX, e.clientY); }
  const g = e.target.closest(".mod");
  if (!g) return;
  e.preventDefault();
  openMenu({ wall: g.dataset.wall, index: +g.dataset.index }, e.clientX, e.clientY);
});
$("#elev").addEventListener("click", (e) => {
  if (performance.now() < noClickUntil) return; // the end of a drag, not a click
  if (ui.measure) return measureClick(e);
  if (e.target.closest("[data-island]")) return showIsland();
  const c = e.target.closest("[data-corner]");
  if (c) return pickCorner(c.dataset.corner, e.clientX, e.clientY);
  const g = e.target.closest(".mod");
  if (!g) { if (shownSel()) { unpick(); render(); } return; } // beside the cabinets nothing is picked, as on the floor in 3D
  pickModule({ wall: g.dataset.wall, index: +g.dataset.index }, e.metaKey || e.ctrlKey || e.shiftKey);
  render();
});
$("#doorsBtn").addEventListener("click", () => { ui.doorsOpen = !ui.doorsOpen; render(); });
$("#lookBtn").addEventListener("click", () => {
  ui.look = !ui.look;
  if (ui.look && ui.measure) { ui.measure = false; scene.setMeasuring(false); }
  scene.setLook(ui.look);
  render();
  const motion = $("#motionBtn").getClientRects().length > 0; // Standard has no such button
  if (ui.look && TOUCH && motion) toast("Drag to look around, or tap the phone icon and move your phone. “Step back” shows more.");
  else if (ui.look) announce(`You are standing in the closet. ${$("#hint").textContent}`); // the line under the picture says the rest
});
$("#motionBtn").addEventListener("click", async () => {
  const ok = await scene.setMotion(!scene.motion);
  if (!ok && ui.look && !scene.motion && $("#motionBtn").textContent.startsWith("Use")) toast("Motion isn’t available in this browser. Drag to look around instead.");
  render();
});
$("#sketchBtn").addEventListener("click", () => { ui.sketch = !ui.sketch; render(); });
$("#shotBtn").addEventListener("click", () => {
  if (ui.shots.length >= MAX_SHOTS) return toast(`Up to ${MAX_SHOTS} views. Remove one in the send window first.`);
  ui.shots.push({ pose: scene.getPose(), sketch: ui.sketch, doorsOpen: ui.doorsOpen });
  keepShots();
  render();
  toast(`View ${ui.shots.length} added. It will be in your PDF.`);
});
$("#shotsField").addEventListener("click", (e) => {
  const b = e.target.closest("[data-shot]");
  if (!b) return;
  ui.shots.splice(+b.dataset.shot, 1);
  keepShots();
  renderShots();
  render();
});
const PAPER = { type: "image/jpeg" }; // the PDF is sent by email: as photos its pictures take a fifth of the room
// Pictures of the saved views, taken from the design as it is now.
function shotImages() {
  if (!ui.shots.length) return [];
  const imgs = ui.shots.map((s) => { const how = { doorsOpen: s.doorsOpen, selected: null, sketch: s.sketch }; return s.pose.whole ? scene.renderDesign(D(), "overview", how, undefined, PAPER) : scene.renderPose(D(), how, s.pose, undefined, PAPER); });
  scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch });
  return imgs;
}
function renderShots() {
  // "Add to PDF" is a Pro tool and is not shown on a phone (css/app.css: body.std #shotBtn, and #shotBtn at 720px)
  const canAdd = pro() && !matchMedia("(max-width: 720px)").matches;
  $("#shotsField").innerHTML = ui.shots.length
    ? `<span class="lbl">Views for your PDF</span><div class="shots">${shotImages().map((s, i) =>
        `<figure><img src="${s}" alt="View ${i + 1}"><button type="button" data-shot="${i}" title="Remove this view" aria-label="Remove view ${i + 1}">${ico("close")}</button></figure>`).join("")}</div><p class="tiny">An email can’t carry pictures by itself. To send these too, download the PDF and attach it.</p>`
    : `<span class="lbl">Views for your PDF</span><p class="tiny">Your PDF shows the closet from four angles.${canAdd ? " Tip: use “Add to PDF” under the 3D picture to add your own." : ""}</p>`;
}
// ---- save an image --------------------------------------------------------------------------
// The picture is framed right where it is: the panels go, and a frame stands over the 3D view, a square to begin with. What is
// in the frame is what the file will show. It can be turned, zoomed and moved in it, seen from another side or from inside,
// with its doors open or shut, in another shape, and saved as often as wanted. None of it changes the closet: when it is
// closed the view is back as it was. (The shapes and the frame's place: js/picture.js.)
const ANGLES = { whole: "Whole closet", front: "Front", inside: "Inside" };
const PIXELS = { square: [2000, 2000], tall: [1600, 2000], wide: [2400, 1600] }; // of the file; a phone's is three quarters of that
const frame = { on: false, shape: "square", from: "", was: null, busy: false };
const frameSay = (msg) => { $("#frameSay").textContent = msg; };
function openFrame() {
  if (scene === NO_SCENE) return toast(NO_3D);
  if (frame.on) return;
  const was = { view: scene.holdView(), doors: ui.doorsOpen, look: ui.look, measure: ui.measure, picked: [ui.selected, ui.selCorner, ui.selIsland], closet: encode(D()) };
  closeMenu(); closeFly(); hideTip(); hideToast(); unpick();
  if (ui.measure) setMeasure(false);
  Object.assign(frame, { on: true, shape: "square", from: ui.look ? "inside" : "", was });
  document.body.classList.add("framing");
  $("#frameUi").hidden = false;
  frameSay("");
  scene.setFramed(true);
  render();
  drawFrame();
  placeFrame(true);
  $("#frameSave").focus({ preventScroll: true });
}
function closeFrame() {
  if (!frame.on) return;
  const { view, doors, look, measure, picked, closet } = frame.was;
  frame.on = false;
  document.body.classList.remove("framing");
  $("#frameUi").hidden = true;
  scene.setFramed(false);
  if (ui.look !== look) { ui.look = look; scene.setLook(look); }
  ui.doorsOpen = doors;
  if (closet === encode(D())) [ui.selected, ui.selCorner, ui.selIsland] = picked;
  if (measure) setMeasure(true); else render(); // (and with it the panels' insets, fitStage)
  scene.backTo(view);
  renderTools(); // which buttons can be pressed depends on where one stands
  $("#imageBtn").focus({ preventScroll: true });
}
function drawFrame() {
  const seg = (k, on, words, attr, icon = "") => `<button type="button" class="seg${on ? " on" : ""}" ${attr}="${k}" aria-pressed="${on}">${icon}<span>${words}</span></button>`;
  keepFocus(() => {
    $("#frameShape").innerHTML = Object.entries(SHAPES).map(([k, s]) => seg(k, k === frame.shape, s.name, "data-fshape", ico(k))).join("");
    $("#frameFrom").innerHTML = Object.entries(ANGLES).map(([k, words]) => seg(k, k === frame.from, words, "data-ffrom")).join("");
  });
  $("#frameDoors span").textContent = ui.doorsOpen ? "Close doors" : "Open doors";
  $("#frameDoors").setAttribute("aria-pressed", ui.doorsOpen);
  $("#frameHint").textContent = ui.look ? (TOUCH ? "Drag to look around, + and − to step in or back" : "Drag to look around · scroll to step in or back")
    : TOUCH ? "Drag to turn, pinch to zoom, two fingers to move it" : "Drag to turn · scroll to zoom · Shift and drag to move it";
}
// The frame is as large as the bars above and below it leave room for, and the closet is fitted to it.
function placeFrame(instant = false) {
  const st = $("#stage"), W = st.clientWidth, H = st.clientHeight, top = $("#frameTop"), foot = $("#frameFoot");
  if (!W || !H) return;
  const f = frameIn(W, H, SHAPES[frame.shape].a, { t: top.offsetTop + top.offsetHeight + 12, b: H - foot.offsetTop + 12, side: PHONE.matches ? 12 : 28 });
  Object.assign($("#frameHole").style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
  scene.setInsets(around(f, W, H), { instant });
}
function frameLook(from) {
  frame.from = from;
  const inside = from === "inside";
  if (ui.look !== inside) { ui.look = inside; scene.setLook(inside); render(); }
  else if (inside) { scene.setLook(false, { forPicture: true }); scene.setLook(true); render(); } // back to the starting spot
  if (from === "whole") scene.setView("overview");
  if (from === "front") scene.lookFrom([0, 0.1, 1]);
  drawFrame();
}
function saveImage() {
  if (frame.busy) return;
  frame.busy = true;
  frameSay("Making your image…");
  $("#frameSave").setAttribute("aria-busy", "true");
  // after these words are on the screen: the picture takes the graphics card a moment
  setTimeout(() => requestAnimationFrame(async () => {
    const size = PIXELS[frame.shape].map((n) => (TOUCH ? n * 0.75 : n)), name = fileName(docItem()?.name);
    const url = frame.on && scene.snapshot({ size, most: TOUCH ? 24 : 48, type: "image/jpeg" });
    frame.busy = false;
    $("#frameSave").removeAttribute("aria-busy");
    if (!frame.on) return;
    if (!url) return frameSay("This browser can’t make the image.");
    const how = await handOver(url, name);
    frameSay(how === "shared" ? "Here is your image. Change the picture and save another, or close." : how === "put away" ? "" : `Saved as ${name}. Change the picture and save another, or close.`);
  }), 60);
}
// On an iPhone or iPad a downloaded file goes to Files; the share sheet has Save Image, which puts it with the photos.
const APPLE_TOUCH = /iPhone|iPad|iPod/.test(navigator.userAgent) || (MAC && navigator.maxTouchPoints > 1);
async function handOver(url, name) {
  if (IN_APP) { // the picture itself is shown, for the app's own menu to keep
    $("#keepSay").textContent = `The browser in this app can’t save files. ${TOUCH ? "Touch and hold the picture to save it, or take a screenshot." : "Right-click the picture to save it."}`;
    $("#keepImg").src = url;
    $("#keepDlg").showModal();
    return "put away";
  }
  if (APPLE_TOUCH && navigator.canShare) {
    try {
      const file = new File([await (await fetch(url)).blob()], name, { type: "image/jpeg" });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return "shared"; }
    } catch (e) { if (e.name === "AbortError") return "put away"; /* closed without saving; anything else: as a download */ }
  }
  download(url, name);
  return "saved";
}
$("#keepDlg").addEventListener("close", () => $("#keepImg").removeAttribute("src"));
$("#imageBtn").addEventListener("click", openFrame);
$("#frameUi").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "frameClose") return closeFrame();
  if (b.id === "frameSave") return saveImage();
  if (!frame.busy) frameSay("");
  if (b.dataset.fshape) { frame.shape = b.dataset.fshape; drawFrame(); return placeFrame(); }
  if (b.dataset.ffrom) return frameLook(b.dataset.ffrom);
  if (b.dataset.fzoom) return scene.zoomBy(b.dataset.fzoom === "in" ? 1.18 : 1 / 1.18);
  if (b.id === "frameDoors") { ui.doorsOpen = !ui.doorsOpen; render(); drawFrame(); }
});
new ResizeObserver(() => { if (frame.on) placeFrame(true); }).observe($("#stage"));
// The frame's keys: Escape closes it, the arrows turn the closet, + and - zoom. No other shortcut reaches the closet meanwhile.
document.addEventListener("keydown", (e) => {
  if (!frame.on || document.querySelector("dialog[open]")) return;
  const step = { ArrowLeft: [-0.09, 0], ArrowRight: [0.09, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
  if (e.key === "Escape") closeFrame();
  else if (step) scene.turnBy(...step);
  else if (e.key === "+" || e.key === "=") scene.zoomBy(1.18);
  else if (e.key === "-") scene.zoomBy(1 / 1.18);
  else { if (!["Tab", "Enter", " "].includes(e.key)) e.stopImmediatePropagation(); return; }
  e.preventDefault(); e.stopImmediatePropagation();
}, true);
$("#view3d").addEventListener("pointerdown", () => { if (frame.on && frame.from && !frame.busy) { frame.from = ui.look ? "inside" : ""; drawFrame(); } }); // turned by hand it is none of the angles any more

$("#summary").addEventListener("toggle", (e) => { const k = e.target.dataset?.keep; if (k) ui.open[k] = e.target.open; }, true);
$("#summary").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.id === "sumClose") { openCloset(false); $("#priceBtn").focus({ preventScroll: true }); }
  if (b.id === "sendBtn2") openSend();
  if (b.id === "shareBtn") {
    const url = `${location.origin}${location.pathname}#${encode(D())}`;
    record("share");
    const byHand = () => prompt("Copy this link", url); // the browser refused, or has no clipboard to copy to (an old one, or a page not on https)
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied"), byHand); else byHand();
  }
  if (b.id === "ownBtn") return backToOwn();
  if (b.id === "saveBtn") askName({});
  if (b.id === "renameBtn") askName({ id: ui.docId });
  if (b.id === "copyBtn") saveCopy();
  if (b.id === "libBtn2") openLib();
  if (b.id === "resetBtn") newDesign();
});
// Back to the closet that was put aside when a link opened. True when that is done.
function backToOwn() {
  const own = ownDesign();
  saveLib(); // read the list again: another tab may have changed the design that was put aside
  // It was one of the saved designs, if the kept copy is still that design: the one noted when
  // the link opened, or failing that a saved design with exactly that content.
  const asideId = asideItem(lib, own)?.id ?? null;
  // What is on screen is left like any other design first: a saved one keeps its own entry, and
  // one from a link that was changed joins My designs. Nothing is cleared if that can't be done.
  if (asideId ? !openDesign(asideId) : own && !leaveDesign()) return false;
  try { localStorage.removeItem(OWN_KEY); } catch { /* ignore */ }
  saveLib((l) => { l.aside = null; });
  if (own) ownHere = true; // from here on this page is on the customer's own closet
  if (asideId || !own) { render(); return true; }
  loadDesign(own, null);
  toast(`Your own design is back.${keptNote()}`);
  return true;
}
$("#sendBtn").addEventListener("click", openSend);
$("#summary").addEventListener("keydown", (e) => { if (e.key === "Escape" && ui.closet && !PHONE.matches) { e.stopPropagation(); openCloset(false); $("#priceBtn").focus({ preventScroll: true }); } });
$("#docbar").addEventListener("click", (e) => { const what = e.target.closest("[data-doc]")?.dataset.doc; if (what) askName(what === "rename" ? { id: ui.docId } : {}); });
$("#fixBtn").addEventListener("click", () => { openCloset(true); const box = $("#warnBox"); box?.scrollIntoView({ block: "start" }); box?.focus({ preventScroll: true }); }); // from the first one on, however many there are

// ---- send to Artisan ---------------------------------------------------------------------
// What is being sent: null for the design on screen, or the saved designs ticked in My designs.
let sending = null;
// The closet that is being sent, at the top of the window.
function sendCard() {
  const d = D(), n = lineItems(d).filter(isModuleLine).length, url = scene.thumbnail(d);
  if (url) scene.update(d, { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // the picture on screen is back
  return `<div class="send-one">${url ? `<img src="${url}" alt="">` : ""}<div><b>${esc(docItem()?.name || layoutName(d))}</b><span>${docItem() ? `${esc(layoutName(d))} · ` : ""}${n} cabinet${n === 1 ? "" : "s"} · ${esc(finishOf(d).name)}</span>${priced() ? `<em>${exact(totalPrice(d))}</em>` : seePrice()}</div></div>`;
}
function openSend(ids) {
  sending = null;
  if (Array.isArray(ids)) {
    syncDoc();
    const picked = cartOf(lib, ids);
    if (!picked.cards.length) return;
    if (!(picked.cards.length === 1 && picked.cards[0].id === ui.docId)) sending = picked; // just the open one: the usual window, with its views
  }
  if (!sending && !lineItems(D()).length) return toast("There is nothing to send yet. Add a cabinet to your closet first."); // from the top bar: that Send button is never greyed out
  fillSend();
  $("#shotsField").hidden = !!sending;
  if (!sending) renderShots();
  $("#sendLong").hidden = true;
  showAtTop("#sendDlg");
}
// What is being sent, at the top of the window. (Drawn again when a guest signs in from it.)
function fillSend() {
  const n = sending?.cards.length;
  const others = lib.items.length - (ui.docId ? 1 : 0);
  const issues = requestProblems(request()); // the same list the email carries
  const warn = issues.length ? `<div class="warn-box" role="alert"><b>${issues.length === 1 ? "There is a problem to fix" : `There are ${issues.length} problems to fix`}</b>
      ${issues.slice(0, 3).map((p) => `<p class="warn">${esc(p)}</p>`).join("")}${issues.length > 3 ? `<p class="tiny">…and ${issues.length - 3} more.</p>` : ""}
      <p class="tiny">You can still send it. Artisan will see ${issues.length === 1 ? "this problem" : "these problems"} in the email and help you sort ${issues.length === 1 ? "it" : "them"} out, and the price may change. Or go back and fix ${issues.length === 1 ? "it" : "them"} first.</p></div>` : "";
  $("#sendTitle").textContent = sending ? (n === 1 ? "Send this closet to Artisan" : `Send ${n} closets to Artisan`) : "Send your design to Artisan";
  $("#sendWhat").innerHTML = warn + (sending
    ? `<ul class="lines">${sending.cards.map((c) => `<li><span><b>${esc(c.name)}</b><i>${esc(c.layout)} · ${c.modules} cabinet${c.modules === 1 ? "" : "s"}</i></span>${priced() ? `<em>${exact(c.total)}</em>` : ""}</li>`).join("")}</ul>
       ${!priced() ? `<p class="send-total">${seePrice("See the price")}</p>` : n > 1 ? `<p class="send-total"><span>Together${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</span><b>${exactHtml(sending.total)}</b></p>` : ""}`
    : sendCard()) + (!sending && others > 0 && !$("#libDlg").open ? `<p class="tiny">Sending more than one closet? <button type="button" class="link" id="sendMore">Choose them in My designs</button></p>` : "");
  $("#printBtn").innerHTML = `${priced() ? "" : ico("lock")}Download PDF`;
}
$("#sendWhat").addEventListener("click", (e) => {
  if (e.target.id !== "sendMore") return;
  $("#sendDlg").close();
  if (ui.docId) cart.add(ui.docId);
  openLib();
});

// What is being sent, as js/request.js needs it to write the email.
const request = () => ({ design: D(), name: docItem()?.name || "", shots: ui.shots.length, sending, base: `${location.origin}${location.pathname}`, priced: priced() });

const typed = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
// A name of only spaces passes for filled in: the browser is told it isn't, and says so at the field.
function needName(field, words) {
  field.setCustomValidity(field.value.trim() ? "" : words);
  return field.reportValidity();
}
for (const f of ["#sendForm", "#nameForm"]) $(f).elements.name.addEventListener("input", (e) => e.target.setCustomValidity(""));
$("#sendForm").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!needName(e.target.elements.name, "Please type your name.")) return;
  const form = typed(e.target);
  const n = sending?.cards.length;
  // Some email apps cut a long link short. A long request goes in a shorter version (js/request.js);
  // one that is still too long is not handed to the email app at all: the window says so. The
  // statistics count it as sent only when the email app is opened with it.
  const { link, text, stats } = planRequest(form, request(), { to: SALES_EMAIL, max: mailtoMax(navigator.userAgent) });
  record(stats.kind, stats.data);
  if (!link) return sendTooLong(text);
  location.href = link;
  $("#sendDlg").close();
  if ($("#libDlg").open) $("#libDlg").close();
  // with no email app set up nothing opens, so the text can also be copied and sent by hand
  toast(`Your email app should open with ${n > 2 ? `all ${n} designs` : n === 2 ? "both designs" : "the design"}: press send there. Nothing opened? Copy the text and email it to ${SALES_EMAIL}.`, {
    label: "Copy the text",
    run: () => copyRequest(text, toast),
    scope: "change", // the text of this request: a later change makes it out of date
  });
});
// Put the whole request on the clipboard, and say how that went through `say`. The browser may
// refuse, and one with no clipboard to copy to (an old one, or a page not on https) can't at all.
function copyRequest(text, say) {
  const failed = () => say(`Couldn’t copy here. Use Download PDF and email it to ${SALES_EMAIL}.`);
  if (!navigator.clipboard) return failed();
  navigator.clipboard.writeText(text).then(() => say("Copied. Paste it into an email to Artisan."), failed);
}
// A request too long for an email link stays in the send window, with its whole text to copy
// and Download PDF right below. (The message at the bottom of the screen can't be reached
// while a window is open.) Changing the form puts the offer away: its text is the old one.
function sendTooLong(text) {
  const box = $("#sendLong");
  box.hidden = false;
  box.innerHTML = `<b>This request is too long for an email link</b>
    <p class="tiny">Your email app was not opened, because it could cut the request short. Copy the text and paste it into an email to ${SALES_EMAIL}, or use Download PDF and email that.</p>
    <button type="button" class="btn dark sm" id="sendCopy">Copy the text</button>
    <p class="tiny" id="sendCopied"></p>`;
  $("#sendCopy").addEventListener("click", () => copyRequest(text, (msg) => { $("#sendCopied").textContent = msg; }));
  $("#sendCopy").focus();
}
$("#sendForm").addEventListener("input", () => { $("#sendLong").hidden = true; });
$("#printBtn").addEventListener("click", () => {
  if (IN_APP) { // the phone's own browser can make it; the address it is opened with carries the closet
    const text = encode(sending?.cards.length === 1 ? sending.cards[0].design : D());
    try { sessionStorage.setItem("artisan-closet-made", text); } catch { /* private mode */ } // (loaded again right here, it is still their own: `mine`)
    history.replaceState(null, "", `#${text}`);
    return pdfSay(sending?.cards.length > 1 ? "The browser in this app can’t make a PDF. Send the closets to Artisan from here: the PDF isn’t needed for that." : "The browser in this app can’t make a PDF. From the app’s menu, open this page in Safari or Chrome. Your closet comes along: press Download PDF there.");
  }
  if (needAccount("pdf", () => $("#printBtn").click())) return;
  record("pdf", { closets: sending?.cards.length || 1 }); printSummary(typed($("#sendForm")));
});
document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

// The four pictures of a closet for its PDF: all of it, from above, and the two other views that show the most of its cabinets.
function viewsFor(d) {
  if (!isWalk(d) && !isCustom(d)) return ["overview", "front", "top", "cornerL"];
  // how much of each thing a view shows: nothing of what is cut away with a wall that is looked through
  const things = standing(d), names = Object.keys(VIEWS).filter((k) => !VIEWS[k].flat && VIEWS[k].dir && (isCustom(d) || !VIEWS[k].pdf)).concat("front", "left", "right");
  const shown = (k, on) => { const [x, , z] = VIEWS[k].dir, to = on.map((f) => (f.n[0] * x + f.n[1] * z) / Math.hypot(x, z)); return Math.min(...to) < -0.01 ? 0 : to.reduce((a, b) => a + b, 0) / to.length; };
  // the two that together show the most
  let best = ["cornerL", "cornerR"], most = 0;
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) {
    const all = things.reduce((s, { on, w }) => { const [p, q] = [shown(a, on), shown(b, on)]; return s + w * (Math.max(p, q) + 0.2 * Math.min(p, q)); }, 0);
    if (all > most + 0.01) { most = all; best = [a, b]; }
  }
  return ["overview", "top", ...best];
}
// Pictures of a closet from several angles, for its PDF. (The caller puts the open closet back in the 3D view.)
function autoViews(d, how) {
  const names = viewsFor(d);
  // renderDesign and not update: while Look around is on, update builds the room for standing inside (ceiling, front wall)
  const first = scene.renderDesign(d, names[0], how, undefined, PAPER);
  return [first, ...names.slice(1).map((n) => scene.renderView(n, undefined, PAPER))].map((src, i) => ({ src, name: names[i] === "overview" ? "3D view" : VIEWS[names[i]].name }));
}

// Who the drawings are for, on the first sheet: the contact details that were filled in and the
// notes. The PDF may be emailed instead of the email text (a request
// too long for an email link), so it carries what the email does.
const contactLine = (form) => {
  const who = [form.name, form.email, form.phone, form.zip && `ZIP ${form.zip}`].filter(Boolean);
  return `${who.length ? `<p>${who.map(esc).join(" · ")}</p>` : ""}
    ${form.notes ? `<p class="print-notes"><b>Notes:</b> ${esc(form.notes)}</p>` : ""}`;
};

// How many rows of a table fit on a sheet of paper (Letter or A4), with what stands above and below it.
const ROWS = 22;
const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) || 1 }, (_, i) => list.slice(i * n, (i + 1) * n));
// The parts to order, in two columns side by side.
const partsSheets = (parts, title) => chunk(parts, 2 * (ROWS + 4)).map((page, i) => ({ title: i ? `${title}, continued` : title, body: partsTables(page) }));
const partsTables = (parts) => {
  const half = Math.ceil(parts.length / 2);
  return `<div class="print-parts">${[parts.slice(0, half), parts.slice(half)].filter((l) => l.length).map((l) => `<table class="parts"><thead><tr><th>Part</th><th>Qty</th></tr></thead><tbody>${l.map((p) => `<tr><td>${esc(p.part)}</td><td>${p.qty}</td></tr>`).join("")}</tbody></table>`).join("")}</div>`;
};
const FINE = `<p class="fine">Designs are for planning. Artisan confirms all dimensions, parts and prices before ordering.</p>`;

// The pages for one closet. `open` is the design on screen, which also has the customer's own views and measurements.
// On its own it is drawn as it is on the screen (line drawing, doors open); with others, all of them alike.
function designSheets({ name, design: d, open }, form, many) {
  const views = [...(open ? shotImages().map((src, i) => ({ src, name: `Your view ${i + 1}` })) : []),
    ...autoViews(d, open && !sending ? { doorsOpen: ui.doorsOpen, selected: null, sketch: ui.sketch } : undefined)].filter((v) => v.src); // none where the browser has no 3D view
  const drawn = (html, key) => (open ? withMeasures(html, key) : html);
  const room = `${isCustom(d) ? roomText(d) : `${layoutName(d)} · ${roomText(d)}`} · ceiling ${fmtIn(d.ceiling)}`;
  const sheets = [];
  sheets.push({ title: "3D views", fit: (form.notes || "").split("\n").reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 80)), 0) <= 30, body: `
    ${contactLine(form)}
    ${views.length ? `<div class="print-shots multi">${views.map((v) => `<figure><img src="${v.src}" class="print-shot"><figcaption>${esc(v.name)}</figcaption></figure>`).join("")}</div>`
      : `<p class="fine">3D pictures could not be drawn in this browser. The floor plan and the wall drawings follow.</p>`}` });
  sheets.push({ title: "Floor plan", body: drawn(planHtml(d, null, { grid: open && ui.grid, clear: true, paper: true }), "plan") });
  for (const k of wallOrder(d)) sheets.push({ title: `${WALL_NAMES[k]} elevation`, body: drawn(wallSvg(d, k, null), `elev-${k}`) });
  const sides = islandViews(d);
  if (sides.length) sheets.push({ title: "Island elevation", body: sides.map((key) => drawn(islandSvg(d, key), `elev-island-${key}`)).join("") });
  // The cabinets with their prices, then the parts: a small closet's on one sheet, a large one's on as many as the lists
  // need, so that a sheet is a page and "Sheet 5 of 9" is true.
  const issues = problems(d), items = lineItems(d), parts = partsList(d);
  if (issues.length > 3) chunk(issues, 13).forEach((page, i) => sheets.push({ title: `To sort out${i ? ", continued" : ""}`, body: page.map((p) => `<p class="warn">${esc(p)}</p>`).join("") }));
  const alone = items.length + Math.ceil(parts.length / 2) + 2 * issues.length <= ROWS - 5;
  const pages = chunk(items, ROWS - (issues.length > 3 ? 0 : 2 * issues.length));
  pages.forEach((page, i) => sheets.push({ title: `${alone ? "Cabinets and parts" : "Cabinets and prices"}${i ? ", continued" : ""}`, body: `
  ${issues.length && issues.length <= 3 && !i ? `<h3>${issues.length === 1 ? "A problem" : "Problems"} to sort out</h3>${issues.map((p) => `<p class="warn">${esc(p)}</p>`).join("")}` : ""}
  ${i ? "" : `<p><b>Cabinet color:</b> ${esc(finishText(d))}</p>`}
  <table class="parts"><thead><tr><th>Closet code</th><th>Where</th><th>Description</th><th>MSRP</th></tr></thead><tbody>
  ${page.map((it) => `<tr><td>${it.code}</td><td>${esc(it.wall)}</td><td>${esc(it.name)}</td><td>${exact(it.price)}</td></tr>`).join("")}
  ${i < pages.length - 1 ? "" : `<tr class="tot"><td colspan="3">Estimated MSRP${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</td><td>${exact(totalPrice(d))}</td></tr>`}</tbody></table>
  ${i < pages.length - 1 ? "" : `${alone ? `<h3>Parts to order</h3>${partsTables(parts)}` : ""}
  <p class="print-link"><a href="${esc(designLink(request().base, d))}">Open this closet in the Closet Designer</a></p>${FINE}`}` }));
  if (!alone) sheets.push(...partsSheets(parts, "Parts to order"));
  return sheets.map((sh) => ({ ...sh, title: many && name ? `${name}: ${sh.title}` : sh.title, room }));
}

let making = 0; // which PDF is being made: closing the window, or asking again, gives up the one before
const pdfSay = (msg) => { $("#pdfSay").textContent = msg; };
// The pictures take a moment, a quarter of a second a closet: they are made one closet at a time, with a word on how far it is.
async function printSummary(form) {
  const run = ++making, date = new Date().toLocaleDateString();
  const docs = sending
    ? sending.cards.map((c) => (c.id === ui.docId ? { name: c.name, design: D(), open: true } : { name: c.name, design: c.design, open: false }))
    : [{ name: docItem()?.name || "", design: D(), open: true }];
  const many = docs.length > 1, every = docs.length === 2 ? "both closets" : `all ${docs.length} closets`;
  const sheets = [];
  if (many) {
    sheets.push({ title: `${docs.length} closets`, room: "One request to Artisan", body: `
    ${contactLine(form)}
    <table class="parts"><thead><tr><th>Closet</th><th>Layout</th><th>Cabinets</th><th>MSRP</th></tr></thead><tbody>
    ${sending.cards.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.layout)}</td><td>${c.modules}</td><td>${exact(c.total)}</td></tr>`).join("")}
    <tr class="tot"><td colspan="3">Estimated MSRP for ${every}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}</td><td>${exact(sending.total)}</td></tr></tbody></table>${FINE}` });
    sheets.push(...partsSheets(sending.parts, `Parts to order for ${every}`).map((sh) => ({ ...sh, room: "One request to Artisan" })));
  }
  for (const [i, doc] of docs.entries()) {
    pdfSay(many ? `Making your PDF: closet ${i + 1} of ${docs.length}…` : "Making your PDF…");
    await new Promise((next) => requestAnimationFrame(() => setTimeout(next)));
    if (run !== making) return;
    sheets.push(...designSheets(doc, many ? {} : form, many || !!(sending && doc.name)));
    scene.update(D(), { doorsOpen: ui.doorsOpen, selected: shownSel(), sketch: ui.sketch }); // the open design goes back on screen
  }
  document.querySelector("#printFrame")?.remove();
  const fontCss = document.querySelector('link[rel="stylesheet"][href*="fonts.googleapis.com"]')?.href; // a frame doesn't share the page's fonts
  const frame = document.createElement("iframe");
  frame.id = "printFrame";
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
  frame.tabIndex = -1; frame.setAttribute("aria-hidden", "true"); // it is for the printer: nobody should come upon it with the keyboard or a screen reader
  frame.srcdoc = `<!doctype html><html><head><title>Artisan closet design${many ? "s" : ""}${form.name ? " · " + esc(form.name) : ""}</title>
  <link rel="stylesheet" href="${document.querySelector('link[href*="css/app.css"]')?.href || new URL("css/app.css", location.href)}"></head><body class="print">
  ${sheets.map((sh, i) => `<section class="sheet${sh.fit ? " fit" : ""}">
    <header class="print-head"><div class="brand">artisan<span>.</span></div><div><b>${esc(sh.title)}</b><br>${esc(sh.room)}</div></header>
    <div class="sheet-body">${sh.body}</div>
    <footer class="tblock"><span><b>Artisan Cabinets</b> · ${!many && docs[0].name ? `${esc(docs[0].name)}` : `Closet design${many ? "s" : ""}`}${form.name ? ` for ${esc(form.name)}` : ""}</span><span>${date}</span><span>Inches · not to scale</span><span>Sheet ${i + 1} of ${sheets.length}</span></footer>
  </section>`).join("")}
  </body></html>`;
  frame.onload = () => {
    const doc = frame.contentDocument;
    if (!doc) return; // the frame was replaced by a newer one
    const print = () => setTimeout(() => {
      if (run !== making) return;
      pdfSay("Choose “Save as PDF” in the print window."); // in the window it is pressed in: a message behind that can't be read
      frame.contentWindow?.print();
    }, 300);
    if (!fontCss) return print();
    // Give the frame the page's font stylesheet, then print once Inter is in for the words on the
    // sheets, or after 3 s without it. Added after the frame has loaded, so a slow font server can't hold the load up.
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = fontCss;
    const fonts = new Promise((ok, fail) => { link.onload = ok; link.onerror = fail; })
      .then(() => Promise.all(["400", "500", "600", "700"].map((w) => doc.fonts.load(`${w} 14px Inter`, doc.body.textContent))));
    doc.head.append(link);
    Promise.race([fonts, new Promise((done) => setTimeout(done, 3000))]).then(print, print);
  };
  document.body.appendChild(frame);
}
$("#sendDlg").addEventListener("close", () => { making++; pdfSay(""); $("#printFrame")?.remove(); });

function download(url, name) {
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
}
let toastTimer;
let toastSeq = 0;     // messages shown so far: a change's offer can tell whether the change said something after it
let toastOn = null;   // the message on screen when it has a button: { scope, at } (rule 2)
let toastBack = null; // where the keyboard was before it went into the message: [element, its signature]
let lastSaid = { msg: "", button: false, turn: 0 }; // the message shown last, whether it had a button (or stays), and in which task
// Which task the page is running (a click, a typed value): a message shown in the same one as a
// change was said by that change's handler, even when it said it before commit().
let turn = 0, turnOn = false;
const turnNow = () => { if (!turnOn) { turnOn = true; queueMicrotask(() => { turnOn = false; turn++; }); } return turn; };
// ONE RULE FOR MESSAGES. A short message at the bottom of the picture, one at a time.
// 1. It never hides controls for long. A message without a button goes after 3.8 s. Every message
//    is placed over the picture, clear of the controls that stay on screen there (the tool bar of
//    the 3D view, the drawings' zoom buttons, the options panel), and below the top bar; it moves
//    when they do (placeToast, messageBand/messageBottom in js/messages.js). On a phone, where it
//    lies across the page, it keeps clear of the options sheet, and a message that stays gets room
//    at the end of the page, so that whatever it lies on can be scrolled clear of it. Where there is
//    no clear place (an options panel that fills the picture), a message that stays waits out of
//    sight until there is one again; a plain one shows where it covers least, for its 3.8 s.
// 2. A button belongs to a moment (`scope` in `action`) and never acts on another one:
//    "change" (an Undo of one change, the text of one request, "Sign out without it") is put away
//    at the next change to the design or to My designs, when another design opens, or at sign-in
//    or sign-out; "design" (Keep the original) while that design is open and that person signed
//    in. A button pressed after its moment changes nothing and says so (overtaken()).
// 3. News that must not be missed (STAY for `action`: no button of its own, only Close) stays until
//    it is closed, and is put away when the person changes. Not on a timer that pauses under the
//    pointer or the keyboard: a screen reader reads it from the live region at once, but someone
//    reaching its button by keyboard needs 10 to 108 Tab presses from Send (review CD-13), and a
//    reader in browse mode moves neither the pointer nor the keyboard, so no pause would cover them.
//    Rule 1 keeps it off the controls instead. Messages with a button stay until closed for the
//    same reason, within their moment.
// 4. Escape closes one thing at a time: the message only when nothing in ESCAPE_FIRST is open.
// 5. After its button or Close is pressed, or Escape, the keyboard goes back to where it was
//    before it went into the message (or stays where it is, if it was not in the message).
// 6. Each message is said once, through the live region (announce()); the bar itself is not a
//    live region, and its words are hidden from screen readers unless it has buttons to reach.
//    A message that repeats words said a moment ago (a warning the offer begins with) names them
//    in `action.heard`, and only the rest is read out.
// What the designer has to say as it opens waits until it can be read (tellOpening, further down).
const momentNow = () => ({ person: owner, design: `${opened}|${ui.docId}`, change: changes });
// A change to the design or to My designs, another design, or another person: a message whose
// moment has passed is put away (rule 2).
function momentPassed() {
  changes++;
  if (toastOn && overtaken(toastOn.scope, toastOn.at, momentNow())) hideToast();
}
// Why something could not be done. The next change that goes through takes it away again (commit).
function refuse(msg) { toast(msg); refusal = toastSeq; warnedOf = ""; }
function toast(msg, action) {
  const t = $("#toast");
  const inside = t.contains(document.activeElement); // the keyboard is on the message this one replaces
  toastSeq++;
  // An offer to keep the original that another message takes the place of, unanswered, is made
  // again at the next change (as when My designs was full): it is offered once, not lost.
  if (toastOn?.keep && !action?.keep && toastOn.doc === ui.docId && !kept) kept = toastOn.keep;
  lastSaid = { msg, button: !!action, turn: turnNow() };
  t.replaceChildren(msg);
  const scope = action?.scope || null, at = momentNow();
  if (action) {
    const button = (label, run) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "toast-act";
      b.textContent = label;
      b.addEventListener("click", () => {
        const over = overtaken(scope, at, momentNow());
        hideToast();
        if (over) return run && toast(scope === "design" ? "That design is no longer open, so nothing was changed." : "That was about an earlier step, so nothing was changed.");
        run?.();
      });
      t.append(" ", b);
      return b;
    };
    if (action.label) button(action.label, action.run);
    button("Close").setAttribute("aria-label", "Close this message");
  }
  toastOn = action ? { scope, at, keep: action.keep, doc: ui.docId } : null;
  t.toggleAttribute("aria-hidden", !action); // its words are read out by announce(); a button must be reachable
  t.hidden = false;
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(hideToast, 3800);
  const where = placeToast();
  // (`heard`: the start of `msg` that was said a moment ago, in a message this one takes over: not said twice)
  const say = action?.heard && msg.startsWith(action.heard) ? msg.slice(action.heard.length).trim() : msg;
  announce(!action?.label ? say : where === "waits" ? `${say} ${action.label}: the button comes on screen when the options are closed.` : `${say} ${action.label}: the button is at the ${where} of the screen.`);
  if (inside) giveBack();
}
function hideToast() {
  const t = $("#toast");
  const inside = t.contains(document.activeElement);
  clearTimeout(toastTimer);
  t.hidden = true;
  toastOn = null;
  roomBelow(0);
  if (inside) giveBack();
  sayOpening();
}
// Rule 5. The control itself, or one drawn again in its place since (a redraw replaces the panels' HTML).
function giveBack() {
  const [el, sig] = toastBack || [];
  toastBack = null;
  const ok = (x) => x?.isConnected && !x.closest("[inert], [hidden], #toast") && canFocus(x);
  const to = ok(el) ? el : sig ? [...document.querySelectorAll(el.tagName)].find((x) => ok(x) && focusSig(x) === sig) : null;
  to?.focus({ preventScroll: true });
}
$("#toast").addEventListener("focusin", (e) => {
  const from = e.relatedTarget;
  if (!e.currentTarget.contains(from)) toastBack = from ? [from, focusSig(from)] : null;
});
// Rule 1. Returns "bottom" or "top" (which half of the screen it is in) or "waits", for the words read out.
function placeToast() {
  const t = $("#toast");
  if (t.hidden) return "bottom";
  const vw = document.documentElement.clientWidth, vh = innerHeight;
  const shown = (sel) => [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length && !el.closest("[hidden]")).map((el) => el.getBoundingClientRect());
  const stage = shown("#overlay")[0] || null, fly = shown("#fly"); // the part of the picture between the cards
  const band = messageBand(vw, stage, fly);
  t.style.left = `${band.left}px`;
  t.style.right = `${vw - band.right}px`;
  const r = t.getBoundingClientRect();
  // Over the picture the message keeps to the picture, which stays where it is; in one column the
  // tools are at the top of the page, so there only the options sheet and the price bar are in the way.
  const { bottom, clear } = messageBottom({
    vh, h: r.height, left: r.left, right: r.right,
    avoid: band.picture ? [...shown(".dock, .stage-tabs, .cams, .picked, .fix-chip"), ...fly] : [...shown(".buy"), ...fly],
    ceiling: Math.max(0, shown(".top")[0]?.bottom ?? 0),
    start: band.picture ? Math.max(20, Math.round(vh - Math.min(stage.bottom, vh) + 20)) : 20,
  });
  t.style.bottom = `${bottom}px`;
  // Nowhere clear (an options panel that fills the picture, a phone's tall options sheet): a message
  // that stays waits out of sight until there is room again (it was read out when it came); one
  // without a button is shown where it covers least, for its 3.8 s (a refused Add must be seen).
  const waits = !clear && !!toastOn;
  if (waits && t.contains(document.activeElement)) giveBack();
  t.classList.toggle("toast-waits", waits);
  roomBelow(toastOn && !waits && !band.picture ? bottom + r.height + 8 : 0); // (over the picture it lies on no page content)
  return waits ? "waits" : vh - bottom - r.height / 2 >= vh / 2 ? "bottom" : "top";
}
// Room at the end of a page that scrolls, as tall as the part of the window a message that stays
// covers, so that the last controls can be scrolled up clear of it (rule 1).
function roomBelow(px) {
  let el = $("#toastRoom");
  if (!px || (!el && document.documentElement.scrollHeight <= innerHeight)) return el?.remove();
  if (!el) {
    el = document.createElement("div");
    el.id = "toastRoom";
    el.setAttribute("aria-hidden", "true");
    $("#toast").before(el);
  }
  el.style.height = `${px}px`;
}
// The things it keeps clear of move, appear and go: it is placed again, once a frame at most.
let placing = 0;
const placeAgain = () => { if (!placing && !$("#toast").hidden) placing = requestAnimationFrame(() => { placing = 0; placeToast(); }); };
addEventListener("resize", placeAgain);
addEventListener("scroll", placeAgain, { capture: true, passive: true });
new MutationObserver(placeAgain).observe($("#overlay"), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
new MutationObserver(placeAgain).observe($("#summary"), { attributes: true, attributeFilter: ["hidden"] }); // the price card takes its part of the picture
new MutationObserver(placeAgain).observe($("#fly"), { childList: true, attributes: true, attributeFilter: ["hidden", "style"] });
// Escape puts a message with a button away, unless Escape has something else to close first:
// a window, the cabinet menu, the options panel, a tip, the tour, the account menu or the
// measuring tool. (Asked on the way down, before the handlers that close those have run.)
document.addEventListener("keydown", (e) => {
  const t = $("#toast");
  if (e.key !== "Escape" || t.hidden || !t.querySelector(".toast-act")) return;
  if (!ui.measure && !$(ESCAPE_FIRST)) hideToast();
}, true);

// ---- Standard and Pro, the welcome, the guided start and the tour ------------------------
function showMode() {
  document.body.classList.toggle("std", !pro());
  document.body.classList.toggle("pro-soon", !proOpen);
  document.querySelectorAll(".mode-switch [data-mode]").forEach((b) => {
    const on = b.dataset.mode === (ui.mode || "standard");
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
  });
}
function setMode(mode) {
  ui.mode = mode;
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* private mode: for this visit */ }
  if (!pro()) {
    // the Pro-only tools switch off with it, and the picture is the opening view again
    if (ui.look) { ui.look = false; scene.setLook(false); }
    if (scene.viewName !== "overview" || scene.flat) scene.setView("overview"); // Standard has no camera buttons to come back with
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
  if (b.dataset.mode === "pro" && !proOpen) return toast(PRO_SOON);
  setMode(b.dataset.mode);
  toast(pro() ? "Pro mode: every tool is showing." : "Standard mode: the simpler set of tools. Your closet hasn’t changed.");
});
if (proOpen) document.querySelectorAll('[data-mode="pro"]').forEach((b) => { b.textContent = "Pro"; b.removeAttribute("aria-disabled"); });
let tourTab = null, tourTop = 0; // the part of the panel that was open when the tour began, and how far down it was
initOnboard({
  // a stop of the tour may point into a part of the panel that is not on show; afterwards the part that was open is back
  show: (at) => {
    if (!at) { if (tourTab) { openTab(tourTab); $("#panel").scrollTop = tourTop; } tourTab = null; return; }
    if (!tourTab) { tourTab = tabNow(); tourTop = $("#panel").scrollTop; }
    if (at.startsWith("#panel") && tabNow() !== "cabinets") openTab("cabinets");
  },
  pro: () => setMode("pro"),
  standard: () => setMode("standard"),
  settle: () => { if (!ui.mode) setMode("standard"); if (!$("dialog[open]")) scene.unveil(); },
  now: () => ({ pro: pro(), proOpen, priced: priced(), walls: walls().length }),
  build(design, first) {
    if (!leaveDesign()) return;
    loadDesign(design, null);
    ui.wall = walls()[0];
    if (first) setMode("standard"); else render();
    // said when the tour closes: the tour covers the bottom of the screen, and this may be the only
    // word on where the closet they were working on went
    // (with anything else the designer had to say as it opened, which waits for it: tellOpening)
    const said = `${lineItems(design).length ? "Here’s a closet to start from. Change anything you like." : "No cabinet fits with the entry door swinging in. Change the door under “Windows and doors”, then add cabinets."}${keptNote()}`;
    if (!first) return toast(said); // someone who has been here before knows their way around
    openingHeld = true;
    setTimeout(() => startTour(() => { openingHeld = false; tellOpening(said); }), 350);
  },
  draw() {
    // with nothing of theirs on the screen, straight on to an empty room: without a drawing there are the shapes to pick from
    if (!ui.docId && !unsavedWork() && !viaLink) return emptyRoom() && openDraw();
    openDraw(true);
  },
});
showMode();
dressUp(document);

// What the designer has to say as it opens (no 3D view, a shared design, a damaged link, a kept
// closet, the guided start's word when its tour closes) is said once it can be read and heard:
// after the sign-in screen, the welcome and the guided start's windows and the tour, as one
// message (openingWords in js/messages.js), so that no part of it covers or replaces another.
// (Under the sign-in screen or a window it would be greyed out or hidden, and a screen reader
// does not read the page behind an open window either.)
const opening = [];
let openingHeld = false; // the guided start has built a closet and its tour is about to start
let openingReady = false; // greet() has run: the welcome, if it comes, is up first
function tellOpening(text, stay = false, act = null) {
  opening.push({ text, stay, act });
  sayOpening();
}
function sayOpening() {
  if (!opening.length || !openingReady || openingHeld || $(".signin-gate") || $("dialog[open]") || !$("#tour").hidden) return;
  if (!$("#toast").hidden && !toastOn) return; // what the last step said (a refused guided start, say) is read first: hideToast() comes back here
  const words = openingWords(opening.splice(0));
  if (words) toast(words.text, words.act || (words.stay ? STAY : undefined));
}
// A window has closed: what waits is said, unless a tour follows. (The welcome starts its tour 50 ms
// after it closes; the wait is longer than that.) The tour closing says it too.
document.addEventListener("close", () => setTimeout(sayOpening, 300), true);
new MutationObserver(() => sayOpening()).observe($("#tour"), { attributes: true, attributeFilter: ["hidden"] });

lastGood = snap();
remember();
render();
if (mine && fromHash) { dropLink(); autosave(); }
// A link is on screen. The closet put aside may be one of the saved designs: note which, so that
// going back opens that one and adds no copy of it (found by what it is, like the design on
// screen). And a second closet that needed a home (`extra`, at the top) joins My designs now.
// (Only when there is something to note: a page that merely shows a link leaves the list alone.)
let filed = null;
if (fromHash && (keptAside || lib.aside)) saveLib((l) => {
  if (extra) filed = itemFor(l, extra, true) || addDesign(l, extra, suggestName(l, extra));
  l.aside = itemFor(l, ownDesign(), true)?.id ?? null;
});
// (Said once it is known who is here: not behind the front screen, which someone else may sign in at.)
let keptTold = false;
function tellKept() {
  if (keptTold) return;
  keptTold = true;
  if (keptAside) tellOpening(`${viaLink ? "This closet came with the link you opened. Your own is kept." : "Your own design is kept."}${filed ? filedNote(filed.name) : ""}`, !!filed, OWN_AGAIN);
  if (filedHere && lib.items.some((it) => it.name === filedHere)) tellOpening(filedNote(filedHere).trim(), true);
}
if (owner || isGuest()) tellKept();
if (noKeep) tellOpening("This browser couldn’t put your own closet aside (its storage is full or switched off), so the shared design was not opened. Your closet is still here. Delete a design to make room, then open the link again.", true);
if (noRoom) tellOpening(`My designs is full (${MAX_DESIGNS}), so the shared design was not opened: the closet you were working on would have had no place to go. Delete a design to make room, then open the link again.`, true);
if (scene === NO_SCENE) tellOpening(NO_3D);
recordVisit(); // statistics: one visit per browser session, nothing about who
// The front screen (js/auth.js, demo): sign in, or go on as a guest.
// First visit: after it the welcome. Not over someone's shared link.
// A link that could not be read says so once the designer is on show, in place of the welcome:
// otherwise the closet on screen is taken for the one that was sent.
let greeted = false;
const greet = () => {
  if (badLink && !greeted) tellOpening(BAD_LINK, true);
  else if (!welcomed() && !link && !ownWork(saved)) showWelcome(); // (someone who came by a link the first time and worked on it has a closet here: they are back to go on with it)
  if (!$("dialog[open]")) scene.unveil();
  greeted = openingReady = true;
  sayOpening();
};
initAuth({
  guests: true,
  gate: wants === "price" ? { once: true, title: NEEDS.price[0], text: "The closet you picked is open behind this card. Its total and the price of every cabinet show as soon as you’re in." } : {},
  onUser: (u, how) => {
    if (!u) { closeFrame(); for (const dlg of document.querySelectorAll("dialog[open]")) dlg.close(); } // signed out in another tab: no window of theirs stays open under the front screen
    switchOwner(u, how);
    if (u && !how.guest) greet();
  },
  onGuest: () => { tellKept(); greet(); },
  onDesigns: openLib,
  beforeSignOut,
});
// A design link opened in this very tab (pasted into the address, or the browser's Back button)
// changes only the part after "#", and the browser does not load the page again by itself. Loading
// it again is the safe way to open it: the start-up lines at the top then put aside or file
// whatever is on screen, exactly as for a link opened in a new tab. Every accepted change is
// already stored by then, so nothing is lost on the way. The one case where that is not true is
// a browser that isn't keeping anything: there the page is all there is, so it is left alone.
window.addEventListener("hashchange", () => {
  const text = location.hash.slice(1);
  const design = text.length > 1 ? decodeLink(text) : null;
  if (design) {
    if (sameWork(design, D())) return; // it is the closet on screen already
    if (unkept || memLib) return toast("This browser isn’t keeping your work, so opening the link here would lose what is on screen. Open the link in a new tab instead.", STAY);
    // Another tab may have stored its own closet since this one's last change: then the closet on
    // screen is nowhere else, and the page that starts would put the other tab's closet aside in
    // its place. It joins My designs first (as when leaving it for another design), and the page
    // that starts says where it went; the other tab's closet is left where it is.
    let stored = null;
    try { stored = localStorage.getItem(STORE_KEY); } catch { /* checked by unkept above */ }
    if (unsavedWork() && !(stored && sameWork(decode(stored), D()))) {
      if (!leaveDesign()) return;
      if (memLib) return toast("This browser isn’t keeping your work, so opening the link here would lose what is on screen. Open the link in a new tab instead.", STAY);
      try { sessionStorage.setItem(FILED_KEY, keptName); } catch { /* the page that starts can't say it: it is in My designs all the same */ }
    }
    return location.reload();
  }
  if (location.hash.length > 40) return toast(BAD_LINK, STAY);
  // A jump within the page ("Skip to the room settings") took the shared link's place in the
  // address. Until the first change that link is what a reload must show, so it is put back.
  // (With nothing after the "#" it is the browser's Back, to the address from before the link: their own closet.)
  if (linkIn && !location.hash) return location.reload();
  if (linkIn) history.replaceState(null, "", location.pathname + linkText);
});
// Another tab took the closet put aside back (or put one aside): "Back to my own design" is offered
// only while there is one to go back to. (Drawn again only when the button has to come or go.)
window.addEventListener("storage", (e) => {
  if (e.key !== OWN_KEY && e.key !== null) return;
  if (!ownHere && ownBack() !== !!$("#ownBtn")) render();
});
if (signedIn() || isGuest()) greet();
if (wants === "price" && isGuest()) askForPrice();
