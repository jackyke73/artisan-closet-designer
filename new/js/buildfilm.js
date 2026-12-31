// The top of the landing page: a floor plan that is built into a finished closet as the page scrolls. The
// walls stand up, the cabinets rise out of the plan one at a time, each with a pointer to its name, and the
// order on the left adds up with them; then the eye comes down into the room. It was all drawn ahead of time,
// picture by picture (js/buildshot.js), so it looks the same on every phone and laptop. The first picture is an
// ordinary <img>; the rest arrive from coarse to fine, so scrolling works after the first few and gets
// smoother as the others land. When the reader stops, the film finishes the step it is in and rests there on a
// larger, sharper picture, so no cabinet is ever left half risen.
import { FILM } from "./buildframes.js";
import { BEATS, CABINETS, HOUSE, INSIDE, NAME_AT, PLAN, RISE, STILLS, TOPS, below, orderLines, risen } from "./buildplan.js";
import { drawPlan } from "./drawplan.js";
import { money, exact } from "./pricing.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const net = navigator.connection;
const light = !!net && (net.saveData || /2g/.test(net.effectiveType || ""));
const AHEAD = 8;  // pictures decoded in front of the one on screen
const KEEP = 14;  // and kept around it; decoded pictures are big, so the rest wait as files
const BUILT = RISE.at(-2)[2]; // the last cabinet is in place

// How far down the section (0 to 1) each moment comes. The captions' data-sc-cue in index.html follow these.
const PATH = [[0.008, PLAN], [0.1, RISE[0][2]], [0.56, BUILT], [0.63, HOUSE], [0.71, HOUSE], [0.9, INSIDE]];

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const moment = (p) => {
  let i = 0;
  while (i < PATH.length - 2 && p > PATH[i + 1][0]) i++;
  const [a, x] = PATH[i], [b, y] = PATH[i + 1], t = clamp((p - a) / (b - a));
  return x + (y - x) * (i === PATH.length - 2 ? t * t * (3 - 2 * t) : t);
};
// Where the film settles from moment s: on to the end of a step that is well under way, else back to its start.
const settle = (s) => {
  let i = 0;
  while (i < BEATS.length - 2 && s >= BEATS[i + 1]) i++;
  const a = BEATS[i], b = BEATS[i + 1];
  if (b === INSIDE && s > a + 0.012) return s > b - 0.02 ? b : s; // on the way in, stop anywhere
  return (s - a) / (b - a) > 0.3 ? b : a;
};
const nearest = (ts, t) => {
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
  return t - ts[lo] < ts[hi] - t ? lo : hi;
};
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const svg = (tag, attrs) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };

