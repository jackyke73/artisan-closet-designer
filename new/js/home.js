// The designer's landing page: the floor plan that is built into a closet (buildfilm.js), the wall that stretches
// (wall.js), and that same wall as drawings and a parts list, all from the designer's own code. Scroll position,
// pinning and fade-ins come from the scrollcraft engine (vendor/scrollcraft), which is not edited.
import { buildFilm } from "./buildfilm.js";
import { stretchWall } from "./wall.js";
import { partsList, storageSummary, totalPrice } from "./design.js";
import { wallSvg } from "./elevation.js";
import { planHtml } from "./plan.js";
import { money } from "./pricing.js";
import { feet, wallFor } from "./wallfit.js";

const $ = (s) => document.querySelector(s);
const root = document.documentElement;
// When this file is very late the page has already laid itself out without it (the script in its head does that).
// For a reader still at the top it starts as usual; further down nothing may move under their eyes any more.
if (!root.classList.contains("js") && scrollY < 40) {
  root.classList.add("js");
  $("#film").classList.add("open"); // its plan has been showing, so it does not draw itself any more
}
const engine = root.classList.contains("js") && window.ScrollCraft ? window.ScrollCraft.mount(document.body) : null;
const progress = (id) => engine?.acts.find((a) => a.el.id === id)?.p ?? 0;
// without the engine nothing would fade in or stay in place while the page scrolls, so show it all, one below the other
if (!engine) root.classList.remove("js");

// ---- the top bar: bare over the pictures, white over the pages that scroll ------------------------------------
const nav = $(".nav"), film = $("#film"), wall = $("#wall");
const bar = () => {
  const y = scrollY + 42, over = (s) => y >= s.offsetTop && y < s.offsetTop + s.offsetHeight;
  nav.classList.toggle("bare", over(film) || over(wall));
  nav.classList.toggle("on-orange", over(wall));
  nav.classList.toggle("stuck", scrollY > 8);
};
addEventListener("scroll", bar, { passive: true });
addEventListener("resize", bar);
bar();

// ---- the plan that becomes a closet ------------------------------------------------------------------------
if (engine) buildFilm({ section: film, plate: $("#filmPlate"), order: $("#order"), progress: () => progress("film"), inside: (on) => nav.classList.toggle("in-room", on) });

// With the keyboard, a link in a caption that is not up yet takes the page to that caption's place in the film: its
// start or its end. (The engine would only center the link, which says nothing in a scene that stays in place.)
film.addEventListener("focusin", (e) => {
  const cue = e.target.closest("[data-sc-cue]");
  if (!engine || !cue || +getComputedStyle(cue).opacity > 0.85) return;
  e.stopPropagation();
  scrollTo({ top: film.offsetTop + (cue.matches(".film-end") ? film.offsetHeight - innerHeight : 0), behavior: "instant" });
});

// ---- the wall, and the wall on paper ------------------------------------------------------------------------
// The sheets are only redrawn when the wall has come to rest: nobody reads them while it is moving.
let latest = null, later = 0;
function papers() {
  const d = latest, parts = partsList(d), W = d.walls.back.width, most = 14;
  $("#paperFront").innerHTML = wallSvg(d, "back", null);
  $("#paperPlan").innerHTML = planHtml(d, null, { grid: false, clear: false });
  for (const [id, over] of [["#paperFront", 20], ["#paperPlan", 0]]) { // the drawing fills its sheet; the floor line may run off it
    const svg = $(`${id} svg`), b = svg.getBBox();
    if (b.width) svg.setAttribute("viewBox", [b.x - 1, b.y - 1, b.width + 2 - over, b.height + 2].join(" "));
  }
  $("[data-size]").textContent = `${feet(W)} wide`;
  $("[data-count]").textContent = `${parts.reduce((n, p) => n + p.qty, 0)} pieces`;
  const row = (cls, ...cells) => { const tr = document.createElement("tr"); tr.className = cls; for (const c of cells) tr.append(Object.assign(document.createElement("td"), { textContent: c })); return tr; };
  const rest = parts.slice(most);
  $("#paperParts").replaceChildren(
    ...parts.slice(0, most).map((p) => row("", p.part, `× ${p.qty}`, money(p.total))),
    ...(rest.length ? [row("more", `and ${rest.length} more`, `× ${rest.reduce((n, p) => n + p.qty, 0)}`, money(rest.reduce((n, p) => n + p.total, 0)))] : []),
    row("sum", "Estimated MSRP", "", money(totalPrice(d))),
  );
  const st = storageSummary(d), ft = (n) => `${+(n / 12).toFixed(1)} ft`;
  const holds = [["Hanging", st.rods && ft(st.hangIn), st.rods === 1 ? "1 rod" : `${st.rods} rods`], ["Shelves", st.shelves, `${ft(st.shelfIn)} of shelf`], ["Drawers", st.drawers, ""], ["Shoes", st.shoePairs && `about ${st.shoePairs} pairs`, `${st.shoeShelves} slanted shelves`]].filter((h) => h[1]);
  $("#paperHolds").replaceChildren(...holds.map(([name, much, more]) => {
    const div = document.createElement("div");
    div.append(Object.assign(document.createElement("dt"), { textContent: name }), Object.assign(document.createElement("dd"), { textContent: much }));
    if (more) div.lastChild.append(Object.assign(document.createElement("small"), { textContent: more }));
    return div;
  }));
}
if (engine) stretchWall({
  section: wall,
  progress: () => progress("wall"),
  changed(design) {
    latest = design;
    clearTimeout(later);
    later = setTimeout(papers, 160);
  },
});
else latest = wallFor($("#yourWidth").value); // the wall in the still picture
papers();

window.homeReady = true;
