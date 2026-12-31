// The room on the Slab Oak page. It opens on the floor plan of the finished room, with a pointer to the name of
// each cabinet. Scrolling stands the plan up into the real room, comes down to the door, walks in, and rests at
// each wall, where the cabinets are labeled again up close. It was all drawn ahead of time, picture by picture,
// with real light and shadow (js/roomshot.js), so it looks the same on every phone and laptop. The plan is an
// ordinary <img>; the pictures after it arrive from coarse to fine, so scrolling works after the first few and
// gets smoother as the others land. At a stop a larger, sharper picture takes over.
import { FRAMES, STOPS } from "./roomframes.js";
import { planNames, roomLabels } from "./roomlabels.js";
import { drawPlan } from "./drawplan.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const net = navigator.connection;
const light = !!net && (net.saveData || /2g/.test(net.effectiveType || ""));
const AHEAD = 8;  // pictures decoded in front of the one on screen
const KEEP = 14;  // and kept around it; decoded pictures are big, so the rest wait as files

// The moments run from the plan (-1) through the whole room from above (-0.5) and the door (0) to the last view.
const PLAN = -1, END = 1;
const RESTS = [PLAN, ...Object.values(STOPS), END];
// How far down the section (0 to 1) each moment comes. The captions' data-sc-cue in slab-oak.html follow these (counted
// there from where the doors begin to open over the plan: LAP in js/slab-oak.js).
const PATH = [
  [0.006, PLAN], [0.165, STOPS.house], [0.235, STOPS.house], [0.345, STOPS.door], [0.395, STOPS.door],
  [0.495, STOPS.back], [0.57, STOPS.back], [0.655, STOPS.left], [0.725, STOPS.left], [0.81, STOPS.right], [0.875, STOPS.right], [0.96, END],
];
const WALL = -0.085; // from here the hall's dark wall stands behind the top bar; before it is paper

