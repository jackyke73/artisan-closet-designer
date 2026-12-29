// The closet features page: the floor plan that becomes the finished room (walkin.js), the 3D showcase and the wall that builds itself as you
// scroll (closets3d.js, loaded on the side), the two small drawings, and a top bar that turns solid
// once the page scrolls. Scroll position, pinning, fade-ins, wipes, drift, counters and the
// sideways module rail come from the scrollcraft engine (vendor/scrollcraft), which is not edited.
import { fitWall } from "./demo.js";
import { encode } from "./design.js";
import { finishedRoom } from "./rooms.js";
import { spinCards } from "./spin.js";
import { walkIn } from "./walkin.js";

const $ = (s) => document.querySelector(s);
const engine = window.ScrollCraft ? window.ScrollCraft.mount(document.body) : null;
const progress = (id) => engine?.acts.find((a) => a.el.id === id)?.p ?? 0;
// without the engine nothing would ever fade in or stay in place while the page scrolls, so show it all, one below the other
if (!engine) {
  document.documentElement.classList.remove("js");
  document.querySelectorAll("[data-sc-in], [data-sc-stagger] > *").forEach((el) => el.classList.add("sc-in"));
}

// ---- the walk-in at the top --------------------------------------------------------------------
const nav = $(".nav");
let paper = true; // the plan's paper stands behind the top bar
if (engine) walkIn({
  section: $("#walk"),
  plate: $("#walkPlate"),
  progress: () => progress("walk"),
  dark: (on) => { paper = !on; onScroll(); }, // dark words on the plan's paper, white in the room
});
$("#openRoom").href = `designer.html#${encode(finishedRoom())}`; // the very room in the pictures
// With the keyboard, a link in a caption that is not up takes the page to that caption's place in the walk, as in home.js.
$("#walk").addEventListener("focusin", (e) => {
  const cue = e.target.closest("[data-sc-cue]"), walk = e.currentTarget;
  if (!engine || !cue || +getComputedStyle(cue).opacity > 0.85) return;
  e.stopPropagation(); // (the engine would only center the link, which says nothing in a scene that stays in place)
  const [from, to] = cue.dataset.scCue.split(" ").map(Number), at = to >= 1 ? 1 : from <= 0 ? 0 : (from + to) / 2;
  scrollTo({ top: walk.offsetTop + at * (walk.offsetHeight - innerHeight), behavior: "instant" });
});

// What the showcase turns through. Each module set uses real catalog modules; the words are the
// boss's list of features, the same as the sections further down.
const SLIDES = [
  {
    kicker: "Hanging",
    title: "Room for every coat.",
    text: "Single or double rods, with shelves and drawers around them. Every module is Slab Oak, 3/4\" plywood all round.",
    modules: [{ style: "2hr", w: 30 }, { style: "1lhr", w: 24 }],
    thumb: "img/3d/c02-2hr.webp",
    bg: "#9b948e",
  },
  {
    kicker: "Drawers",
    title: "Built to be opened.",
    text: "Solid wood dovetail drawers on soft-close undermount glides, 6-way adjustable so they run smooth and sit square.",
    modules: [{ style: "3dr", w: 24 }, { style: "3gdr", w: 24 }],
    open: true,
    thumb: "img/3d/c07-3gdr.webp",
    bg: "#a59082",
  },
  {
    kicker: "Doors",
    title: "Close it quietly.",
    text: "Solid Slab Oak doors or black-framed glass, one or two per module, on soft-close hinges.",
    modules: [{ style: "glass", w: 24 }, { style: "door", w: 30 }],
    thumb: "img/3d/c05-glass.webp",
    bg: "#9b948e",
  },
  {
    kicker: "Shoes & shelves",
    title: "A place for every pair.",
    text: "Angled shoe shelves built into a standard module, next to adjustable shelves. Minimum shelf holes keep the side panels clean.",
    modules: [{ style: "shoe", w: 24 }, { style: "5s", w: 24 }],
    thumb: "img/3d/c08-shoe.webp",
    bg: "#a59082",
  },
];

// ---- showcase words and controls ---------------------------------------------------------------
const show = $(".show"), oak = $("#finish");
const pad = (n) => String(n + 1).padStart(2, "0");
$("#slideOf").textContent = pad(SLIDES.length - 1);
const textBits = [$("#slideKicker"), $("#slideTitle"), $("#slideText")];
const nextCard = $("#nextCard");
const after = (i) => (i + 1) % SLIDES.length;
const calmSwap = matchMedia("(prefers-reduced-motion: reduce)").matches;

