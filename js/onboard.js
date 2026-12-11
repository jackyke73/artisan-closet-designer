// First visit: a welcome that asks how the customer wants to start, the guided questions that
// build a closet for them (guide.js does the building), and a short spotlight tour of the screen.
import { PRESETS, totalPrice, lineItems } from "./design.js";
import { CROWNS, HEIGHT } from "./catalog.js";
import { money } from "./pricing.js";
import { KEEP, AMOUNTS, DOORS, defaultAnswers, buildFromAnswers, crownFits } from "./guide.js";

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ftIn = (n) => `${Math.floor(n / 12)}′ ${+(n % 12).toFixed(2)}″`;

const SEEN_KEY = "artisan-closet-welcomed";
export const welcomed = () => { try { return localStorage.getItem(SEEN_KEY) === "1"; } catch { return false; } };
const markWelcomed = () => { try { localStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode */ } };

// hooks: { icons: { presetKey: svg path }, build(design), pro(), standard(), settle(), draw() }
let hooks = {};
export function initOnboard(h) {
  hooks = h;
  $("#welcomeDlg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-start]");
    if (!b) return;
    if (b.dataset.start === "pro") hooks.pro(); else hooks.standard(); // picking an option is a choice, whatever was remembered
    $("#welcomeDlg").close();
    if (b.dataset.start === "guide") openGuide();
    else setTimeout(startTour, 50);
  });
  // However it closes, the welcome isn't shown again, and anyone who didn't pick Pro starts in Standard.
  $("#welcomeDlg").addEventListener("close", () => { markWelcomed(); hooks.settle(); });
  $("#guideDlg").addEventListener("click", onGuideClick);
  $("#guideDlg").addEventListener("input", onGuideInput);
  $("#guideDlg").addEventListener("change", onGuideInput);
  $("#helpBtn").addEventListener("click", () => startTour());
}

export function showWelcome() {
  if ($("#welcomeDlg").open) return;
  $("#welcomeDlg").showModal();
  $("#welcomeDlg [data-start=guide]").focus();
}

// ---- guided questions ---------------------------------------------------------------
let ans = defaultAnswers();
let step = 0;
const STEPS = ["Closet", "Size", "Storage", "Finish"];
const walkIn = () => PRESETS[ans.layout]?.type === "walk";

export function openGuide() {
  ans = defaultAnswers();
  step = 0;
  drawGuide();
  $("#guideDlg").showModal();
}

function planIcon(k) {
  return `<svg viewBox="0 0 48 44" aria-hidden="true"><rect x="2" y="4" width="44" height="38" rx="2" class="room"/>${hooks.icons[k]}</svg>`;
}
const numField = (label, key, min, max, note = "") => `<label class="g-field"><span>${label}</span>
  <span class="g-num"><input type="number" inputmode="decimal" min="${min}" max="${max}" step="0.25" data-ans="${key}" value="${ans[key]}"> in</span>
  <small>${ftIn(ans[key])}${note ? ` · ${note}` : ""}</small></label>`;

