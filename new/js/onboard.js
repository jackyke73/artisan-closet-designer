// First visit: a welcome that asks how the customer wants to start, the guided questions that
// build a closet for them (guide.js does the building), and a short spotlight tour of the screen.
import { PRESETS, totalPrice, lineItems, activeWalls, wallRef, isModuleLine } from "./design.js";
import { CROWNS, HEIGHT } from "./catalog.js";
import { money } from "./pricing.js";
import { KEEP, AMOUNTS, DOORS, SIZES, defaultAnswers, buildFromAnswers, crownFits, leftOut, notDeep } from "./guide.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ftIn = (n) => `${Math.floor(n / 12)}′ ${+(n % 12).toFixed(2)}″`;

const SEEN_KEY = "artisan-closet-welcomed";
export const welcomed = () => { try { return localStorage.getItem(SEEN_KEY) === "1"; } catch { return false; } };
const markWelcomed = () => { try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode */ } };

// hooks: { build(design, first), pro(), standard(), settle(), draw(first), show(selector), now() }: show opens the part
// of the page that a stop of the tour points at (nothing: back to what was open before the tour); now says what the
// screen has: { pro, proOpen, priced, walls } (whether Pro can be picked, whether prices show, how many walls the panel can
// switch between). `first`: it is the first visit
const TOUCH = !!globalThis.matchMedia?.("(pointer: coarse)")?.matches; // a finger, not a mouse
let hooks = {};
let first = false; // the questions were opened from the first visit's welcome: leaving them goes back there
export function initOnboard(h) {
  hooks = h;
  // While Pro is not open, the other way to start is on one's own in Standard, and Pro is only announced.
  const open = !!h.now?.().proOpen;
  for (const [sel, on] of [['[data-start="pro"]', open], ['[data-start="self"]', !open], [".pro-line", !open]]) { const el = $(`#welcomeDlg ${sel}`); if (el) el.hidden = !on; }
  $("#welcomeDlg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-start]");
    if (!b) return;
    if (b.dataset.start === "pro") hooks.pro(); else hooks.standard(); // picking an option is a choice, whatever was remembered
    if (b.dataset.start === "guide") first = true;
    $("#welcomeDlg").close();
    if (first) openGuide(true);
    else setTimeout(startTour, 50);
  });
  // However it closes, the welcome isn't shown again, and anyone who didn't pick Pro starts in Standard. (On the way
  // into the questions it isn't over yet: a page loaded again before they are answered begins with the welcome.)
  $("#welcomeDlg").addEventListener("close", () => { if (!first) markWelcomed(); hooks.settle(); });
  $("#guideDlg").addEventListener("click", onGuideClick);
  $("#guideDlg").addEventListener("input", onGuideInput);
  $("#guideDlg").addEventListener("cancel", (e) => { e.preventDefault(); leaveGuide(); }); // Escape
  $("#guideDlg").addEventListener("keydown", (e) => { // Enter in a size goes on, as Next does
    if (e.key !== "Enter" || !e.target.dataset?.ans) return;
    e.preventDefault();
    next();
  });
  $("#helpBtn").addEventListener("click", () => startTour());
}

export function showWelcome() {
  if ($("#welcomeDlg").open) return;
  $("#welcomeDlg").showModal();
  $("#welcomeDlg [data-start=guide]").focus({ preventScroll: true });
  $("#welcomeDlg").scrollTop = 0; // it opens at its title, however small the window
}

// ---- guided questions ---------------------------------------------------------------
let ans = defaultAnswers();
let step = 0;
const STEPS = ["Closet", "Size", "Storage", "Finish"];
const walkIn = () => PRESETS[ans.layout]?.type === "walk";

// The answers stay while the page is open, so nothing is asked twice; a closet that was built from them ends that.
export function openGuide(fromWelcome = false) {
  first = fromWelcome;
  step = 0;
  drawGuide();
  $("#guideDlg").showModal();
  $("#guideDlg").scrollTop = 0;
}
function leaveGuide() {
  const back = first;
  first = false;
  $("#guideDlg").close();
  if (back) showWelcome();
}
function next() {
  if (step === 1 && !sizesOk()) return;
  if (step < STEPS.length - 1) { step++; return redraw(); }
  const was = first, design = buildFromAnswers(ans);
  first = false;
  ans = defaultAnswers();
  markWelcomed();
  $("#guideDlg").close();
  hooks.build(design, was);
}

