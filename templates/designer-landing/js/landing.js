// Landing page behaviour. The page plays the designer: every drawing, part and price shown here
// is computed by the designer's own modules (js/demo.js builds the designs with js/design.js).
// Scroll position comes from the scrollcraft engine (vendor/scrollcraft), which is not edited:
// it reports how far through each section the reader is, and this file turns that into state.
import { fitWall, yourWall, ledger, buildSteps, MIN_WALL, MAX_WALL, MIN_YOURS, MAX_YOURS } from "./demo.js";
import { wallSvg } from "./elevation.js";
import { planHtml } from "./plan.js";
import { decode, encode } from "./design.js";
import { PRICES_ARE_SAMPLE } from "./pricing.js";
import { fmtIn } from "./units.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js");

const engine = window.ScrollCraft ? window.ScrollCraft.mount(document.body) : null;
const progress = (id) => engine?.acts.find((a) => a.el.id === id)?.p ?? 0;

// ---- shared pieces --------------------------------------------------------------------------
// The price card and storage block, the same ones the designer shows.
function ledgerHtml(l, { lines = 4 } = {}) {
  const st = l.storage, ft = (n) => `${+(n / 12).toFixed(1)} ft`;
  const holds = [
    st.rods && ["Hanging", ft(st.hangIn), `${st.rods} rod${st.rods === 1 ? "" : "s"}`],
    st.shelves && ["Shelves", st.shelves, `${ft(st.shelfIn)} of shelf`],
    st.drawers && ["Drawers", st.drawers, ""],
    st.shoePairs && ["Shoes", `about ${st.shoePairs} pairs`, `${st.shoeShelves} slanted shelves`],
  ].filter(Boolean);
  const shown = l.items.slice(0, lines), rest = l.items.length - shown.length;
  return `<div class="total-card"><span>Estimated MSRP</span><b data-total>${money(l.total)}</b>
      ${PRICES_ARE_SAMPLE ? `<small class="sample">Sample prices for the demo. Final pricing confirmed by Artisan.</small>` : ""}</div>
    ${holds.length ? `<h3>Storage</h3><dl class="storage">${holds.map(([k, v, note]) => `<div><dt>${k}</dt><dd>${v}${note ? ` <small>${note}</small>` : ""}</dd></div>`).join("")}</dl>` : ""}
    <h3>Your closet <small>${l.cabinets} module${l.cabinets === 1 ? "" : "s"}</small></h3>
    <ul class="lines">${shown.map((it) => `<li><span><b>${esc(it.code)}</b><i>${esc(it.name)}</i></span><em>${money(it.price)}</em></li>`).join("") || `<li class="empty">Nothing added yet.</li>`}</ul>
    ${rest > 0 ? `<p class="more">and ${rest} more</p>` : ""}`;
}
// A front drawing of the back wall. `frame` keeps the picture the same scale as a wider wall would
// need, so a growing wall grows on the page instead of the drawing shrinking to fit.
function drawWall(el, design, frame) {
  el.innerHTML = wallSvg(design, "back", null, { heights: "selected" });
  const svg = $("svg", el);
  if (frame && svg) {
    const vb = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const grow = frame - design.walls.back.width;
    if (grow > 0) { vb[2] += grow; svg.setAttribute("viewBox", vb.join(" ")); $(".floor", svg)?.setAttribute("x2", vb[0] + vb[2]); }
    svg.setAttribute("preserveAspectRatio", "xMinYMax meet"); // stand on the bottom edge, just above the handle
  }
  svg?.setAttribute("aria-hidden", "true");
}
// The live total in the top bar follows whichever closet is on screen.
const totals = {};
let shownTotal = null, tween = null;
function setBarTotal(value) {
  const el = $("#lpTotal");
  if (value === shownTotal) return;
  const from = shownTotal ?? value;
  shownTotal = value;
  cancelAnimationFrame(tween);
  if (calm || from === value) { el.textContent = money(value); return; }
  const t0 = performance.now();
  const step = (now) => {
    const t = clamp01((now - t0) / 320), e = 1 - Math.pow(1 - t, 3);
    el.textContent = money(from + (value - from) * e);
    if (t < 1) tween = requestAnimationFrame(step);
  };
  tween = requestAnimationFrame(step);
}