function stepHtml() {
  if (step === 0) {
    return `<h2 id="guideTitle">What kind of closet is it?</h2>
      <p>Pick the one that looks most like your room, seen from above. The dark bars are where cabinets go.</p>
      <div class="g-tiles">${Object.entries(PRESETS).map(([k, v]) => `<button type="button" class="g-tile ${ans.layout === k ? "on" : ""}" data-layout="${k}" aria-pressed="${ans.layout === k}">${planIcon(k)}<span>${esc(v.name.replace("Walk-in, ", "Walk-in: "))}</span></button>`).join("")}
        <button type="button" class="g-tile" data-draw><svg viewBox="0 0 48 44" aria-hidden="true"><path d="M6 18h12V6h24v32H6z" class="outline"/></svg><span>Another shape: I’ll draw it</span></button></div>`;
  }
  if (step === 1) {
    return `<h2 id="guideTitle">How big is it?</h2>
      <p>Measure wall to wall, in inches. Close is fine; you can change every size later.</p>
      <div class="g-size">
        <div class="g-fields">
          ${numField(walkIn() ? "Back wall, side to side" : "Closet width", "width", 24, 400)}
          ${walkIn() ? numField("Side walls, back to front", "depth", 36, 400) : ""}
          ${numField("Ceiling height", "ceiling", HEIGHT, 144, ans.ceiling < HEIGHT ? "" : "")}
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
      <p class="tiny">${ans.doors !== "open" && !ans.deep ? "Doors over hanging clothes need the deep cabinets (step 2), so shirts stay open here. Shelves and drawers get doors." : "Long hanging and shoe racks stay open; everything else gets the doors you pick."}</p>`;
  }
  const d = buildFromAnswers(ans);
  const n = lineItems(d).length;
  return `<h2 id="guideTitle">Finishing touch</h2>
    <p>Crown moulding runs along the tops of the cabinets. It needs room under the ceiling.</p>
    <div class="g-doors" role="group" aria-label="Crown moulding">
      <button type="button" class="g-seg ${!ans.crown ? "on" : ""}" data-crown="" aria-pressed="${!ans.crown}">No crown</button>
      ${Object.entries(CROWNS).map(([k, c]) => { const ok = crownFits(ans.ceiling, k); return `<button type="button" class="g-seg ${ans.crown === k ? "on" : ""}" data-crown="${k}" aria-pressed="${ans.crown === k}" ${ok ? "" : `disabled title="Needs a ${HEIGHT + c.h}″ ceiling"`}>${esc(c.name)}${ok ? "" : ` <small>needs ${HEIGHT + c.h}″</small>`}</button>`; }).join("")}
    </div>
    <div class="g-ready"><span>Your closet so far</span><b>${n} item${n === 1 ? "" : "s"} · ${money(totalPrice(d))}</b><small>Estimated MSRP. You can change any cabinet next.</small></div>`;
}

function drawGuide() {
  const last = step === STEPS.length - 1;
  $("#guideDlg").innerHTML = `<form method="dialog" class="g-form" aria-labelledby="guideTitle">
    <ol class="g-steps" aria-label="Steps">${STEPS.map((s, i) => `<li class="${i === step ? "on" : i < step ? "done" : ""}" ${i === step ? `aria-current="step"` : ""}>${s}</li>`).join("")}</ol>
    <div class="g-body">${stepHtml()}</div>
    <div class="g-nav">
      <button type="button" class="btn ghost" data-nav="back">${step ? "Back" : "Cancel"}</button>
      <button type="button" class="btn primary" data-nav="next">${last ? "Build my closet" : "Next"}</button>
    </div></form>`;
}

function onGuideClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.nav === "back") { if (!step) return $("#guideDlg").close(); step--; return redraw(); }
  if (d.nav === "next") {
    if (step === 1 && !sizesOk()) return;
    if (step < STEPS.length - 1) { step++; return redraw(); }
    $("#guideDlg").close();
    hooks.build(buildFromAnswers(ans));
    return;
  }
  if (d.draw != null) { $("#guideDlg").close(); hooks.draw(); return; }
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
  if (e.type === "change") sizesOk(t);
}
// Sizes out of range are pulled back in, and the customer is told.
function sizesOk(only) {
  const lim = { width: [24, 400], depth: [36, 400], ceiling: [HEIGHT, 144] };
  let ok = true;
  for (const inp of $("#guideDlg").querySelectorAll("[data-ans]")) {
    if (only && inp !== only) continue;
    const [lo, hi] = lim[inp.dataset.ans];
    const v = parseFloat(inp.value);
    const fixed = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : ans[inp.dataset.ans];
    if (fixed !== v) { ok = false; inp.value = fixed; inp.setCustomValidity(""); }
    ans[inp.dataset.ans] = fixed;
    inp.closest(".g-field").querySelector("small").textContent = fixed !== v ? `Between ${lo}″ and ${hi}″, so ${fixed}″` : ftIn(fixed);
  }
  if (ans.crown && !crownFits(ans.ceiling, ans.crown)) ans.crown = null;
  return ok;
}
function redraw(focusFrom) {
  const key = focusFrom && ["layout", "deep", "keep", "amt", "doors", "crown"].map((k) => focusFrom.dataset[k] != null ? `[data-${k}="${focusFrom.dataset[k]}"]` : "").join("");
  drawGuide();
  const el = (key && $("#guideDlg").querySelector(key)) || $("#guideDlg .g-body input, #guideDlg .g-body button.on, #guideDlg .g-body button");
  el?.focus();
}