const picture = (name, w, h) => `<img src="img/pick/${name}.webp" alt="" width="${w}" height="${h}">`;
const numField = (label, key, min, max, note = "") => `<label class="g-field"><span>${label}</span>
  <span class="g-num"><input type="number" inputmode="decimal" min="${min}" max="${max}" step="0.25" data-ans="${key}" value="${ans[key]}" aria-describedby="g-note-${key}"> in</span>
  <small id="g-note-${key}">${ftIn(ans[key])}${note ? ` · ${note}` : ""}</small></label>`;

function stepHtml(d) {
  if (step === 0) {
    return `<h2 id="guideTitle">What kind of closet is it?</h2>
      <p>Pick the one that looks most like your room. You can change the shape and every size later.</p>
      <div class="g-tiles">${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="g-tile ${ans.layout === k ? "on" : ""}" data-layout="${k}" aria-pressed="${ans.layout === k}">${picture(`room-${k}`, 400, 300)}<span>${esc(v.name.replace("Walk-in, ", "Walk-in: "))}</span></button>`).join("")}
        <button type="button" class="g-tile" data-draw>${picture("room-custom", 400, 300)}<span>Another shape: I’ll draw it</span></button></div>`;
  }
  if (step === 1) {
    return `<h2 id="guideTitle">How big is it?</h2>
      <p>Measure wall to wall, in inches. Close is fine; you can change every size later.</p>
      <div class="g-size">
        <div class="g-fields">
          ${numField(walkIn() ? "Back wall, side to side" : "Closet width", "width", ...SIZES.width)}
          ${walkIn() ? numField("Side walls, back to front", "depth", ...SIZES.depth) : ""}
          ${numField("Ceiling height", "ceiling", ...SIZES.ceiling, ans.ceiling < HEIGHT ? "" : "")}
        </div>
        <div class="g-depth"><span>Cabinet depth</span>
          <button type="button" class="g-seg ${!ans.deep ? "on" : ""}" data-deep="0" aria-pressed="${!ans.deep}"><b>15″</b> Standard, fits most closets</button>
          <button type="button" class="g-seg ${ans.deep ? "on" : ""}" data-deep="1" aria-pressed="${ans.deep}"><b>23.75″</b> Deep, takes doors over hanging clothes</button>
        </div>
      </div>
      <p class="tiny">Artisan closets are ${HEIGHT}″ tall, so the ceiling needs to be at least that.</p>`;
  }
  if (step === 2) {
    return `<h2 id="guideTitle">What will you keep in it?</h2>
      <p>Tell us roughly how much of each. We share out the wall space to match.</p>
      <div class="g-keep">${KEEP.map((k) => `<div class="g-row"><span><b>${k.name}</b><small>${k.hint}</small></span>
        <div class="g-amt" role="group" aria-label="${k.name}">${AMOUNTS.map((a, i) => `<button type="button" class="${(ans.keep[k.id] || 0) === i ? "on" : ""}" data-keep="${k.id}" data-amt="${i}" aria-pressed="${(ans.keep[k.id] || 0) === i}">${a}</button>`).join("")}</div></div>`).join("")}</div>
      <h3>Doors</h3>
      <div class="g-doors" role="group" aria-label="Doors">${Object.entries(DOORS).map(([k, v]) => `<button type="button" class="g-seg ${ans.doors === k ? "on" : ""}" data-doors="${k}" aria-pressed="${ans.doors === k}">${v}</button>`).join("")}</div>
      <p class="tiny">${ans.doors === "open" ? "Everything stays open, except that the drawer cabinet comes with a door above its drawers." : !ans.deep ? "Doors over hanging clothes need the deep cabinets (step 2), so shirts stay open here. Shelves and drawers get doors." : "Long hanging and shoe racks stay open; everything else gets the doors you pick."}</p>`;
  }
  const n = lineItems(d).filter(isModuleLine).length;
  const bare = activeWalls(d).filter((k) => !d.walls[k].modules.length).map(wallRef), out = leftOut(ans, d).map((k) => k.said), slim = notDeep(ans, d).map(wallRef);
  const ready = n
    ? `<b>${n} cabinet${n === 1 ? "" : "s"}${hooks.now?.().priced === false ? "" : ` · ${money(totalPrice(d))}`}</b><small>${hooks.now?.().priced === false ? "" : "Estimated MSRP. "}You can change any cabinet next.${bare.length ? ` Nothing fits on ${bare.join(" or ")}: the entry door’s swing, or the cabinets on the other walls, are in the way.` : ""}</small>${slim.length ? `<small class="g-out">The cabinets on ${slim.length > 1 ? `${slim.slice(0, -1).join(", ")} and ${slim.at(-1)}` : slim[0]} are 15″ deep: deeper ones would leave less than 30″ to walk past them.</small>` : ""}${out.length ? `<small class="g-out">There was no room left for ${out.length > 1 ? `${out.slice(0, -1).join(", ")} or ${out.at(-1)}` : out[0]}. To get ${out.length === 1 && out[0] === "long hanging" ? "it" : "them"} in, go back and ask for less of something else.</small>` : ""}`
    : `<b>No cabinet fits yet</b><small>The entry door swings into the closet, and in a room this size that leaves no wall clear for a cabinet. Go back to change the size or the shape. If your door opens outwards or slides, carry on: under Room, in “Windows and doors”, set it to “Out / sliding”, then add cabinets.</small>`;
  return `<h2 id="guideTitle">Finishing touch</h2>
    <p>Crown moulding runs along the tops of the cabinets. It needs room under the ceiling.</p>
    <div class="g-doors g-crowns" role="group" aria-label="Crown moulding">
      <button type="button" class="g-seg ${!ans.crown ? "on" : ""}" data-crown="" aria-pressed="${!ans.crown}">${picture("crown-none", 256, 176)}No crown</button>
      ${Object.entries(CROWNS).map(([k, c]) => { const ok = crownFits(ans.ceiling, k); return `<button type="button" class="g-seg ${ans.crown === k ? "on" : ""}" data-crown="${k}" aria-pressed="${ans.crown === k}" ${ok ? "" : `disabled title="Needs a ${HEIGHT + c.h}″ ceiling"`}>${picture(`crown-${k}`, 256, 176)}${esc(c.name)}${ok ? "" : ` <small>needs ${HEIGHT + c.h}″</small>`}</button>`; }).join("")}
    </div>
    <div class="g-ready"><span>Your closet so far</span>${ready}</div>`;
}

function drawGuide() {
  const last = step === STEPS.length - 1;
  const d = last ? buildFromAnswers(ans) : null;
  const empty = last && !lineItems(d).length; // nothing fits: the button says what it will do
  $("#guideDlg").innerHTML = `<form method="dialog" class="g-form" aria-labelledby="guideTitle">
    <ol class="g-steps" aria-label="Steps">${STEPS.map((s, i) => `<li class="${i === step ? "on" : i < step ? "done" : ""}" ${i === step ? `aria-current="step"` : ""}>${s}</li>`).join("")}</ol>
    <div class="g-body">${stepHtml(d)}</div>
    <div class="g-nav">
      <button type="button" class="btn ghost" data-nav="back">${step ? "Back" : "Cancel"}</button>
      <button type="button" class="btn primary" data-nav="next">${!last ? "Next" : empty ? "Open the empty room" : "Build my closet"}</button>
    </div></form>`;
}

function onGuideClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.nav === "back") { if (!step) return leaveGuide(); step--; return redraw(); }
  if (d.nav === "next") return next();
  if (d.draw != null) { const was = first; first = false; markWelcomed(); $("#guideDlg").close(); hooks.draw(was); return; }
  if (d.layout) ans.layout = d.layout;
  if (d.deep) ans.deep = d.deep === "1";
  if (d.keep) ans.keep[d.keep] = +d.amt;
  if (d.doors) ans.doors = d.doors;
  if (d.crown != null) ans.crown = d.crown || null;
  redraw(b);
}
function onGuideInput(e) {
  const t = e.target;
  if (!t.dataset.ans) return;
  const v = parseFloat(t.value);
  if (Number.isFinite(v)) ans[t.dataset.ans] = v;
  const small = t.closest(".g-field")?.querySelector("small");
  if (small && Number.isFinite(v)) small.textContent = ftIn(v);
}
// Sizes out of range are pulled back in, and the customer is told: Next stays on the step, on the
// first size that changed. (Only Next checks. A check as the field is left would run just before
// the click on Next, which then found nothing wrong and went on before the note could be read.)
function sizesOk() {
  let changed = null;
  for (const inp of $("#guideDlg").querySelectorAll("[data-ans]")) {
    const [lo, hi] = SIZES[inp.dataset.ans];
    const v = parseFloat(inp.value);
    const fixed = Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : ans[inp.dataset.ans])); // an emptied field: the size it had
    if (fixed !== v) { changed ||= inp; inp.value = fixed; inp.setCustomValidity(""); }
    ans[inp.dataset.ans] = fixed;
    inp.closest(".g-field").querySelector("small").textContent = fixed !== v ? `Between ${lo}″ and ${hi}″, so ${fixed}″` : ftIn(fixed);
  }
  if (ans.crown && !crownFits(ans.ceiling, ans.crown)) ans.crown = null;
  changed?.focus(); // its note is read out with it
  return !changed;
}
function redraw(focusFrom) {
  const key = focusFrom && ["layout", "deep", "keep", "amt", "doors", "crown"].map((k) => focusFrom.dataset[k] != null ? `[data-${k}="${focusFrom.dataset[k]}"]` : "").join("");
  drawGuide();
  const el = (key && $("#guideDlg").querySelector(key)) || ["input", "button.on", "button"].map((q) => $(`#guideDlg .g-body ${q}`)).find(Boolean); // what is chosen already, not the choice before it
  if (key) return el?.focus(); // a choice on the same step: the window stays where it was
  // A new step opens at its question. On a small phone its first field is further down, and
  // focusing it the usual way scrolled the question out of sight. (A field is left alone there: it would bring the keyboard up.)
  const title = TOUCH && el?.matches?.("input") && $("#guideTitle");
  if (title) title.tabIndex = -1;
  (title || el)?.focus({ preventScroll: true });
  $("#guideDlg").scrollTop = 0;
}

