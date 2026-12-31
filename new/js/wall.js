// "How wide is your wall?": a closet built into an orange wall, which the visitor stretches. Scrolling pulls the
// wall from 6 to 12 feet, a hand on its edge or a number in the field takes over, and a click on a cabinet changes
// what is inside it. The cabinets are pictures drawn ahead of time (js/wallshot.js), one for every style and width,
// each exactly its cabinet's front, so any row of them stands together without a seam; which ones stand there and
// what they cost comes from the designer's own rules (js/wallfit.js). Everything here is measured in inches and
// turned into pixels in one place, `look()`.
import { CROWNS } from "./catalog.js";
import { drawModule } from "./elevation.js";
import { encode, moduleInfo, totalPrice } from "./design.js";
import { MAX_WALL, MAX_YOURS, MIN_WALL, MIN_YOURS } from "./demo.js";
import { money } from "./pricing.js";
import { feet, nextStyle, picturesOf, rowOf, toward, wallFor } from "./wallfit.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const PHONE = matchMedia("(max-width: 760px)"), LOW = matchMedia("(max-height: 780px)"); // the screens css/home.css lays out in their own way
const ROOM = 96, TALL = 90, EYE = 50; // the ceiling, the cabinets, the height the wall is seen from
const NEAR = 1.05; // the orange wall stands 9" in front of the closet, so it looks this much larger
const FROM = 72, TO = 144, TO_NARROW = 108; // what scrolling stretches it between; a phone has less room to show it
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

// ---- pictures ----
const pics = new Map();
function pic(name) { // starts loading it the first time it is asked for; null until it can be drawn
  let p = pics.get(name);
  if (!p) {
    pics.set(name, p = { img: null });
    const load = (more) => {
      const img = new Image();
      img.src = `img/wall/${name}.webp`;
      img.decode().then(() => { p.img = img; wake(); }, () => { if (more) setTimeout(load, 1500, more - 1); }); // one that never comes leaves plain oak
    };
    load(2);
  }
  return p.img;
}
let wake = () => {};