// ---- spotlight tour -------------------------------------------------------------------
// Each stop points at something real on the screen. Stops whose target isn't showing are skipped.
const TOUR = [
  { at: "#view3d", title: "Your closet in 3D", text: "Drag to turn it around, scroll or pinch to zoom. Everything you change shows up here." },
  { at: ".stage-tabs", title: "Drawings and floor plan", text: "Switch views to check sizes from the front or from above." },
  { at: "#panel .mods", title: "Change any cabinet", text: "Click a cabinet in the 3D view, or here in the list, to change its type and width. “Interior…” lets you move shelves and rods." },
  { at: "#panel .cards", title: "Add more", text: "Pick a cabinet type and a width, then add it to the wall you are on. The tabs above switch walls." },
  { at: "#summary .total-card", title: "The price", text: "The estimated price updates as you go. The full parts list is underneath." },
  { at: "#sendBtn", title: "Send it to Artisan", text: "When you like it, send the design to Artisan for a quote. Save it under My designs to come back later." },
  { at: ".mode-switch", title: "Standard or Pro", text: "Pro mode adds every tool: exact positions, filler strips, sloped ceilings, columns, measuring and cabinet colors. Switch back any time." },
];
let tourAt = -1, stops = [];
const visible = (el) => el && el.getClientRects().length > 0;

export function startTour() {
  stops = TOUR.filter((s) => visible($(s.at)));
  if (!stops.length) return;
  tourAt = 0;
  $("#tour").hidden = false;
  document.addEventListener("keydown", tourKey, true);
  addEventListener("resize", placeTour);
  showStop();
}
function endTour() {
  $("#tour").hidden = true;
  tourAt = -1;
  document.removeEventListener("keydown", tourKey, true);
  removeEventListener("resize", placeTour);
  $("#helpBtn").focus();
}
// While the tour is up its keys are its own: arrows don't also move a selected cabinet, and Tab stays in the tip.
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
  }
}
function go(n) {
  const next = tourAt + n;
  if (next < 0) return;
  if (next >= stops.length) return endTour();
  tourAt = next;
  showStop();
}
function showStop() {
  const s = stops[tourAt];
  const t = $("#tour");
  t.innerHTML = `<div class="tour-hole"></div>
    <div class="tour-tip" role="dialog" aria-modal="false" aria-labelledby="tourTitle" aria-describedby="tourText">
      <small>${tourAt + 1} of ${stops.length}</small><h3 id="tourTitle">${esc(s.title)}</h3><p id="tourText">${esc(s.text)}</p>
      <div class="tour-nav"><button type="button" class="link" data-tour="skip">Skip the tour</button>
        <span>${tourAt ? `<button type="button" class="btn ghost sm" data-tour="back">Back</button>` : ""}<button type="button" class="btn primary sm" data-tour="next">${tourAt === stops.length - 1 ? "Done" : "Next"}</button></span></div></div>`;
  t.onclick = (e) => {
    const b = e.target.closest("[data-tour]");
    if (!b) return;
    if (b.dataset.tour === "skip") endTour(); else go(b.dataset.tour === "back" ? -1 : 1);
  };
  $(s.at).scrollIntoView({ block: "nearest", inline: "nearest" });
  placeTour();
  t.querySelector("[data-tour=next]").focus();
}
function placeTour() {
  if (tourAt < 0) return;
  const el = $(stops[tourAt].at);
  if (!visible(el)) return go(1);
  const r = el.getBoundingClientRect(), pad = 6;
  const vw = innerWidth, vh = innerHeight;
  const hole = $("#tour .tour-hole"), tip = $("#tour .tour-tip");
  const top = Math.max(0, r.top - pad), left = Math.max(0, r.left - pad);
  Object.assign(hole.style, { top: `${top}px`, left: `${left}px`, width: `${Math.min(vw, r.right + pad) - left}px`, height: `${Math.min(vh, r.bottom + pad) - top}px` });
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  // below the target if there is room, else above, else inside it at the bottom
  let y = r.bottom + 14;
  if (y + th > vh - 8) y = r.top - th - 14;
  if (y < 8) y = Math.min(vh - th - 8, Math.max(8, r.bottom - th - 14));
  const x = Math.min(vw - tw - 8, Math.max(8, r.left + r.width / 2 - tw / 2));
  Object.assign(tip.style, { top: `${y}px`, left: `${x}px` });
}
