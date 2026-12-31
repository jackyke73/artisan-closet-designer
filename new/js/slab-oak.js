// The Slab Oak page: the boards that become a pair of doors (slab.js), the floor plan that becomes the finished room
// (walkin.js), the closets that turn and the wall that builds itself as you scroll (closets3d.js), and a top bar that
// suits what is behind it. Scroll position, pinning, fade-ins, wipes, drift, counters and the sideways module rail come
// from the scrollcraft engine (vendor/scrollcraft), which is not edited.
// This page stands by itself: nothing on it leads to the closet designer, and nothing there leads here.
import { fitWall } from "./demo.js";
import { spinCards } from "./spin.js";
import { walkIn } from "./walkin.js";

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
// When this file is very late the page has already laid itself out without it (the script in its head does that).
// For a reader still at the top it starts as usual; further down nothing may move under their eyes any more.
if (!root.classList.contains("js") && scrollY < 40) root.classList.add("js");
const engine = root.classList.contains("js") && window.ScrollCraft ? window.ScrollCraft.mount(document.body) : null;
const progress = (id) => engine?.acts.find((a) => a.el.id === id)?.p ?? 0;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (v) => Math.max(0, Math.min(1, v));
// without the engine nothing would ever fade in or stay in place while the page scrolls, so show it all, one below the other
if (!engine) {
  root.classList.remove("js");
  document.querySelectorAll("[data-sc-in], [data-sc-stagger] > *").forEach((el) => el.classList.add("sc-in"));
}

// ---- the boards, and the doors they become -------------------------------------------------------
// The doors open over the last stretch of this scene, while the room's scene has already begun under it: LAP screens of
// scroll belong to both. (--lap in css/slab-oak.css; the room's captions in slab-oak.html count from the start of the lap.)
const LAP = 0.95, slab = $("#slab"), walk = $("#walk"), stage = slab.firstElementChild;
let opened = false; // the doors have begun to open: the plan under them may draw itself
const nav = $(".nav");
let dark = false; // white words in the top bar: the room is behind it