// ---- 1 · open: the finished closet, and the two picture buttons ------------------------------
const openWin = $(".win--open");
const heroHash = $(".guide-acts .lp-link")?.getAttribute("href").split("#")[1];
const hero = heroHash && decode(heroHash);
if (hero) {
  const l = ledger({ ...hero });
  // the page ships with these numbers written in; draw them from the design so they can't drift
  const side = $("#openLedger");
  side.innerHTML = ledgerHtml({ ...l, items: l.items.map((it) => ({ ...it, name: `${it.wall} · ${it.name}` })) }, { lines: 5 });
  totals.open = l.total;
}
$(".view-tabs")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pic]");
  if (!b) return;
  openWin.dataset.pic = b.dataset.pic; // from now on the buttons decide, not the scroll
  syncPicTabs(b.dataset.pic);
});
function syncPicTabs(which) {
  document.querySelectorAll("[data-pic]").forEach((b) => { const on = b.dataset.pic === which; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
}

// ---- 3 · build: one wall, one cabinet at a time ----------------------------------------------
const steps = buildSteps();
const STEP_AT = [0, 0.13, 0.27, 0.41, 0.55, 0.78]; // the cabinet that doesn't fit holds longest
const log = $("#buildLog");
log.innerHTML = steps.map((s) => `<li class="${s.tone}"><b>${esc(s.title)}</b><span>${esc(s.note)}</span></li>`).join("");
let buildAt = -1;
function showBuild(i) {
  if (i === buildAt) return;
  buildAt = i;
  const s = steps[i];
  drawWall($("#buildDraw"), s.design);
  $("#buildDraw").setAttribute("aria-label", `Front drawing. ${s.title}. ${s.note}`);
  [...log.children].forEach((li, n) => {
    li.classList.toggle("now", n === i);
    li.classList.toggle("later", n > i);
    li.classList.toggle("struck", steps[n].tone === "bad" && i > n); // the one that didn't fit, once it's replaced
    li.toggleAttribute("aria-hidden", n > i);
  });
  // the rejected cabinet is never in the order: the ledger shows what was actually placed
  const placed = s.tone === "bad" ? steps[i - 1].design : s.design;
  const l = ledger(placed);
  $("#buildLedger").innerHTML = ledgerHtml(l, { lines: 4 });
  totals.build = l.total;
}

// ---- 5 · refit: stretch the wall --------------------------------------------------------------
const range = $("#wallRange"), out = $("#wallOut"), crownBox = $("#refitCrown");
range.min = MIN_WALL; range.max = MAX_WALL;
const SCROLL_FROM = 72, SCROLL_TO = 144; // the widths the scroll plays through: 6 ft to the 12 ft wall the next section shows
let refitW = null, refitCrown = null, byHand = false;
const refitEl = $("#refit");
function showRefit(w) {
  const crown = crownBox.checked ? "flat" : null;
  if (w === refitW && crown === refitCrown) return;
  refitW = w; refitCrown = crown;
  const d = fitWall(w, { crown });
  const l = ledger(d);
  drawWall($("#refitDraw"), d, MAX_WALL);
  range.value = w;
  const feet = fmtIn(w);
  out.textContent = feet;
  range.setAttribute("aria-valuetext", `${feet}: ${l.cabinets} cabinets, ${money(l.total)}`);
  const filler = l.fillers.length ? ` and ${l.fillers.length === 1 ? `a ${l.fillers[0]}" filler strip` : `two filler strips, ${l.fillers.join('" and ')}"`}` : "";
  $("#refitNote").textContent = `${l.cabinets} cabinets${filler} fill ${feet.replace(/ \(.*/, "")} exactly.`;
  $("#refitDraw").setAttribute("aria-label", `Front drawing of a ${w} inch wall. ${l.words}`);
  $("#refitLedger").innerHTML = ledgerHtml(l, { lines: 6 });
  totals.refit = l.total;
  alignHandle();
}
// Put the slider under the drawing at the drawing's own scale, so its knob sits below the wall's right edge.
const KNOB = 30;
function alignHandle() {
  const svg = $("#refitDraw svg"), m = svg?.getScreenCTM();
  if (!m) return;
  const box = range.parentElement.getBoundingClientRect(), pad = parseFloat(getComputedStyle(range.parentElement).paddingLeft);
  const x = (inches) => m.a * inches + m.e - box.left - pad;
  range.style.marginLeft = `${x(MIN_WALL) - KNOB / 2}px`;
  range.style.width = `${x(MAX_WALL) - x(MIN_WALL) + KNOB}px`;
}
addEventListener("resize", alignHandle);
range.addEventListener("input", () => { byHand = true; showRefit(+range.value); });
crownBox.addEventListener("change", () => showRefit(refitW ?? 96));

// ---- 6 · room: the 12 ft wall as a drawing, a plan and a room -------------------------------------
const wall12 = fitWall(144, { crown: "flat" });
drawWall($("#roomFront"), wall12);
$("#roomPlan").innerHTML = planHtml(wall12, null, { grid: false, clear: false });
$("#roomPlan svg")?.setAttribute("aria-hidden", "true");
totals.room = ledger(wall12).total;
const roomFig = $("#roomFig");
document.querySelector(".room-copy .stage-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-roomview]");
  if (!b) return;
  roomFig.dataset.view = b.dataset.roomview;
  const layer = $(".room-3d");
  if (b.dataset.roomview === "3d") layer.style.clipPath = "none"; // asked for by name: show all of it
  document.querySelectorAll("[data-roomview]").forEach((x) => { const on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-pressed", on); });
});

// ---- 7 · your wall: a field, and the designer opens with that wall filled ------------------------
const form = $("#yours"), field = $("#yourWidth"), status = $("#yourStatus");
field.min = MIN_YOURS; field.max = MAX_YOURS;
let yours = null;
function showYours() {
  // what is said here is what Start designing opens: the same yourWall() for both
  yours = yourWall(field.value); // an empty field reads as 0: no wall
  status.classList.toggle("bad", !yours);
  if (!yours) { status.textContent = `Type a width between ${MIN_YOURS} and ${MAX_YOURS} inches. For anything else, start in the designer.`; return; }
  const l = ledger(yours);
  drawWall($("#yourDraw"), yours);
  const filler = l.fillers.length ? `, ${l.fillers.length} filler strip${l.fillers.length === 1 ? "" : "s"}` : "";
  status.textContent = `${fmtIn(yours.walls.back.width)}: ${l.cabinets} cabinet${l.cabinets === 1 ? "" : "s"}${filler}, about ${money(l.total)}${PRICES_ARE_SAMPLE ? " at sample prices" : ""}.`;
  $("#yourDraw").setAttribute("aria-label", `Front drawing for your wall. ${l.words}`);
  totals.wall = l.total;
}
field.addEventListener("input", showYours);
form.addEventListener("submit", (e) => {
  if (!yours) return; // out of range: the plain link to the designer still works
  e.preventDefault();
  location.href = `designer.html#${encode(yours)}`;
});

// ---- live 3D: the hero closet and the 12 ft wall in the designer's own 3D view -------------------
// Loaded on the side, so the page works the same before it arrives or if three.js can't run here.
let live = {};
import("./landing3d.js")
  .then((m) => {
    live = m.mount({
      open: { figure: $(".view-pic"), host: $("#openLive"), design: hero, look: { sketch: false } },
      room: { figure: $(".room-3d"), host: $("#roomLive"), design: wall12, look: { doorsOpen: false } },
    });
  })
  .catch((e) => console.warn("The 3D views could not load; the pictures stay.", e));
// How the scroll turns each view: an angle around the closet (radians) and how far back the camera stands.
// On a phone the pictures are narrow, so the camera stays back far enough to keep both ends in.
const narrow = () => innerWidth < 760;
function turn3d() {
  const po = progress("open");
  if (live.open) {
    live.open.turn(calm ? 0 : -0.3 + po * 0.45, narrow() ? 1.04 : 0.96 - po * 0.08);
    live.open.set({ sketch: openWin.dataset.pic ? openWin.dataset.pic === "sketch" : po > 0.43 });
  }
  const pr = progress("room");
  if (live.room) {
    live.room.turn(calm ? 0 : 0.45 - pr * 0.8, narrow() ? 0.98 : 0.86 - pr * 0.1);
    live.room.set({ doorsOpen: pr > 0.5 });
  }
}

// ---- the loop: scroll position in, state out --------------------------------------------------
const order = ["open", "build", "refit", "room", "wall"];
let current = "open";
function frame() {
  // 1 · which picture button is lit follows the wipe until someone presses one
  if (!openWin.dataset.pic) syncPicTabs(progress("open") > 0.43 ? "sketch" : "3d");
  // 3 · build
  const pb = progress("build");
  let i = 0;
  for (let n = 0; n < STEP_AT.length; n++) if (pb >= STEP_AT[n]) i = n;
  showBuild(i);
  // 5 · refit: the scroll stretches the wall unless the reader has taken the handle
  const pr = progress("refit");
  const rr = refitEl.getBoundingClientRect();
  if (rr.bottom < 0 || rr.top > innerHeight) byHand = false; // off screen: the scroll gets the wall back
  if (!byHand) showRefit(Math.round(SCROLL_FROM + (SCROLL_TO - SCROLL_FROM) * clamp01((pr - 0.08) / 0.84)));
  // the top bar: the step that is on screen, and its price
  const mid = innerHeight * 0.5;
  for (const id of order) {
    const r = (id === "open" ? $("#open") : document.getElementById(id)).getBoundingClientRect();
    if (r.top <= mid && r.bottom > mid) current = id;
  }
  // "step", not an empty value: an empty aria-current means "not current" to a screen reader
  // (written only when it changes: this runs every frame, and each write is a change for screen readers)
  document.querySelectorAll(".lp-steps a").forEach((a) => { if (a.dataset.step !== current) a.removeAttribute("aria-current"); else if (a.getAttribute("aria-current") !== "step") a.setAttribute("aria-current", "step"); });
  if (totals[current] != null) setBarTotal(totals[current]);
  turn3d();
  requestAnimationFrame(frame);
}
showBuild(0);
showRefit(SCROLL_FROM);
showYours();
if (totals.open != null) setBarTotal(totals.open);
requestAnimationFrame(frame);
window.landingReady = true;