// ---- spotlight tour -------------------------------------------------------------------
// Each stop points at something real on the screen. Stops whose target isn't showing are skipped.
const TOUR = [
  { at: "#overlay", title: "Your closet in 3D", text: TOUCH ? "Drag to turn it around, pinch to zoom. Tap a cabinet to change it, or hold it and drag it to another place." : "Drag to turn it around, scroll or pinch to zoom. Click a cabinet to change it, or drag it to another place." },
  { at: ".dock", title: "Walk in and look around", text: "Step inside the closet, open the doors, show the sizes, or save an image of it to keep or share." },
  { at: ".stage-tabs", title: "Drawings and floor plan", text: "Switch views to check sizes from the front or from above." },
  { at: "#sideTabs", title: "Room, cabinets, finish", text: (now) => `Set the size of your room, choose the cabinets, then the crown and the look of the room.${now.pro ? " Extras has stacker cabinets and an island." : ""}` },
  { at: "#panel .cards", title: "Add cabinets", text: (now) => `Pick a cabinet and a width, then add it to the wall${now.walls > 1 ? " you are on. The buttons above switch walls." : "."}` },
  { at: "#panel .mods", title: "Change any cabinet", text: `${TOUCH ? "Tap" : "Click"} a cabinet in the picture, or here in the list, to change its type and width. “Interior…” lets you move shelves and rods.` },
  { at: ".buy", title: "The price, and sending it", text: (now) => `${now.priced === false ? "Sign in to see the estimated price, which updates as you go." : "The estimated price updates as you go; press it to see every cabinet and part."} When you like the closet, send it to Artisan for a quote, or save it and come back later.` },
  { at: ".mode-switch", title: (now) => (now.proOpen === false ? "Pro mode is coming soon" : "Standard or Pro"), text: (now) => (now.proOpen === false ? "It will add every tool: exact positions, stacker cabinets up to the ceiling, an island, filler strips, sloped ceilings, columns and measuring." : "Pro mode adds every tool: exact positions, stacker cabinets up to the ceiling, an island, filler strips, sloped ceilings, columns and measuring. Switch back any time.") },
];
let tourAt = -1, stops = [], laidOut = 0; // laidOut: the window width the target was last scrolled into view at
const visible = (el) => el && el.getClientRects().length > 0;
const reached = (s) => { hooks.show?.(s.at); return visible($(s.at)); }; // a stop may point into a part of the panel that isn't on show yet
// The window, as the page is laid out in it. Zoomed in with two fingers, innerWidth and innerHeight
// shrink to the part being looked at, which is not what the spotlight and the tip are placed in.
function windowSize() {
  const page = document.documentElement;
  return globalThis.visualViewport?.scale > 1 ? [page.clientWidth, page.clientHeight] : [innerWidth, innerHeight];
}