const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (t) => t * t * (3 - 2 * t);
const moment = (p) => {
  let i = 0;
  while (i < PATH.length - 2 && p > PATH[i + 1][0]) i++;
  const [a, x] = PATH[i], [b, y] = PATH[i + 1], t = clamp((p - a) / (b - a));
  const soft = y > 0 ? 0.75 : 0.15; // the opening's own pictures already start and stop gently
  return x + (y - x) * (ease(t) * soft + t * (1 - soft));
};
const nearest = (ts, t) => {
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  return t - ts[lo] < ts[hi] - t ? lo : hi;
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const svg = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

// section: the pinned section. plate: the box inside it that is exactly the size and place of the pictures.
// progress(): how far through the section the page has scrolled, 0 to 1. dark(on): what stands behind the top
// bar has gone from paper to wall. when(): the plan is in sight, so that it may draw itself.
export function walkIn({ section, plate, progress, dark, when = () => true }) {
  const stage = section.querySelector("[data-sc-stage]"), drawing = plate.querySelector(".walk-plan"), lines = plate.querySelector(".walk-lines");
  const layer = (e) => { plate.insertBefore(e, lines); return e; };
  const canvas = layer(el("canvas", "walk-pic")), cx = canvas.getContext("2d", { alpha: false });
  const sharp = Object.fromEntries([...Object.keys(STOPS), "end"].map((k) => { const i = layer(el("img", "walk-pic walk-sharp")); i.alt = ""; i.decoding = "async"; return [k, i]; }));
  canvas.setAttribute("aria-hidden", "true");
  const tall = matchMedia("(max-aspect-ratio: 17/20)");
  const begun = performance.now();
  let run = 0; // counts up when the screen turns, so late arrivals for the other shape are dropped
  let set, kind, files, ready, busy, at = null, shown, dir, isDark = null, near = 0, last = 0;
  let opened = false, pen = null, drawnAt = null; // the plan drawing itself

  // ---- the names around the plan ----
  // Each has a pointer to its cabinet. Both ends are places in the room, so the names ride along while the
  // plan stands up. Their lines break to fit beside the plan, and beside the whole room too where that can be
  // done, and stay that way, so nothing reflows on the move. A name that no longer fits between the walls and
  // the edge of the screen steps out.
  const nameList = plate.querySelector(".walk-names");
  const names = planNames().map((n, i) => {
    const li = el("li", `name ${n.side}`), lead = svg("g", { class: "lead" });
    li.append(el("b", "", n.name), el("small", "", `${n.code} · ${n.size}`));
    const parts = n.to.map(() => [svg("path", { pathLength: 1 }), svg("circle", { r: 4.5 })]);
    lead.append(...parts.flat());
    lines.append(lead); nameList.append(li);
    return { ...n, li, lead, parts, wide: 0, after: 0.3 + i * 0.058, on: false };
  });
  const width = svg("g", { class: "dim" }); // the plan's one measurement
  width.append(svg("path", {}), svg("text", {}));
  width.lastChild.textContent = "12 ft";
  lines.append(width);

  // a spot on the plan (inches from the back left corner) in pixels of the plate, in the picture with level `m`
  const spot = (m, [x, , z], w, h) => { const k = m[6] * x + m[7] * z + 1; return [((m[0] * x + m[1] * z + m[2]) / k) * w, ((m[3] * x + m[4] * z + m[5]) / k) * h]; };
  let placed = "", fitted = "", gap = 0;
  document.fonts?.addEventListener?.("loadingdone", () => { placed = fitted = ""; }); // the names measure differently in the page's own font
  function place(i, t, drawn) {
    const m = set.level[i], w = plate.offsetWidth, h = plate.offsetHeight, left = plate.offsetLeft, W = stage.clientWidth;
    const now = [kind, i, t, drawn, w, h, left, W].join();
    if (now === placed) return;
    placed = now;
    let n = 0;
    if (m) {
      const beside = (e, x) => (e.side === "left" ? left + x : W - left - x) - 9; // from the name's end to just short of the edge
      if (fitted !== (fitted = [kind, w, h, W].join())) {
        nameList.classList.toggle("brief", w < 1150); // no room for the codes
        const r = document.createRange(), text = (c) => { r.selectNodeContents(c); return r.getBoundingClientRect().width; }; // the words themselves, not their box
        const fit = (e, most) => { e.li.style.maxWidth = `${Math.max(0, most).toFixed(1)}px`; e.wide = Math.max(...[...e.li.children].map(text)); };
        const x = (e, k = 0) => spot(set.level[k], e.end, w, h)[0], house = set.ts.indexOf(STOPS.house);
        const [first, mid, last] = names.filter((e) => e.side === "up"), apart = (x(last) - x(first)) / 2;
        fit(first, apart * 0.8); fit(last, apart * 0.8);
        for (const e of names) if (e.side !== "up") {
          const here = beside(e, x(e)), there = beside(e, x(e, house));
          fit(e, Math.min(here, there));
          if (e.wide > there) fit(e, here);
        }
        fit(mid, 2 * (apart - (W > 600 ? 14 : 8)) - Math.max(first.wide, last.wide)); // between the other two
        gap = parseFloat(getComputedStyle(width.lastChild).fontSize) * 1.8;
      }
      for (const e of names) {
        const [x, y] = spot(m, e.end, w, h);
        e.li.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        e.to.forEach((q, k) => { const [a, b] = spot(m, q, w, h), [path, dot] = e.parts[k]; path.setAttribute("d", `M${x.toFixed(1)} ${y.toFixed(1)}L${a.toFixed(1)} ${b.toFixed(1)}`); dot.setAttribute("cx", a.toFixed(1)); dot.setAttribute("cy", b.toFixed(1)); });
        const on = t < STOPS.house + 0.025 && drawn > e.after && (e.side === "up" || beside(e, x) > e.wide - 1);
        if (on !== e.on) { e.on = on; e.li.style.setProperty("--i", n); e.lead.style.setProperty("--i", n++); e.li.classList.toggle("on", on); e.lead.classList.toggle("on", on); }
      }
      const [a, y] = spot(m, [0, 0, 152], w, h), [b] = spot(m, [144, 0, 152], w, h), c = (a + b) / 2;
      width.firstChild.setAttribute("d", `M${a} ${y}H${c - gap}M${c + gap} ${y}H${b}M${a} ${y - 5}v10M${b} ${y - 5}v10`);
      width.lastChild.setAttribute("x", c); width.lastChild.setAttribute("y", y + 4.5);
    } else for (const e of names) if (e.on) { e.on = false; e.li.classList.remove("on"); e.lead.classList.remove("on"); }
    width.classList.toggle("on", t < PLAN + 0.012 && drawn > 0.86);
  }

  // ---- labels up close ----
  const list = plate.querySelector(".walk-labels");
  const labels = roomLabels().map((l) => {
    const li = el("li", `pin ${l.tag}`), card = el("span", "pin-card");
    card.append(el("b", "", l.name), el("small", "", `${l.code} · ${l.size}`));
    li.append(el("i", "pin-dot"), card);
    list.append(li);
    return { ...l, li, on: false };
  });
  // Each tag sits over its cabinet in whichever picture is showing. A tag that would leave the screen, or
  // run into the top bar or the words, turns to the other side of its pin or stays away.
  function pins(i, t) {
    const box = plate.getBoundingClientRect(), view = stage.getBoundingClientRect(), W = view.width;
    const words = [...section.querySelectorAll(".walk-text")].filter((e) => +e.style.opacity > 0.3).map((e) => ({ top: e.offsetTop, right: Math.max(...[...e.children].map((c) => c.getBoundingClientRect().right)) - view.left }));
    const clear = (x, half, low) => low < view.height - 12 && words.every((w) => low < w.top - 6 || (W >= 860 && x - half > w.right + 6));
    const taken = [];
    let n = 0;
    for (const l of labels) {
      const track = set.pins[l.stop], p = track.at[l.unit]?.[i - track.from];
      let on = !!p && Math.abs(t - STOPS[l.stop]) < (l.on ? 0.022 : 0.012) && !(l.wide && kind === "m");
      if (p) {
        l.li.style.left = `${p[0] * 100}%`; l.li.style.top = `${p[1] * 100}%`;
        const card = l.li.lastElementChild, half = card.offsetWidth / 2, reach = card.offsetHeight + 34;
        const x = box.left - view.left + p[0] * box.width, y = box.top - view.top + p[1] * box.height;
        const mid = Math.max(half + 10, Math.min(W - half - 10, x)); // the card stays inside the edges
        l.li.style.setProperty("--shift", `${mid - x}px`);
        const up = y - reach > 74 && clear(mid, half, y + 6), down = y > 80 && clear(mid, half, y + reach);
        if (x < 14 || x > W - 14 || !(up || down)) on = false;
        else if (!l.on) l.li.className = `pin ${(l.tag === "up" ? up : !down) ? "up" : "down"}`;
        const top = l.li.classList.contains("up") ? y - reach : y + 34, card4 = [mid - half - 6, top - 6, mid + half + 6, top + reach - 28];
        if (on && taken.some((o) => card4[0] < o[2] && card4[2] > o[0] && card4[1] < o[3] && card4[3] > o[1])) on = false;
        if (on) taken.push(card4);
      }
      if (on !== l.on) { l.on = on; l.li.style.setProperty("--i", n++); l.li.classList.toggle("on", on); }
    }
  }

  // ---- pictures ----
  const start = () => {
    run++;
    kind = tall.matches ? "m" : "d";
    set = FRAMES[kind];
    ready?.forEach((b) => b.close());
    files = []; ready = new Map(); busy = new Set(); at = null; shown = -1; dir = 1;
    canvas.width = set.w; canvas.height = set.h;
    canvas.style.opacity = 0;
    for (const [k, i] of Object.entries(sharp)) { i.classList.remove("on"); i.removeAttribute("src"); i.dataset.src = `img/room/${kind}/${k}.webp`; }
    open(run);
    load(run);
  };

  const putDown = () => { pen?.play.free(); pen?.canvas.remove(); pen = null; drawing.style.opacity = 1; };
  // The plan draws itself once, for someone who starts at the top; otherwise it is simply there.
  async function open(mine) {
    putDown();
    if (!calm && !opened) {
      drawing.style.opacity = "";
      const c = el("canvas", "walk-pic walk-pen");
      c.setAttribute("aria-hidden", "true");
      // draw at the size it shows, no larger
      const k = Math.min(1, (plate.offsetWidth * Math.min(2, devicePixelRatio)) / set.big[0]);
      c.width = Math.round(set.big[0] * k); c.height = Math.round(set.big[1] * k);
      try {
        const paper = getComputedStyle(section).backgroundColor.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255);
        const play = await drawPlan(c, { plan: `img/room/${kind}/plan.webp`, map: `img/room/${kind}/map.webp`, paper });
        // the page lets the plan show by itself when this takes too long; then it is too late to draw it
        if (mine !== run || (when() && performance.now() - begun > 2900) || progress() > PATH[0][0]) play.free();
        else { play.draw(0); layer(c); pen = { play, canvas: c }; drawing.style.opacity = 0; }
      } catch (e) { console.warn("The plan shows without drawing itself.", e); }
    }
    if (mine !== run) return;
    opened = true;
    section.classList.add("open"); // from here on this file shows the plan
  }

  // Six at a time, from where the reader is outward: every twelfth picture reaches far ahead, the ones between
  // them follow close behind. So the opening comes first for someone who starts at the top, and the wall in
  // view for someone who comes back halfway down.
  async function load(mine) {
    const left = new Map(), dirName = kind; // picture -> how long it can wait, counted in pictures
    if (calm || light) for (const t of RESTS) left.set(nearest(set.ts, t), 0);
    else set.ts.forEach((t, i) => left.set(i, i % 12 === 0 ? 0 : i % 4 === 0 ? 40 : i % 2 === 0 ? 80 : 120));
    const pick = () => {
      const here = nearest(set.ts, at ?? PLAN);
      let first = -1, least = Infinity;
      for (const [i, wait] of left) { const cost = wait + Math.abs(i - here); if (cost < least) { least = cost; first = i; } }
      left.delete(first);
      return first;
    };
    const next = async () => {
      while (left.size && mine === run) {
        const i = pick();
        try {
          const r = await fetch(`img/room/${dirName}/${String(i).padStart(3, "0")}.webp`);
          if (r.ok && mine === run) files[i] = await r.blob();
        } catch { /* a missing picture is skipped; its neighbours stand in */ }
      }
    };
    await Promise.all(Array.from({ length: 6 }, next));
  }

  const decode = (i) => {
    if (!files[i] || ready.has(i) || busy.has(i)) return;
    const mine = run;
    busy.add(i);
    createImageBitmap(files[i]).then((b) => {
      if (mine !== run) { b.close(); return; }
      busy.delete(i);
      ready.set(i, b);
    }, () => { if (mine === run) { busy.delete(i); files[i] = undefined; } });
  };
  const closest = (has, i) => {
    for (let k = 0; k < set.ts.length; k++) {
      if (has(i - k)) return i - k;
      if (has(i + k)) return i + k;
    }
    return -1;
  };

  const tick = (now) => {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
    last = now;

    // where the scroll has come to
    let to = moment(progress());
    if (calm || light) to = RESTS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
    if (at === null || calm) at = to;
    if (Math.abs(to - at) > 1e-4) dir = Math.sign(to - at);
    at += (to - at) * (1 - Math.exp(-dt * 11)); // a wheel's jumps become a walk
    if (Math.abs(to - at) < 4e-4) at = to;
    const want = nearest(set.ts, at);

    // the plan drawing itself
    let drawn = opened ? 1 : 0;
    if (pen) {
      if (when()) drawnAt ??= now;
      drawn = at > PLAN || pen.play.lost ? 1 : drawnAt == null ? 0 : clamp((now - drawnAt) / 2800);
      if (drawn < 1) pen.play.draw(drawn); else putDown();
    }

    // decode what is on screen and what comes next in the direction of travel
    const have = closest((k) => !!files[k], want);
    if (have >= 0) decode(have);
    for (let k = 1; k <= AHEAD; k++) decode(want + k * dir);
    decode(want - dir);
    for (const [k, b] of ready) if (Math.abs(k - want) > KEEP && k !== shown) { b.close(); ready.delete(k); }

    const best = closest((k) => ready.has(k), want);
    if (best >= 0 && best !== shown) {
      cx.drawImage(ready.get(best), 0, 0, set.w, set.h);
      shown = best;
    }
    const moving = shown >= 0 && at > PLAN; // at rest on the plan the sharp drawing itself shows
    canvas.style.opacity = moving ? 1 : 0;

    // From the plan to the whole room there is only paper around the picture, so it may stand smaller than the
    // screen to leave room for the names; at the door it fills the screen.
    const close = ease(clamp((at - STOPS.house) / 0.16));
    if (close !== near) { near = close; plate.style.setProperty("--near", near.toFixed(4)); }
    const wall = at > WALL;
    if (isDark !== wall) { isDark = wall; dark(wall); }

    // at a stop, the sharp picture and the labels
    for (const [k, i] of Object.entries(sharp)) {
      const far = Math.abs(at - (STOPS[k] ?? END));
      if (far < 0.2 && i.dataset.src && !i.src && files.filter(Boolean).length > 9) i.src = i.dataset.src;
      i.classList.toggle("on", far < 0.0015 && i.complete && i.naturalWidth > 0);
    }
    place(moving ? shown : 0, moving ? set.ts[shown] : PLAN, drawn);
    if (shown >= 0) pins(shown, at);
  };

  let running = false;
  new IntersectionObserver((seen) => {
    const on = seen.at(-1).isIntersecting; // several can come at once: the last one is how it is now
    if (on === running) return;
    running = on;
    if (running) requestAnimationFrame(tick);
  }, { rootMargin: "50px 0px" }).observe(section);
  tall.addEventListener("change", start);
  start();
}
