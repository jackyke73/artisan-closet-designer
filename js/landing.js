// Landing page behaviour: the sketch/3D slider, the view tabs, and the small scroll effects.
// The page reads fine without this file; it only adds the interactive parts.

window.landingReady = true; // tells the page its script arrived (see index.html)
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// --- sketch / 3D slider ------------------------------------------------------
const compare = document.querySelector(".compare");
if (compare) {
  const range = compare.querySelector("input");
  const set = (v) => compare.style.setProperty("--pos", `${v}%`);
  let touched = false;
  range.addEventListener("input", () => { touched = true; set(range.value); });
  // Open on the sketch, then wipe across to the finished closet once both pictures are in.
  const rest = +range.value;
  const ready = Promise.all([...compare.querySelectorAll("img")].map((i) => i.decode?.().catch(() => {}) ?? null));
  if (!calm) ready.then(() => {
    let t0 = null;
    const from = 97, ms = 1500;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const step = (now) => {
      if (touched) return;
      t0 ??= now;
      const t = Math.min(1, (now - t0) / ms);
      set(from + (rest - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// --- 3D / drawings / floor plan tabs -----------------------------------------
const tabs = [...document.querySelectorAll(".tabs button")];
const panels = [...document.querySelectorAll(".panels figure")];
function show(i, focus) {
  tabs.forEach((t, n) => {
    t.setAttribute("aria-selected", n === i ? "true" : "false");
    t.tabIndex = n === i ? 0 : -1;
  });
  panels.forEach((p, n) => p.classList.toggle("on", n === i));
  if (focus) tabs[i].focus();
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => show(i));
  t.addEventListener("keydown", (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    show((i + d + tabs.length) % tabs.length, true);
  });
});
if (tabs.length) show(0);

// --- top bar and reveal on scroll ----------------------------------------------
const nav = document.querySelector(".nav");
const onScroll = () => nav.classList.toggle("stuck", scrollY > 12);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

const rising = [...document.querySelectorAll(".rise")];
if (calm || !("IntersectionObserver" in window)) rising.forEach((el) => el.classList.add("in"));
else {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }, { rootMargin: "0px 0px -8% 0px" });
  rising.forEach((el) => io.observe(el));
  // a tab opened in the background never scrolls, so don't leave it blank
  setTimeout(() => { if (document.hidden) rising.forEach((el) => el.classList.add("in")); }, 1500);
}
