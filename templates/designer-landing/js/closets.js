// The closet features page: draw the two small diagrams, fade sections in as they arrive, and
// give the top bar a line once the page scrolls.

const NS = "http://www.w3.org/2000/svg";
const dot = (g, x, y, r) => {
  const c = document.createElementNS(NS, "circle");
  c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", r);
  g.appendChild(c);
};

// A line-bored panel: two rows of holes the full height, 32 mm apart.
const bored = document.getElementById("lineBored");
if (bored) for (let y = 12; y <= 288; y += 5.4) { dot(bored, 22, y, 1.6); dot(bored, 58, y, 1.6); }

// A plywood edge: thin layers glued face to face, with an oak veneer on both faces.
const ply = document.getElementById("plyEdge");
if (ply) {
  const tones = ["#d9bf98", "#b58f5e", "#e3cfae", "#b8925f", "#e3cfae", "#b58f5e", "#d9bf98"];
  const top = 70, h = 84;
  tones.forEach((fill, i) => {
    const r = document.createElementNS(NS, "rect");
    r.setAttribute("x", 30); r.setAttribute("y", top + (i * h) / tones.length); r.setAttribute("width", 240); r.setAttribute("height", h / tones.length + 0.4);
    r.setAttribute("fill", fill); ply.appendChild(r);
  });
  for (const y of [top - 4, top + h]) {
    const v = document.createElementNS(NS, "rect");
    v.setAttribute("x", 30); v.setAttribute("y", y); v.setAttribute("width", 240); v.setAttribute("height", 4); v.setAttribute("fill", "#a27c4f");
    ply.appendChild(v);
  }
  const label = document.createElementNS(NS, "text");
  label.setAttribute("x", 150); label.setAttribute("y", 186); label.setAttribute("text-anchor", "middle");
  label.setAttribute("font-size", "13"); label.setAttribute("fill", "#625f5b"); label.textContent = "3/4\" plywood, cut edge";
  ply.appendChild(label);
}

const items = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { rootMargin: "0px 0px -8% 0px" });
  items.forEach((el) => io.observe(el));
} else items.forEach((el) => el.classList.add("in"));

const nav = document.querySelector(".nav");
const onScroll = () => nav.classList.toggle("stuck", scrollY > 8);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

window.closetsReady = true;