// section: the pinned section. plate: the box inside it that is exactly the size and place of the pictures.
// order: the order's list, one line for each part, already written in the page. progress(): how far through the
// section the page has scrolled, 0 to 1. inside(on): the room now fills the screen. priced: whether prices show.
export function buildFilm({ section, plate, order, priced, progress, inside }) {
  const stage = section.firstElementChild, drawing = plate.querySelector(".film-plan"), lines = plate.querySelector(".film-lines");
  const layer = (e) => { plate.insertBefore(e, lines); return e; };
  const canvas = layer(el("canvas", "film-pic")), cx = canvas.getContext("2d", { alpha: false });
  canvas.setAttribute("aria-hidden", "true");
  const sharp = STILLS.slice(1).map((k, i) => { const e = layer(el("img", "film-pic film-sharp")); e.alt = ""; e.decoding = "async"; return { k, s: BEATS[i + 1], e }; });
  const tall = matchMedia("(max-aspect-ratio: 17/20)");
  let run = 0; // counts up when the screen turns, so late arrivals for the other shape are dropped
  let set, kind, files, ready, busy, at = null, shown, dir, near = 0, last = 0, still = 0, was = -1, isIn = null;
  let opened = section.classList.contains("open"), pen = null, drawnAt = null; // the plan drawing itself

  // The captions share one place on the screen, and one that has faded out still lies there: only the one that is
  // up may be clicked (.up in css/home.css).
  const captions = [...section.querySelectorAll("[data-sc-cue]")].map((e) => { const [from, to] = e.dataset.scCue.split(" ").map(Number); return { e, from, to }; });

  // ---- names ----
  const { lines: items, total } = orderLines();
  const list = plate.querySelector(".film-names");
  const names = CABINETS.map((part, i) => {
    const item = items.find((x) => x.part === part), li = el("li", `name ${part.startsWith("left") ? "left" : "up"}`);
    li.dataset.part = part;
    li.append(el("b", "", item.name), el("small", "", priced ? money(item.price) : item.code));
    const lead = svg("g", { class: "lead" }), path = svg("path", { pathLength: 1 }), dot = svg("circle", { r: 4.5 });
    lead.append(path, dot); lines.append(lead); list.append(li);
    return { part, li, lead, path, dot, after: 0.34 + i * 0.075, on: false, state: "" };
  });
  const dims = [["12 ft", [0, 0, 138], [144, 0, 138]], ["10 ft", [162, 0, 0], [162, 0, 120]]].map(([words, a, b]) => {
    const g = svg("g", { class: "dim" }), path = svg("path", {}), text = svg("text", {});
    text.textContent = words; g.append(path, text); lines.append(g);
    return { g, path, text, a, b };
  });

  // a place in the room (inches) in pixels of the plate, in the picture with camera `m`; null behind the eye
  const spot = (m, [x, y, z], w, h) => { const k = m[8] * x + m[9] * y + m[10] * z + 1; return k > 0.05 ? [((m[0] * x + m[1] * y + m[2] * z + m[3]) / k) * w, ((m[4] * x + m[5] * y + m[6] * z + m[7]) / k) * h] : null; };
  let placed = "";
  document.fonts?.addEventListener?.("loadingdone", () => { placed = ""; }); // the names measure differently in the page's own font
  function place(i, s, drawn) {
    const m = set.at[i], w = plate.offsetWidth, h = plate.offsetHeight, left = plate.offsetLeft, top = plate.offsetTop, W = stage.clientWidth;
    const now = [kind, i, s.toFixed(4), drawn, w, h, left, top, W].join();
    if (now === placed) return;
    placed = now;
    const flat = s < 0.03, narrow = kind === "m" || stage.clientHeight <= 520; // upright or on its side, a phone has little room
    let n = 0;
    const marks = names.map((e) => {
      const up = risen(e.part, s), [a, b] = RISE.find((r) => r[0] === e.part).slice(1), rising = s > a + 0.004 && s <= b + 0.004;
      const [tx, ty, tz] = TOPS[e.part], tip = spot(m, [tx, Math.max(0, ty - below(e.part, s)), tz], w, h);
      let [x, y, z] = NAME_AT[e.part];
      if (narrow && flat) { if (x < 0) x = -8; if (z < 0) { z = -9; x += e.part === "back0" ? -13 : 0; } } // so the names come close to the plan
      const over = narrow && !flat, end = spot(m, [x, y, z], w, h);
      e.li.classList.toggle("over", over); // before it is measured: over the cabinets it is larger
      const wide = e.li.offsetWidth, tall = e.li.offsetHeight;
      const on = !!tip && !!end && s < HOUSE + 0.035 && drawn > e.after && (!over || rising); // a phone shows one name at a time once the walls stand
      if (on && over) { // above the cabinet, inside the screen, clear of the top bar
        const half = wide / 2 + 12;
        end[0] = clamp(tip[0], half - left, W - half - left); end[1] = Math.max(112 - top, tip[1] - 64);
      }
      return { e, up, rising, tip, end, wide, tall, over, on, side: e.part.startsWith("left") };
    });
    // the names beside the left wall come one below the other, and on a low screen they would touch
    marks.filter((k) => k.side && k.on && !k.over).sort((p, q) => p.end[1] - q.end[1]).forEach((k, i, all) => { if (i) k.end[1] = Math.max(k.end[1], all[i - 1].end[1] + (all[i - 1].tall + k.tall) / 2); });
    for (const { e, up, rising, tip, end, wide, over, side, ...mark } of marks) {
      let { on } = mark;
      if (on) {
        e.li.style.transform = `translate(${end[0].toFixed(1)}px, ${end[1].toFixed(1)}px)`;
        e.path.setAttribute("d", `M${end[0].toFixed(1)} ${end[1].toFixed(1)}L${tip[0].toFixed(1)} ${tip[1].toFixed(1)}`);
        e.dot.setAttribute("cx", tip[0].toFixed(1)); e.dot.setAttribute("cy", tip[1].toFixed(1));
        // a name that would leave the screen steps out
        const x0 = left + end[0] - (side && !over ? wide + 6 : wide / 2), x1 = x0 + wide;
        if (x0 < 2 || x1 > W - 2) on = narrow && flat ? x0 > -4 : false;
      }
      const state = flat ? "" : rising ? "now" : up > 0.99 ? "" : "later";
      if (state !== e.state) { e.state = state; for (const el2 of [e.li, e.lead]) { el2.classList.toggle("now", state === "now"); el2.classList.toggle("later", state === "later"); } }
      if (on !== e.on) { e.on = on; e.li.style.setProperty("--i", n); e.lead.style.setProperty("--i", n++); e.li.classList.toggle("on", on); e.lead.classList.toggle("on", on); }
    }
    for (const d of dims) {
      const a = spot(m, d.a, w, h), b = spot(m, d.b, w, h), across = d.a[0] !== d.b[0], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], gap = 26;
      d.path.setAttribute("d", across ? `M${a[0]} ${a[1]}H${c[0] - gap}M${c[0] + gap} ${a[1]}H${b[0]}M${a[0]} ${a[1] - 5}v10M${b[0]} ${a[1] - 5}v10` : `M${a[0]} ${a[1]}V${c[1] - 14}M${a[0]} ${c[1] + 14}V${b[1]}M${a[0] - 5} ${a[1]}h10M${a[0] - 5} ${b[1]}h10`);
      d.text.setAttribute("x", c[0]); d.text.setAttribute("y", c[1] + 4.5);
      d.g.classList.toggle("on", s < 0.012 && drawn > 0.9 && b[0] + left < W - 14);
    }
  }

  // ---- the order ----
  const rows = items.map((item) => ({ ...item, row: order.querySelector(`[data-part="${item.part}"]`), span: RISE.find((r) => r[0] === item.part).slice(1) }));
  const room = order.querySelector("[data-part=room]"), sum = order.querySelector("[data-total]");
  let summed = "";
  function tally(s) {
    let so = 0;
    for (const r of rows) {
      const k = clamp((s - r.span[0] - 0.012) / (r.span[1] - r.span[0] - 0.02));
      so += r.price * k;
      r.row.classList.toggle("on", k > 0.02); r.row.classList.toggle("now", k > 0.02 && s < r.span[1] + 0.004);
    }
    room.classList.toggle("on", s > 0.05); room.classList.toggle("now", s > 0.05 && s < 0.144);
    if (!priced) return;
    const text = exact(s >= rows.at(-1).span[1] - 0.004 ? total : so);
    if (text !== summed) sum.textContent = summed = text;
  }

  // ---- pictures ----
  const start = () => {
    run++;
    kind = tall.matches ? "m" : "d";
    set = FILM[kind];
    ready?.forEach((b) => b.close());
    files = []; ready = new Map(); busy = new Set(); at = null; shown = -1; dir = 1;
    canvas.width = set.w; canvas.height = set.h;
    canvas.style.opacity = 0;
    for (const x of sharp) { x.e.classList.remove("on"); x.e.removeAttribute("src"); x.from = `img/opening/${kind}/${x.k}.webp`; }
    open(run);
    load(run);
  };

  const putDown = () => { pen?.play.free(); pen?.canvas.remove(); pen = null; drawing.style.opacity = 1; };
  // The plan draws itself once, for someone who starts at the top; otherwise it is simply there.
  async function open(mine) {
    putDown();
    if (!calm && !opened) {
      drawing.style.opacity = "";
      const c = el("canvas", "film-pic film-pen");
      c.setAttribute("aria-hidden", "true");
      const k = Math.min(1, (plate.offsetWidth * Math.min(2, devicePixelRatio)) / set.big[0]); // the size it shows at, no larger
      c.width = Math.round(set.big[0] * k); c.height = Math.round(set.big[1] * k);
      try {
        const paper = getComputedStyle(section).backgroundColor.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255);
        const play = await drawPlan(c, { plan: `img/opening/${kind}/plan.webp`, map: `img/opening/${kind}/map.webp`, paper });
        // the page lets the plan show by itself when this takes too long; then it is too late to draw it
        if (mine !== run || +getComputedStyle(drawing).opacity > 0.02 || progress() > PATH[0][0]) play.free();
        else { play.draw(0); layer(c); pen = { play, canvas: c }; drawing.style.opacity = 0; }
      } catch (e) { console.warn("The plan shows without drawing itself.", e); }
    }
    if (mine !== run) return;
    opened = true;
    section.classList.add("open"); // from here on this file shows the plan
  }

  // Six at a time, from where the reader is outward: every twelfth picture reaches far ahead, the ones between
  // them follow close behind.
  async function load(mine) {
    const left = new Map(), again = new Set(), dirName = kind; // picture -> how long it can wait, counted in pictures
    if (calm || light) for (const t of BEATS) left.set(nearest(set.ts, t), 0);
    else set.ts.forEach((t, i) => left.set(i, i % 12 === 0 || BEATS.includes(t) ? 0 : i % 4 === 0 ? 40 : i % 2 === 0 ? 80 : 120));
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
          const r = await fetch(`img/opening/${dirName}/${String(i).padStart(3, "0")}.webp`);
          if (!r.ok) throw new Error(r.status);
          if (mine === run) files[i] = await r.blob();
        } catch { // once more, after the others; if it still does not come, its neighbours stand in
          if (!again.has(i)) { again.add(i); left.set(i, 400); }
        }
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

    // where the scroll has come to, and once it rests, the end of the step it is in
    const p = progress();
    if (Math.abs(p - was) > 1e-5) { was = p; still = 0; } else still += dt;
    for (const c of captions) { const up = p >= c.from && p <= c.to; if (up !== c.up) c.e.classList.toggle("up", c.up = up); }
    let to = moment(p), pull = 11;
    if (calm || light) to = BEATS.reduce((a, b) => (Math.abs(b - to) < Math.abs(a - to) ? b : a));
    else if (still > 0.18) { const end = settle(to); if (end !== to) { to = end; pull = 5.5; } }
    if (at === null || calm) at = to;
    if (Math.abs(to - at) > 1e-4) dir = Math.sign(to - at);
    at += (to - at) * (1 - Math.exp(-dt * pull)); // a wheel's jumps become one movement
    if (Math.abs(to - at) < 4e-4) at = to;
    const want = nearest(set.ts, at);

    // the plan drawing itself
    let drawn = opened ? 1 : 0;
    if (pen) {
      drawnAt ??= now;
      drawn = at > PLAN || pen.play.lost ? 1 : clamp((now - drawnAt) / 2800);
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

    // Until the room is built there is only paper around the picture, so it may stand smaller than the screen to
    // leave room for the names and the order; inside, it fills the screen.
    const close = clamp((at - HOUSE) / 0.2), in3 = close * close * (3 - 2 * close);
    if (in3 !== near) { near = in3; plate.style.setProperty("--near", near.toFixed(4)); }
    const isInside = at > 0.86;
    if (isInside !== isIn) { isIn = isInside; section.classList.toggle("inside", isInside); inside?.(isInside); }

    // at a resting point, the sharp picture
    for (const x of sharp) {
      const far = Math.abs(at - x.s);
      if (far < 0.05 && x.from && !x.e.src && files.filter(Boolean).length > 9) x.e.src = x.from;
      x.e.classList.toggle("on", far < 0.0012 && x.e.complete && x.e.naturalWidth > 0);
    }
    const s = moving ? set.ts[shown] : PLAN;
    place(moving ? shown : 0, s, drawn);
    tally(s);
    section.dataset.s = s;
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