// section: the pinned section. priced: whether prices show; without them there is a link to the designer in the total's
// place. progress(): how far through it the page has scrolled. changed(design, link): called with every new wall.
export function stretchWall({ section, priced, progress, changed }) {
  const $ = (s) => section.querySelector(s), stage = section.firstElementChild;
  const canvas = $(".wall-pic"), cx = canvas.getContext("2d", { alpha: false }), glass = document.createElement("canvas"), gx = glass.getContext("2d");
  const lines = $(".wall-draw"), names = $(".wall-names"), grip = $(".wall-grip"), dim = $(".wall-dim"), field = $("#yourWidth"), status = $("#yourStatus"), price = $("[data-price]"), go = $("[data-go]"), crownBox = $("#wallCrown"), say = $(".wall-say");
  const state = { width: FROM, crown: true, swaps: {}, byHand: false, real: calm ? 1 : 0, wantReal: calm ? 1 : 0, shown: true };
  let design = null, row = [], parts = new Map(), order = [], dirty = true, box = null, counted = 0, count = 0, at = null;

  // ---- which closet ----
  function set(width, { typed = false, quiet = false } = {}) {
    const next = wallFor(width, state);
    if (!next) return false;
    state.width = next.walls.back.width;
    design = next;
    row = rowOf(design);
    count = totalPrice(design);
    const seen = new Set(), files = picturesOf(row);
    row.forEach((m, i) => {
      seen.add(m.key);
      const name = files[i];
      let p = parts.get(m.key);
      if (!p) parts.set(m.key, p = { key: m.key, w: at === null ? m.w : 0, name, was: null, mix: 1 });
      p.to = m.w; p.i = i; p.m = m;
      if (name !== p.name) { p.was = p.mix > 0.4 ? p.name : p.was; p.wasW = p.picW; p.name = name; p.mix = 0; p.wipe = p.style !== m.style && p.picW === m.w; }
      p.style = m.style; p.picW = m.w;
      pic(name);
    });
    for (const p of parts.values()) if (!seen.has(p.key)) p.to = 0; // it closes, then goes
    order = [...parts.values()].sort((a, b) => a.i - b.i || (a.to ? -1 : 1));
    if (at === null) { at = 1; counted = count; }
    if (!typed) { field.value = state.width; status.textContent = ""; field.setAttribute("aria-invalid", "false"); } // whatever was wrong in the field is not in it any more
    field.style.setProperty("--n", field.value.length);
    grip.setAttribute("aria-valuenow", state.width); grip.setAttribute("aria-valuetext", `${feet(state.width)}`);
    write();
    if (!quiet) changed?.(design, `designer.html#${encode(design)}`);
    go.dataset.link = `designer.html#${encode(design)}`;
    if (!priced) price.firstElementChild.href = go.dataset.link;
    dirty = true; wake();
    return true;
  }

  // the names over the cabinets are also the buttons that change them
  function write() {
    const cabs = row.filter((m) => !m.filler);
    while (names.children.length > cabs.length) names.lastChild.remove();
    while (names.children.length < cabs.length) {
      const li = el("li"), b = el("button"), i = names.children.length;
      b.type = "button";
      b.append(el("span", "wall-tag"), el("i", "wall-swap", "Change"));
      b.firstChild.append(el("b"), el("small"));
      b.addEventListener("click", () => swap(i));
      li.append(b); names.append(li);
    }
    cabs.forEach((m, i) => {
      const b = names.children[i].firstChild, [name, cost] = b.firstChild.children;
      name.textContent = m.name; cost.textContent = priced ? money(m.price) : `${m.w}"`;
      b.setAttribute("aria-label", `${m.name}, ${m.w} inches${priced ? `, ${money(m.price)}` : ""}. Change what is inside.`);
      names.children[i].dataset.key = m.key;
    });
    lines.setAttribute("viewBox", `0 ${-(ROOM - TALL)} ${state.width} ${ROOM}`);
    lines.innerHTML = row.map((m) => { const info = moduleInfo(design.walls.back.modules[parts.get(m.key).i]); return `<g>${drawModule(m.x, m.w, { ...info.look, hinge: design.walls.back.modules[parts.get(m.key).i].hinge }, info.code, false)}</g>`; }).join("")
      + (state.crown ? `<rect class="carcass" x="0" y="${-CROWNS.flat6.h}" width="${state.width}" height="${CROWNS.flat6.h}"/>` : "");
  }

  function swap(i) {
    hand();
    const m = row.filter((r) => !r.filler)[i], to = nextStyle(m.style, m.w);
    state.swaps[i] = to;
    set(state.width);
    const now = row.filter((r) => !r.filler)[i];
    say.textContent = `${now.name}, ${now.w} inches wide${priced ? `: ${money(now.price)}` : ""}`;
  }

  // ---- hands on ----
  const looks = [...section.querySelectorAll("[data-look]")];
  const show = (real) => { state.wantReal = real ? 1 : 0; for (const b of looks) b.setAttribute("aria-pressed", String((b.dataset.look === "real") === real)); };
  const hand = () => { state.byHand = true; show(state.shown); section.classList.add("held"); wake(); };
  field.addEventListener("input", () => {
    hand();
    const w = Math.floor(+field.value * 4 + 1e-9) / 4; // a tape reading goes down to the quarter inch, never up
    if (field.value && w >= MIN_YOURS && w <= MAX_YOURS) { set(w, { typed: true }); status.textContent = ""; } else status.textContent = `Type a width between ${MIN_YOURS} and ${MAX_YOURS} inches.`;
    field.setAttribute("aria-invalid", status.textContent ? "true" : "false");
  });
  field.addEventListener("change", () => { if (!status.textContent) field.value = state.width; });
  const made = () => { try { sessionStorage.setItem("artisan-closet-made", go.dataset.link.split("#")[1]); } catch { /* private mode */ } }; // the designer keeps it as their own ("mine" in app.js)
  $("#yours").addEventListener("submit", (e) => { e.preventDefault(); if (status.textContent) return field.focus(); made(); location.href = go.dataset.link; });
  if (!priced) price.firstElementChild.addEventListener("click", made);
  crownBox.addEventListener("change", () => { hand(); state.crown = crownBox.checked; set(state.width); });
  for (const b of looks) b.addEventListener("click", () => { state.shown = b.dataset.look === "real"; hand(); });
  let hold = null;
  grip.addEventListener("pointerdown", (e) => { hand(); hold = { x: e.clientX, w: state.width, s: box.s }; grip.dataset.by = "hand"; grip.setPointerCapture(e.pointerId); grip.classList.add("on"); e.preventDefault(); grip.focus({ preventScroll: true }); });
  grip.addEventListener("pointermove", (e) => {
    if (!hold) return;
    const w = clamp(Math.round(hold.w + ((e.clientX - hold.x) * 2) / (hold.s * NEAR)), MIN_WALL, MAX_WALL); // it grows from the middle, so the edge moves half as far
    if (w !== state.width) { set(w); status.textContent = ""; }
  });
  const drop = () => { hold = null; grip.classList.remove("on"); };
  grip.addEventListener("pointerup", drop); grip.addEventListener("pointercancel", drop);
  grip.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 12, PageDown: -12 }[e.key];
    const to = e.key === "Home" ? MIN_WALL : e.key === "End" ? MAX_WALL : by ? clamp(Math.round(state.width) + by, MIN_WALL, MAX_WALL) : null;
    if (to === null) return;
    delete grip.dataset.by;
    e.preventDefault(); hand(); set(to); status.textContent = "";
  });

  // ---- where everything is ----
  // The closet is seen straight on from 50" up; the orange wall stands in front of it, so its opening looks a
  // little larger all round. x: inches from the wall's left end; y: inches from the floor.
  function look(wide) {
    const W = stage.clientWidth, H = stage.clientHeight, narrow = PHONE.matches, slim = LOW.matches;
    const head = $(".wall-head"), foot = $(".wall-foot"), top = head.offsetTop + head.offsetHeight, low = foot.offsetTop;
    const tags = narrow ? 14 : slim ? 68 : 76, room = W * (narrow ? 0.855 : 0.84), least = low - (narrow || slim ? 40 : 50); // tags: the height the names take
    // Where the orange wall meets the floor. On an upright screen there is height to spare: the floor comes up by a part of it.
    const spare = least - top - tags - (ROOM * room) / (narrow ? TO_NARROW : MAX_WALL), floor = least - Math.max(0, spare) * 0.42;
    const s = Math.min((floor - top - tags) / (ROOM * NEAR), room / (Math.max(wide, narrow ? 0 : MAX_WALL) * NEAR));
    const eye = floor - EYE * s * NEAR, mid = W / 2 - (narrow ? 8 : 0); // a little left on a phone, so the handle fits
    return { W, H, s, eye, mid, floor, narrow, x: (x, k = 1) => mid + (x - wide / 2) * s * k, y: (y, k = 1) => eye + (EYE - y) * s * k };
  }

  // ---- drawing ----
  const OAK = "#b3a18b";
  function cabinet(p, x, w, y0, y1, s) {
    const draw = (name, picW, from, to) => {
      const img = pic(name);
      cx.save();
      cx.beginPath(); cx.rect(x, y0 + (y1 - y0) * from, w, (y1 - y0) * (to - from)); cx.clip();
      if (!img) { cx.fillStyle = OAK; cx.fillRect(x, y0, w, y1 - y0); } else {
        const real = (name.startsWith("filler") ? 12 : picW) * s, k = name.startsWith("filler") ? 1 : clamp(w / real, 0.82, 1.22), wide = real * k; // stretches a little while it changes size, no more
        cx.drawImage(img, x + (w - wide) / 2, y0, wide, y1 - y0);
      }
      cx.restore();
    };
    const k = ease(p.mix);
    if (p.mix >= 1 || !p.was) draw(p.name, p.picW, 0, 1);
    else if (p.wipe) { // what is inside changes from the bottom up
      draw(p.was, p.wasW, 0, 1); draw(p.name, p.picW, 1 - k, 1);
      cx.fillStyle = "rgba(255,255,255,0.85)"; cx.fillRect(x, y0 + (y1 - y0) * (1 - k) - 1, w, 2);
    } else { draw(p.was, p.wasW, 0, 1); cx.globalAlpha = k; draw(p.name, p.picW, 0, 1); cx.globalAlpha = 1; }
  }

  function paint() {
    const wide = order.reduce((t, p) => t + p.w, 0) + Math.max(0, state.width - row.reduce((t, m) => t + m.w, 0));
    box = look(wide);
    const { W, H, s, x, y, floor, narrow } = box, dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const fill = (style, pts) => { cx.fillStyle = style; cx.beginPath(); pts.forEach(([a, b], i) => (i ? cx.lineTo(a, b) : cx.moveTo(a, b))); cx.closePath(); cx.fill(); };
    const shade = (x0, y0, x1, y1, ...stops) => { const g = cx.createLinearGradient(x0, y0, x1, y1); stops.forEach(([k, c]) => g.addColorStop(k, c)); return g; };
    const lit = state.real; // the lights inside come up with the real closet

    // the wall and the floor it stands on
    cx.fillStyle = "#ee3c24"; cx.fillRect(0, 0, W, floor);
    let g = cx.createRadialGradient(W / 2, H * 0.32, 0, W / 2, H * 0.32, Math.max(W, H) * 0.75);
    g.addColorStop(0, "rgba(255,120,84,0.28)"); g.addColorStop(0.55, "rgba(238,60,36,0)"); g.addColorStop(1, "rgba(150,24,8,0.3)");
    cx.fillStyle = g; cx.fillRect(0, 0, W, floor);
    cx.fillStyle = shade(0, floor, 0, H, [0, "#b52a14"], [0.12, "#c5311a"], [1, "#dc3821"]); cx.fillRect(0, floor, W, H - floor);

    // the recess
    const [a, b] = [x(0, NEAR), x(wide, NEAR)], top = y(ROOM, NEAR), [c, d] = [x(0), x(wide)], t = y(ROOM), f = y(0);
    fill("#a82612", [[a, top], [b, top], [b, floor], [a, floor]]);
    fill(shade(0, top, 0, t, [0, "#b92b15"], [1, lit > 0.5 ? "#d5452c" : "#a92612"]), [[a, top], [b, top], [d, t], [c, t]]);
    fill(shade(a, 0, c, 0, [0, "#cf351e"], [1, lit > 0.5 ? "#f2694b" : "#c02f19"]), [[a, top], [c, t], [c, f], [a, floor]]);
    fill(shade(b, 0, d, 0, [0, "#cf351e"], [1, lit > 0.5 ? "#f2694b" : "#c02f19"]), [[b, top], [d, t], [d, f], [b, floor]]);
    fill(shade(0, f, 0, floor, [0, "#8f1f0d"], [1, "#b52a14"]), [[a, floor], [c, f], [d, f], [b, floor]]);

    // the closet, real as far as the light has come
    const edge = c + (d - c) * state.real, h = y(TALL);
    cx.fillStyle = "#b22913"; cx.fillRect(c, t, d - c, f - t);
    if (state.real > 0) {
      cx.save();
      cx.beginPath(); cx.rect(c, t - 1, edge - c, f - t + 2); cx.clip();
      let at2 = 0;
      for (const p of order) { if (p.w > 0.02) cabinet(p, c + at2 * s, p.w * s, h, f, s); at2 += p.w; }
      const crown = state.crown && pic("crown-96");
      if (crown) for (let q = 0; q < wide; q += 96) { const n = Math.min(96, wide - q); cx.drawImage(crown, 0, 0, (crown.width * n) / 96, crown.height, c + q * s, t, n * s + 0.5, h - t); }
      cx.fillStyle = shade(0, t, 0, t + 26 * s, [0, "rgba(20,8,4,0.34)"], [1, "rgba(20,8,4,0)"]); cx.fillRect(c, t, d - c, 26 * s); // the soffit keeps the light off the top
      for (const [p0, p1] of [[c, c + 5 * s], [d, d - 5 * s]]) { cx.fillStyle = shade(p0, 0, p1, 0, [0, "rgba(20,8,4,0.3)"], [1, "rgba(20,8,4,0)"]); cx.fillRect(Math.min(p0, p1), t, 5 * s, f - t); }
      cx.restore();

      // Its reflection in the floor and the light it throws there: drawn small, so both come out soft.
      const pad = 90, gw = b - a + 2 * pad, gh = H - floor, k = 0.1, on = (paint) => {
        glass.width = Math.max(1, Math.round(gw * k)); glass.height = Math.max(1, Math.round(gh * k)); // also wipes it
        gx.setTransform(glass.width / gw, 0, 0, glass.height / gh, 0, 0);
        paint();
        cx.imageSmoothingQuality = "high";
        cx.drawImage(glass, a - pad, floor, gw, gh);
      };
      cx.save();
      cx.beginPath(); cx.rect(0, floor, state.real < 1 ? edge : W, gh); cx.clip();
      on(() => {
        gx.save(); gx.translate(pad, gh); gx.scale(1, -1);
        gx.drawImage(canvas, c * dpr, (f - gh) * dpr, (d - c) * dpr, gh * dpr, 0, 0, b - a, gh);
        gx.restore();
        gx.globalCompositeOperation = "destination-in";
        g = gx.createLinearGradient(0, 0, 0, gh * 0.92); g.addColorStop(0, "rgba(0,0,0,0.42)"); g.addColorStop(0.5, "rgba(0,0,0,0.13)"); g.addColorStop(1, "rgba(0,0,0,0)");
        gx.fillStyle = g; gx.fillRect(0, 0, gw, gh); gx.globalCompositeOperation = "source-over";
      });
      cx.globalCompositeOperation = "lighter";
      on(() => { for (let i = 0; i < 6; i++) { const wider = 12 + i * 13, far = 18 + i * 14; g = gx.createLinearGradient(0, 0, 0, far); g.addColorStop(0, `rgba(255,170,110,${0.036 * state.real})`); g.addColorStop(1, "rgba(255,176,120,0)"); gx.fillStyle = g; gx.beginPath(); gx.moveTo(pad, 0); gx.lineTo(gw - pad, 0); gx.lineTo(gw - pad + wider, far); gx.lineTo(pad - wider, far); gx.closePath(); gx.fill(); } });
      cx.restore();
    }
    cx.fillStyle = shade(0, floor - 1, 0, floor + 7, [0, "rgba(70,10,0,0.5)"], [1, "rgba(70,10,0,0)"]);
    cx.fillRect(0, floor - 1, a, 8); cx.fillRect(b, floor - 1, W - b, 8);
    if (state.real > 0 && state.real < 1) { cx.fillStyle = "#fff"; cx.fillRect(edge - 1.5, t - 14, 3, f - t + 28); }

    // the same wall as a drawing, where the light has not come yet
    Object.assign(lines.style, { left: `${c}px`, top: `${t}px`, width: `${d - c}px`, height: `${f - t}px`, clipPath: `inset(-2px -2px -2px ${state.real * 100}%)`, visibility: state.real >= 1 ? "hidden" : "visible" });

    // the words and handles around it
    let q = 0;
    const small = Math.min(...order.filter((p) => p.to && !p.m.filler).map((p) => p.to)) * s;
    names.classList.toggle("tight", narrow || small < 70);
    for (const p of order) {
      if (p.to && !p.m.filler) {
        const li = [...names.children].find((n) => n.dataset.key === p.key);
        if (li) Object.assign(li.style, { left: `${c + q * s}px`, width: `${Math.max(0, p.w * s)}px`, top: `${t}px`, height: `${f - t}px`, opacity: p.w > p.to * 0.6 ? 1 : 0 });
      }
      q += p.w;
    }
    Object.assign(grip.style, { left: `${b}px`, top: `${top}px`, height: `${floor - top}px` });
    Object.assign(dim.style, { left: `${a}px`, width: `${b - a}px`, top: `${floor + (narrow ? 12 : 18)}px` });
    dim.firstElementChild.textContent = feet(state.width);
    if (priced) price.textContent = money(counted);
  }

  // ---- time ----
  let running = false, looping = false, last = 0;
  wake = () => { dirty = true; if (running && !looping) { looping = true; last = performance.now(); requestAnimationFrame(tick); } };
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!running) { looping = false; return; }
    if (!state.byHand && !calm) { // until someone takes hold of it, scrolling builds the wall and stretches it
      const p = progress();
      if (p > 0.1 !== !!state.wantReal) show(p > 0.1);
      const w = Math.round(FROM + ((box?.narrow ? TO_NARROW : TO) - FROM) * ease(clamp((p - 0.24) / 0.5)));
      if (w !== state.width) set(w);
    }
    const pull = 1 - Math.exp(-dt * 13);
    let busy = false;
    for (const p of [...parts.values()]) {
      const w = toward(p.w, p.to, calm ? 1 : pull, 0.02);
      if (w !== p.w) { p.w = w; busy = true; }
      if (p.mix < 1) { p.mix = calm ? 1 : Math.min(1, p.mix + dt / (p.wipe ? 0.55 : 0.24)); busy = true; }
      if (!p.to && p.w < 0.03) { parts.delete(p.key); order = order.filter((o) => o !== p); }
    }
    if (state.real !== state.wantReal) { state.real = calm ? state.wantReal : clamp(state.real + (dt / 0.9) * Math.sign(state.wantReal - state.real)); busy = true; }
    const sum = toward(counted, count, calm ? 1 : pull * 0.8, 0.5);
    if (sum !== counted) { counted = sum; busy = true; }
    if (dirty || busy) paint();
    dirty = false;
    requestAnimationFrame(tick);
  }
  new IntersectionObserver((seen) => { running = seen.at(-1).isIntersecting; if (running) wake(); }, { rootMargin: "60px 0px" }).observe(section);
  new ResizeObserver(() => { dirty = true; wake(); }).observe(stage);
  document.fonts?.addEventListener?.("loadingdone", wake);
  // the pictures a stretching wall runs through, fetched a little before it comes into view
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    if (navigator.connection?.saveData) return;
    for (let w = FROM; w <= TO; w++) picturesOf(rowOf(wallFor(w))).forEach(pic);
    pic("crown-96");
  }, { rootMargin: "150% 0px" }).observe(section);

  if (calm) state.width = 100;
  show(calm);
  set(state.width);
  section.classList.add("live");
  return { get design() { return design; }, set };
}