async function boards() {
  const { Slab, TIMES } = await import("./slab.js");
  const s = new Slab(stage), [tag, word] = $(".slab-word").children, name = $(".nav-name"), pins = $(".slab-pins"), [face, core, thick] = pins.children;
  await s.ready;
  $(".slab-still").after(s.canvas);
  // The boards lie exactly where their picture does: css/slab-oak.css has the say, because it knows the words above and below them.
  const still = $(".slab-still"), fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    s.rest = { wide: (still.offsetWidth * 0.72) / w, low: still.offsetTop / h - 0.5, right: still.offsetLeft / w - 0.5 };
    s.resize();
  };
  new ResizeObserver(fit).observe(stage);
  fit();
  const rests = [0, (TIMES.edge + TIMES.edgeEnd) / 2, (TIMES.face + TIMES.faceEnd) / 2, (TIMES.doors + TIMES.open) / 2, 1];
  let at = null, last = 0, running = false, near = false;
  const to = [0, 0], put = (li, [x, y]) => { li.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; };
  // on a computer the eye follows the pointer a little
  if (matchMedia("(hover: hover) and (pointer: fine)").matches && !calm) addEventListener("pointermove", (e) => { to[0] = (e.clientX / innerWidth) * 2 - 1; to[1] = 1 - (e.clientY / innerHeight) * 2; }, { passive: true });
  // The word as wide as the page comes down to the size of the top bar and takes its place there, at the head of the links.
  // (On a small screen the bar has no links: there it goes up and out.)
  let small = -1;
  const shrink = (k) => {
    if (k === small && k !== 1) return;
    small = k;
    const e = k * k * (3 - 2 * k), here = name.getClientRects().length > 0;
    tag.style.opacity = clamp(1 - k * 4);
    if (here) {
      const from = [word.parentElement.offsetLeft + word.offsetLeft, word.parentElement.offsetTop + word.offsetTop, parseFloat(getComputedStyle(word).fontSize)], box = name.getBoundingClientRect(), to = parseFloat(getComputedStyle(name).fontSize), size = from[2] * (to / from[2]) ** e;
      const x = box.left + parseFloat(getComputedStyle(name).paddingLeft), y = box.top + box.height / 2 - to * 0.39; // (its line is 0.78 of its size high)
      word.style.transform = `translate(${((x - from[0]) * e).toFixed(2)}px, ${((y - from[1]) * e).toFixed(2)}px) scale(${(size / from[2]).toFixed(5)})`;
    } else word.style.transform = `translate3d(0, ${(-e * 46).toFixed(2)}cqh, 0)`;
    word.style.visibility = k >= 1 ? "hidden" : "";
    nav.classList.toggle("named", k >= 1);
  };
  addEventListener("resize", () => { small = -1; });
  const tick = (now) => {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
    last = now;
    let p = progress("slab");
    if (calm) p = rests.reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a));
    if (at === null || calm) at = p;
    at += (p - at) * (1 - Math.exp(-dt * 10)); // a wheel's jumps become one move
    if (Math.abs(p - at) < 2e-4) at = p;
    for (const i of [0, 1]) { s.sway[i] += (to[i] - s.sway[i]) * (1 - Math.exp(-dt * 4)); if (Math.abs(to[i] - s.sway[i]) < 0.004) s.sway[i] = to[i]; }
    if (at < 1) s.draw(at);
    slab.classList.add("live");
    shrink(clamp((at - 0.015) / 0.15));
    slab.classList.toggle("wood", at > TIMES.faceEnd - 0.06 && !!s.leaves);
    slab.classList.toggle("done", at >= 1);
    if (at > TIMES.open + 0.02) opened = true;
    // the names of the layers, while the cut edge is in front
    const on = at > TIMES.edge - 0.02 && at < TIMES.edgeEnd + 0.02;
    if (on) {
      const tall = innerWidth / innerHeight < 0.85, z = 3.62;
      put(face, s.spot(tall ? 1.5 : 1.15, -0.011, z)); put(core, s.spot(tall ? 1.42 : 1.75, -0.44, z));
      const a = s.spot(tall ? 0.95 : -0.62, 0, z), b = s.spot(tall ? 0.95 : -0.62, -0.75, z); put(thick, a); thick.style.setProperty("--high", `${(b[1] - a[1]).toFixed(1)}px`);
    }
    if (on !== near) { near = on; [...pins.children].forEach((li, i) => li.style.setProperty("--i", i)); pins.classList.toggle("on", on); }
  };
  new IntersectionObserver((seen) => {
    const on = seen.at(-1).isIntersecting; // several can come at once: the last one is how it is now
    if (on === running) return;
    running = on; last = 0;
    if (running) requestAnimationFrame(tick);
  }).observe(slab);
}
// Where it can't run (no graphics card, no three.js) the boards are a picture, and the two scenes follow each other.
const noBoards = (why) => {
  if (why) console.warn("The boards stay a picture.", why);
  root.classList.remove("has-slab"); root.classList.add("no-slab");
  engine?.layout(); // the page is shorter now, and everything below has moved up (a "resize" alone doesn't tell the engine: on a phone it takes that for the address bar)
  dispatchEvent(new Event("resize"));
  opened = true;
};
const canDraw = (() => { try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; } })();
if (engine && canDraw) boards().catch(noBoards); else noBoards();