// `after` runs when the tour is closed (at once when there is nothing to show): a message that the
// tour would cover is shown then.
let afterTour = null;
let tourHome = null; // where the page was scrolled to when the tour began: it goes back there at the end
export function startTour(after) {
  stops = TOUR.filter(reached);
  afterTour = null;
  if (!stops.length) { if (typeof after === "function") after(); return; }
  afterTour = typeof after === "function" ? after : null;
  tourAt = 0;
  tourHome = [globalThis.scrollX || 0, globalThis.scrollY || 0];
  $("#tour").hidden = false;
  document.addEventListener("keydown", tourKey, true);
  addEventListener("resize", refit);
  globalThis.visualViewport?.addEventListener("resize", refit); // a turned phone settles after the window's own resize
  addEventListener("scroll", placeTour, true); // the page or a panel scrolled: the spotlight stays on its target
  showStop();
}
function endTour() {
  $("#tour").hidden = true;
  tourAt = -1;
  hooks.show?.(null);
  document.removeEventListener("keydown", tourKey, true);
  removeEventListener("resize", refit);
  globalThis.visualViewport?.removeEventListener("resize", refit);
  removeEventListener("scroll", placeTour, true);
  // The stops scroll a phone's page down to the cabinet list and the price; the closet they are
  // about is back at the top, where the page was when the tour began.
  if (tourHome) globalThis.scrollTo?.(tourHome[0], tourHome[1]);
  tourHome = null;
  const help = $("#helpBtn");
  // a narrow window has no ? button, and while Pro is still to come it doesn't name Standard either; the page stays where it is
  [help, $(".mode-switch .on"), $('.mode-switch [data-mode="pro"]')].find(visible)?.focus({ preventScroll: true });
  const after = afterTour;
  afterTour = null;
  after?.();
}
// While the tour is up its keys are its own: arrows don't also move a selected cabinet, Tab stays in the tip,
// and no other key (Delete, undo, redo) reaches the closet behind it. Enter and Space still press the tip's buttons.
function tourKey(e) {
  const own = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (e.key === "Escape") { own(); endTour(); }
  else if (e.key === "ArrowRight") { own(); go(1); }
  else if (e.key === "ArrowLeft") { own(); go(-1); }
  else if (e.key === "Tab") {
    own();
    const bs = [...$("#tour").querySelectorAll("button")];
    const i = bs.indexOf(document.activeElement);
    bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus();
  } else e.stopPropagation();
}
function go(n) {
  let next = tourAt + n;
  while (stops[next] && !reached(stops[next])) next += n; // a stop whose target has gone since the start is passed over
  if (next < 0) return;
  if (next >= stops.length) return endTour();
  tourAt = next;
  showStop();
}
const say = (words) => (typeof words === "function" ? words(hooks.now?.() || {}) : words);
function showStop() {
  const s = stops[tourAt];
  const t = $("#tour");
  hooks.show?.(s.at);
  t.innerHTML = `<div class="tour-hole"></div>
    <div class="tour-tip" role="dialog" aria-modal="false" aria-labelledby="tourTitle" aria-describedby="tourText">
      <small>${tourAt + 1} of ${stops.length}</small><h3 id="tourTitle">${esc(say(s.title))}</h3><p id="tourText">${esc(say(s.text))}</p>
      <div class="tour-nav"><button type="button" class="link" data-tour="skip">Skip the tour</button>
        <span>${tourAt ? `<button type="button" class="btn ghost sm" data-tour="back">Back</button>` : ""}<button type="button" class="btn primary sm" data-tour="next">${tourAt === stops.length - 1 ? "Done" : "Next"}</button></span></div></div>`;
  t.onclick = (e) => {
    const b = e.target.closest("[data-tour]");
    if (!b) return;
    if (b.dataset.tour === "skip") endTour(); else go(b.dataset.tour === "back" ? -1 : 1);
  };
  bring();
  placeTour();
  t.querySelector("[data-tour=next]").focus();
}
// Scroll the stop's target into view, and clear of the top bar: that stays at the top of the page, so
// a target the page scrolled up to would line up with the top of the window, underneath it.
function bring() {
  laidOut = windowSize()[0];
  const el = $(stops[tourAt].at), bar = $(".top");
  if (!el) return;
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (!bar || bar.contains(el)) return;
  const top = el.getBoundingClientRect().top, under = bar.getBoundingClientRect().bottom;
  if (under > 0 && top < under) scrollBy(0, top - bar.offsetHeight - 12);
}
// The window changed size. A new width lays the page out anew (a phone was turned, a window narrowed),
// which can leave the target far down the page, so it is brought back; so is a target that is now
// wholly outside the window (a phone turned there and back can send one resize for the two). A new
// height alone (a phone's address bar sliding away as the page scrolls) only moves the spotlight and the tip.
function refit() {
  if (tourAt < 0) return;
  const [vw, vh] = windowSize();
  const r = $(stops[tourAt].at)?.getBoundingClientRect();
  if (vw !== laidOut || (r && (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw))) bring();
  placeTour();
}
// Where the tip goes for a target at `r` (its place in the window), top left corner: below the target if
// there is room, else above, else beside it, else over its lower end. A turned phone or a scroll can leave
// the target outside the window; the tip stays inside, so Next and Skip can always be reached.
export function tipSpot(r, tw, th, vw, vh) {
  let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 14;
  if (y + th > vh - 8) y = r.top - th - 14;
  if (y < 8) {
    if (r.right + 14 + tw <= vw - 8) { x = r.right + 14; y = r.top; }
    else { y = r.bottom - th - 14; if (r.width > tw * 1.6) x = r.right - tw - 14; } // at the end of a wide one: what it is about is in the middle
  }
  return { x: Math.max(8, Math.min(vw - tw - 8, x)), y: Math.max(8, Math.min(vh - th - 8, y)) };
}
function placeTour(e) {
  if (tourAt < 0) return;
  const el = $(stops[tourAt].at);
  if (!visible(el)) return go(1);
  const r = el.getBoundingClientRect(), pad = 6;
  const [vw, vh] = windowSize();
  const hole = $("#tour .tour-hole"), tip = $("#tour .tour-tip");
  const top = Math.max(0, r.top - pad), left = Math.max(0, r.left - pad);
  hole.style.transition = tip.style.transition = e?.type === "scroll" ? "none" : ""; // keeping up with a scroll: no glide
  // on a phone the price stays along the bottom of the window: the light doesn't run on over it
  const bar = $(".buy"), low = bar && el !== bar && globalThis.getComputedStyle?.(bar).position === "fixed" ? Math.min(vh, bar.getBoundingClientRect().top) : vh;
  Object.assign(hole.style, { top: `${top}px`, left: `${left}px`, width: `${Math.max(0, Math.min(vw, r.right + pad) - left)}px`, height: `${Math.max(0, Math.min(low, r.bottom + pad) - top)}px` });
  const { x, y } = tipSpot(r, tip.offsetWidth, tip.offsetHeight, vw, vh);
  Object.assign(tip.style, { top: `${y}px`, left: `${x}px` });
}