// the glass card shows the closet that comes next
function setNext(i) {
  const n = SLIDES[after(i)];
  $("#nextThumb").src = n.thumb;
  $("#nextName").textContent = n.kicker;
  nextCard.setAttribute("aria-label", `Next: ${n.kicker}`);
}

function showSlide(i) {
  const s = SLIDES[i];
  show.style.setProperty("--show-bg", s.bg);
  $("#slideNo").textContent = pad(i);
  // the old words slide out, the new ones come in line by line
  show.classList.add("swap");
  setTimeout(() => {
    $("#slideKicker").textContent = s.kicker;
    $("#slideTitle").textContent = s.title;
    $("#slideText").textContent = s.text;
    setNext(i);
    show.classList.remove("swap");
  }, calmSwap ? 0 : 700); // the new words land as the new closet turns in
}
show.style.setProperty("--show-bg", SLIDES[0].bg);
setNext(0);
textBits.forEach((el, k) => el.style.setProperty("--k", k));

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
if (calmSwap) { pauseBtn.setAttribute("aria-pressed", "true"); pauseBtn.setAttribute("aria-label", "Play"); }

import("./closets3d.js")
  .then((m) => {
    m.mountBuild({ stage: $("#buildStage"), design: fitWall(144), progress: () => progress("system") });
    live = m.mount({ stage: $("#stage"), slides: SLIDES, onSlide: showSlide });
    show.classList.add("has3d");
    // the line in the glass card fills up until the next closet
    const bar = $("#nextFill");
    const fill = () => {
      bar.style.transform = `scaleX(${live.progress})`;
      requestAnimationFrame(fill);
    };
    fill();
  })
  .catch((e) => {
    // no WebGL or no three.js: the photo stays, and the controls go
    console.warn("The 3D showcase could not load; the photo stays.", e);
    show.classList.add("no3d");
  });

// ---- the craft list: the picture beside it follows the item being read ------------------------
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

// ---- the collection: each closet opens its doors and drawers as it passes the middle -----------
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
    const over = track.scrollWidth - innerWidth;
    const p = Math.max(0, Math.min(1, (li.offsetLeft + li.offsetWidth / 2 - innerWidth / 2) / over));
    scrollTo({ top: rail.offsetTop + p * (rail.offsetHeight - innerHeight), behavior: "instant" });
  },
});

// ---- the opening sentence fills in word by word as the page scrolls --------------------------
// Done here rather than with the engine's split text, which would drop the highlighted words.
const statement = $("#statement");
const words = [];
(function wrap(node) {
  for (const kid of [...node.childNodes]) {
    if (kid.nodeType === 3) {
      const frag = document.createDocumentFragment();
      for (const part of kid.textContent.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
        const w = document.createElement("span");
        w.className = "w";
        w.textContent = part;
        words.push(w);
        frag.appendChild(w);
      }
      kid.replaceWith(frag);
    } else wrap(kid);
  }
})(statement);
const calmWords = matchMedia("(prefers-reduced-motion: reduce)").matches || !engine;
let lastLit = -1;
(function fillWords() {
  const lit = calmWords ? words.length : Math.round(Math.max(0, Math.min(1, (progress("intro") + 0.08) / 0.7)) * words.length);
  if (lit !== lastLit) { words.forEach((w, k) => w.classList.toggle("lit", k < lit)); lastLit = lit; }
  if (!calmWords) requestAnimationFrame(fillWords);
})();

// ---- top bar -----------------------------------------------------------------------------------
function onScroll() {
  const room = scrollY < show.offsetTop - 90;
  nav.classList.toggle("stuck", scrollY > 8);
  nav.classList.toggle("on-room", room);
  nav.classList.toggle("on-paper", paper && room); // the walk-in stops saying what is behind the bar once it is out of sight, also after a jump past it
  nav.classList.toggle("on-hero", scrollY < oak.offsetTop + oak.offsetHeight - 80); // white over the pictures and the black Slab Oak part, dark after
}
addEventListener("scroll", onScroll, { passive: true });
onScroll();

window.closetsReady = true;