// ---- the room --------------------------------------------------------------------------------------
const lead = () => LAP / (walk.offsetHeight / innerHeight - 1); // how much of its scroll lies under the doors (its captions count on it, also where there are none)
if (engine) walkIn({
  section: walk,
  plate: $("#walkPlate"),
  progress: () => { const l = lead(); return clamp((progress("walk") - l) / (1 - l)); },
  dark: (on) => { dark = on; bar(); }, // dark words on the plan's paper, white in the room
  when: () => opened,
});
// With the keyboard, a link in a caption that is not up takes the page to that caption's place in its scene, as in home.js.
for (const scene of [slab, walk]) scene.addEventListener("focusin", (e) => {
  const cue = e.target.closest("[data-sc-cue]");
  if (!engine || !cue || +getComputedStyle(cue).opacity > 0.85) return;
  e.stopPropagation(); // (the engine would only center the link, which says nothing in a scene that stays in place)
  const [from, to] = cue.dataset.scCue.split(" ").map(Number), at = to >= 1 ? 1 : from <= 0 ? 0 : (from + to) / 2;
  scrollTo({ top: scene.offsetTop + at * (scene.offsetHeight - innerHeight), behavior: "instant" });
});
// "In a room" goes to the plan with the doors open, not to the first moment of the lap; so does a link to that part of the page.
const toRoom = (behavior) => { const l = lead(); scrollTo({ top: walk.offsetTop + (l + (1 - l) * 0.02) * (walk.offsetHeight - innerHeight), behavior }); };
for (const a of document.querySelectorAll('a[href="#room"]')) a.addEventListener("click", (e) => {
  e.preventDefault();
  toRoom(calm ? "instant" : "smooth");
  history.replaceState(null, "", "#room");
});
// The address names a part of the page only as long as the reader is there. Otherwise a page that is loaded again further down,
// or come back to, would sometimes go to that part instead of the place where the reader was.
let still = 0;
addEventListener("scroll", () => {
  clearTimeout(still);
  still = setTimeout(() => {
    const part = location.hash.length > 1 && document.getElementById(location.hash.slice(1))?.closest("section, footer")?.getBoundingClientRect();
    if (part && (part.bottom < 0 || part.top > innerHeight)) history.replaceState(null, "", location.pathname + location.search);
  }, 200);
}, { passive: true });
// (After the browser's own jump. A page that is loaded again, or come back to, stays where the reader was.)
if (engine && location.hash === "#room" && (performance.getEntriesByType?.("navigation")[0]?.type ?? "navigate") === "navigate") addEventListener("load", () => requestAnimationFrame(() => toRoom("instant")));

// ---- the closets that turn --------------------------------------------------------------------------
// Each module set uses real catalog modules; the words are the boss's list of features, the same as further down.
const SLIDES = [
  { name: "Hanging", title: "Room for every coat.", text: "Single or double rods, with shelves and drawers around them.",
    modules: [{ style: "2hr", w: 30 }, { style: "1lhr", w: 24 }], thumb: "img/slab/c02-2hr.webp", bg: "#a59082" },
  { name: "Drawers", title: "Built to be opened.", text: "Solid wood dovetail drawers on soft-close undermount glides, 6-way adjustable so they run smooth and sit square.",
    modules: [{ style: "3dr", w: 24 }, { style: "3gdr", w: 24 }], thumb: "img/slab/c07-3gdr.webp", bg: "#9b948e" },
  { name: "Doors", title: "Close it quietly.", text: "Solid Slab Oak doors or black-framed glass, one or two per module, on soft-close hinges.",
    modules: [{ style: "glass", w: 24 }, { style: "door", w: 30 }], thumb: "img/slab/c05-glass.webp", bg: "#a59082" },
  { name: "Shoes and shelves", title: "A place for every pair.", text: "Angled shoe shelves built into a standard module, next to adjustable shelves.",
    modules: [{ style: "shoe", w: 24 }, { style: "5s", w: 24 }], thumb: "img/slab/c08-shoe.webp", bg: "#9b948e" },
];
const show = $(".show");
$("#slideOf").textContent = SLIDES.length;
const words = [$("#slideTitle"), $("#slideText")];
const nextCard = $("#nextCard");
const after = (i) => (i + 1) % SLIDES.length;

// the glass card shows the closet that comes next
function setNext(i) {
  const n = SLIDES[after(i)];
  $("#nextThumb").src = n.thumb;
  $("#nextName").textContent = n.name;
  nextCard.setAttribute("aria-label", `Next: ${n.name}`);
}
function showSlide(i) {
  const s = SLIDES[i];
  show.style.setProperty("--show-bg", s.bg);
  $("#slideNo").textContent = i + 1;
  // the old words slide out, the new ones come in line by line
  show.classList.add("swap");
  setTimeout(() => {
    $("#slideTitle").textContent = s.title;
    $("#slideText").textContent = s.text;
    setNext(i);
    show.classList.remove("swap");
  }, calm ? 0 : 700); // the new words land as the new closet turns in
}
show.style.setProperty("--show-bg", SLIDES[0].bg);
setNext(0);
words.forEach((el, k) => el.style.setProperty("--k", k));

let live = null;
nextCard.addEventListener("click", () => live?.next());
$("#prev").addEventListener("click", () => live?.prev());
$("#next").addEventListener("click", () => live?.next());
const pauseBtn = $("#pause");
pauseBtn.addEventListener("click", () => {
  const on = pauseBtn.getAttribute("aria-pressed") !== "true";
  pauseBtn.setAttribute("aria-pressed", String(on));
  pauseBtn.setAttribute("aria-label", on ? "Play" : "Pause");
  live?.pause(on);
});
show.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") live?.next();
  if (e.key === "ArrowLeft") live?.prev();
});
if (calm) { pauseBtn.setAttribute("aria-pressed", "true"); pauseBtn.setAttribute("aria-label", "Play"); }

import("./closets3d.js")
  .then(async (m) => {
    await m.wood; // on a slow line the wood comes last, and without it the closets are black: until then the pictures stay
    m.mountBuild({ stage: $("#buildStage"), design: fitWall(144), progress: () => (engine ? progress("system") : 1) }); // (without the scroll engine the wall stands there finished)
    live = m.mount({ stage: $("#stage"), slides: SLIDES, onSlide: showSlide });
    show.classList.add("has3d");
    // the line in the glass card fills up until the next closet
    const line = $("#nextFill");
    const fill = () => {
      line.style.transform = `scaleX(${live.progress})`;
      requestAnimationFrame(fill);
    };
    fill();
  })
  .catch((e) => {
    // no WebGL or no three.js: the picture stays, and the controls go
    console.warn("The closets that turn could not load; the picture stays.", e);
    show.classList.add("no3d");
  });

// ---- how it is made: the picture beside the list follows the item being read ------------------------
const morePic = $("#morePic img");
const picItems = document.querySelectorAll(".more-list li[data-pic]");
if (morePic && "IntersectionObserver" in window) {
  // load them all now, so a swap never waits on the network
  picItems.forEach((li) => { new Image().src = li.dataset.pic; });
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (!e.isIntersecting || morePic.getAttribute("src") === e.target.dataset.pic) return;
    morePic.classList.add("fade");
    setTimeout(() => { morePic.src = e.target.dataset.pic; morePic.alt = ""; morePic.classList.remove("fade"); }, 220);
  }), { rootMargin: "-45% 0px -45% 0px" });
  picItems.forEach((li) => io.observe(li));
}

// ---- every closet: each opens its doors and drawers as it passes the middle ---------------------------
const opens = document.querySelectorAll(".modules li.opens");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => e.target.classList.toggle("open", e.isIntersecting)),
    { rootMargin: "0px -38% 0px -38%" });
  opens.forEach((li) => io.observe(li));
}
// ...and opens full screen to be turned by hand
const rail = $("#collection"), track = $(".modules");
spinCards({
  dialog: $("#spin"),
  cards: track.children,
  // scroll the page to where the sideways rail has this card in the middle
  reveal: (li) => {
    const box = track.parentElement;
    if (rail.offsetHeight < box.offsetHeight + 40) return box.scrollTo({ left: li.offsetLeft - (box.clientWidth - li.offsetWidth) / 2, behavior: "instant" }); // a low screen: it slides by hand
    const over = track.scrollWidth - innerWidth;
    const p = Math.max(0, Math.min(1, (li.offsetLeft + li.offsetWidth / 2 - innerWidth / 2) / over));
    scrollTo({ top: rail.offsetTop + p * (rail.offsetHeight - innerHeight), behavior: "instant" });
  },
});

// ---- top bar -----------------------------------------------------------------------------------
function bar() {
  // (over the turning closets only until their headline comes up to it: from there on it has a ground of its own again)
  const y = scrollY + 42, inShow = y >= show.offsetTop && scrollY < show.offsetTop + show.offsetHeight * 0.25, inRoom = y < show.offsetTop;
  nav.classList.toggle("on-dark", (inRoom && dark && scrollY > slab.offsetTop + slab.offsetHeight - innerHeight * 2) || inShow);
  nav.classList.toggle("solid-bar", !inRoom && !inShow);
  if (scrollY > slab.offsetTop + innerHeight * 1.2) nav.classList.add("named"); // below the opening the page's name is always there
}
addEventListener("scroll", bar, { passive: true });
addEventListener("resize", bar);
bar();

window.closetsReady = true;
