// The statistics page. It reads the events the designer recorded (stats.js) and shows them:
// totals, a day-by-day line, the funnel from visit to request, what gets added and saved, and
// the latest requests. Everything is built with DOM calls and textContent, never innerHTML,
// because event data comes out of storage.
import { loadEvents, clearEvents, sampleEvents, summarize, niceMax } from "./stats.js";
import { money, PRICES_ARE_SAMPLE } from "./pricing.js";
import { initAuth } from "./auth.js";

const $ = (s, el = document) => el.querySelector(s);
const SVG = "http://www.w3.org/2000/svg";
function h(tag, attrs = {}, ...kids) {
  const el = tag === "svg" || attrs.svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "svg" || v == null || v === false) continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const s = (tag, attrs = {}, ...kids) => h(tag, { ...attrs, svg: true }, ...kids);
const num = (n) => n.toLocaleString("en-US");
const compact = (n) => (n >= 10000 ? `${+(n / 1000).toFixed(n >= 100000 ? 0 : 1)}K` : num(n));
const dayText = (iso, long) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", long ? { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
const announce = (msg) => { const el = $("#live"); el.textContent = ""; setTimeout(() => (el.textContent = msg), 40); };

// ---- what is being looked at ------------------------------------------------------------
const RANGES = [[7, "7 days"], [30, "30 days"], [90, "90 days"]];
const MEASURES = {
  visits: { name: "Visits", one: "visit", many: "visits", fmt: num },
  saves: { name: "Designs saved", one: "design saved", many: "designs saved", fmt: num },
  requests: { name: "Requests", one: "request", many: "requests", fmt: num },
  value: { name: "Request value", one: "", many: "", fmt: money },
};
const PREF = "artisan-closet-admin-view";
const view = { days: 30, source: "browser", measure: "visits" };
try {
  const p = JSON.parse(localStorage.getItem(PREF) || "{}");
  if (RANGES.some(([d]) => d === p.days)) view.days = p.days;
  if (p.source === "sample" || p.source === "browser") view.source = p.source;
  if (Object.hasOwn(MEASURES, p.measure)) view.measure = p.measure;
} catch { /* a private window: start from the defaults */ }
if (new URLSearchParams(location.search).has("sample")) view.source = "sample";
const remember = () => { try { localStorage.setItem(PREF, JSON.stringify(view)); } catch { /* ignore */ } };

let sum = null;
function load() {
  const now = Date.now();
  const events = view.source === "sample" ? sampleEvents({ days: 180, now }) : loadEvents();
  sum = summarize(events, { days: view.days, now });
}

// ---- filters ------------------------------------------------------------------------------
function seg(root, options, current, pick) {
  root.replaceChildren(...options.map(([value, label]) =>
    h("button", { type: "button", class: `seg${value === current ? " on" : ""}`, "aria-pressed": String(value === current), text: label, onclick: () => pick(value) })));
}
// a redraw replaces the buttons: put the keyboard back on the one that was pressed
function repick(root, change) {
  const i = [...root.children].indexOf(document.activeElement);
  change();
  if (i >= 0) root.children[i]?.focus();
}
function drawFilters() {
  seg($("#rangeSeg"), RANGES, view.days, (d) => repick($("#rangeSeg"), () => { view.days = d; remember(); render(); announce(`Showing the last ${d} days.`); }));
  seg($("#sourceSeg"), [["browser", "This browser"], ["sample", "Sample data"]], view.source,
    (v) => repick($("#sourceSeg"), () => { view.source = v; remember(); render(); announce(v === "sample" ? "Showing sample data." : "Showing what this browser recorded."); }));
  seg($("#measureSeg"), Object.entries(MEASURES).map(([k, m]) => [k, m.name]), view.measure,
    (k) => repick($("#measureSeg"), () => { view.measure = k; remember(); drawFilters(); drawTrend(); }));
  $("#clearBtn").hidden = view.source !== "browser";
  $("#clearBtn").disabled = !loadEvents().length;
}
$("#clearBtn").addEventListener("click", () => {
  if (!confirm("Forget everything this browser has recorded for the statistics? Saved designs are not touched.")) return;
  clearEvents();
  render();
  announce("This browser’s numbers were cleared.");
});

// ---- the note at the top: where these numbers come from -----------------------------------
function drawNote() {
  const el = $("#admNote");
  el.className = `adm-note${view.source === "sample" ? " sample" : ""}`;
  el.replaceChildren(...(view.source === "sample"
    ? [h("b", { text: "Sample data. " }), "These numbers are made up, to show how this page will look once the designer is connected to Artisan’s website. They are not real customers."]
    : [h("b", { text: "Demo: this browser only. " }), "The designer is not connected to a server yet, so this page can only count what was done in this browser. At launch it counts every customer, and only Artisan staff can open it. To see the page full, choose Sample data."]));
}

// ---- totals ---------------------------------------------------------------------------------
function delta(now, before) {
  if (!before) return h("p", { class: "kpi-delta", text: now ? `None in the ${view.days} days before` : " " });
  const pct = Math.round(((now - before) / before) * 100);
  const dir = pct > 0 ? "up" : pct < 0 ? "down" : "";
  return h("p", { class: `kpi-delta ${dir}` }, h("b", { text: `${pct > 0 ? "▲ +" : pct < 0 ? "▼ −" : ""}${Math.abs(pct)}%` }), ` vs the ${view.days} days before`);
}
function drawKpis() {
  const t = sum.totals, p = sum.previous;
  const tile = (label, value, sub, d) => h("div", { class: "kpi" }, h("span", { class: "kpi-label", text: label }), h("span", { class: "kpi-value", text: value }), h("span", { class: "kpi-sub", text: sub }), d);
  $("#kpis").replaceChildren(
    tile("Visits", compact(t.visits), `${num(t.visitors)} ${t.visitors === 1 ? "visitor" : "visitors"}`, delta(t.visits, p.visits)),
    tile("Designs saved", compact(t.saves), `${num(t.adds)} ${t.adds === 1 ? "cabinet" : "cabinets"} added`, delta(t.saves, p.saves)),
    tile("Requests sent", compact(t.requests), `${num(t.pdfs)} ${t.pdfs === 1 ? "PDF" : "PDFs"} · ${num(t.shares)} ${t.shares === 1 ? "link" : "links"} shared`, delta(t.requests, p.requests)),
    tile("Request value", money(t.value), `Estimated MSRP${PRICES_ARE_SAMPLE ? ", sample prices" : " of all requests"}`, delta(t.value, p.value)),
    tile("Average request", t.requests ? money(t.average) : "–", t.requests ? "per request" : "No requests in this period", delta(t.average, p.average)),
  );
}

// ---- day by day: one line, one hue ---------------------------------------------------------
const tip = $("#chartTip");
function showTip(x, y, value, label) {
  tip.replaceChildren(h("b", { text: value }), h("span", { text: label }));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(8, Math.min(x - r.width / 2, innerWidth - r.width - 8))}px`;
  tip.style.top = `${Math.max(8, y - r.height - 12)}px`;
}
const hideTip = () => { tip.hidden = true; };
function drawTrend() {
  const m = MEASURES[view.measure], rows = sum.days, box = $("#trend");
  const vals = rows.map((d) => d[view.measure]);
  const total = vals.reduce((a, b) => a + b, 0);
  $("#trendSub").textContent = `${m.name} on each of the last ${view.days} days.`;
  // the table view always exists, chart or no chart
  $("#trendTable").replaceChildren(h("div", { class: "scroll-x", tabindex: "0", role: "region", "aria-label": "Day by day, as a table" }, h("table", {},
    h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Day" }), ...Object.values(MEASURES).map((x) => h("th", { scope: "col", class: "num", text: x.name })))),
    h("tbody", {}, [...rows].reverse().map((d) => h("tr", {}, h("td", { text: dayText(d.day, true) }), ...Object.entries(MEASURES).map(([k, x]) => h("td", { class: "num", text: x.fmt(d[k]) }))))))));
  if (!total) { box.replaceChildren(h("p", { class: "none", text: `No ${m.name.toLowerCase()} in this period.` })); return; }

  const W = Math.max(320, box.clientWidth || 800), H = W < 520 ? 220 : 260;
  const pad = { l: 46, r: 46, t: 14, b: 28 };
  const top = niceMax(Math.max(...vals));
  const x = (i) => pad.l + (rows.length === 1 ? 0.5 : i / (rows.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const pts = vals.map((v, i) => [x(i), y(v)]);
  const path = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join("");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => top * f);
  const tickText = (v) => (view.measure === "value" ? (top >= 10000 ? `$${+(v / 1000).toFixed(1)}K` : money(v)) : top >= 10000 ? `${+(v / 1000).toFixed(1)}K` : num(v));
  // a date label about every 7th of the width, always the first and the last
  const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((W - pad.l - pad.r) / 90))));
  const labelled = rows.map((_, i) => i).filter((i) => i % every === 0 && rows.length - 1 - i >= every / 2).concat(rows.length - 1);
  const last = vals.length - 1;
  const cross = s("line", { class: "cross", y1: pad.t, y2: H - pad.b, visibility: "hidden" });
  const mark = s("circle", { class: "dot", r: 5, visibility: "hidden" });
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", tabindex: "0",
    "aria-label": `${m.name} per day for the last ${view.days} days: ${m.fmt(total)} in all, highest ${m.fmt(Math.max(...vals))} on ${dayText(rows[vals.indexOf(Math.max(...vals))].day, true)}. Use the left and right arrow keys to read each day; the same numbers are in the table below.` },
    s("g", { class: "axis" },
      ticks.map((v) => s("line", { class: "grid", x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) })),
      ticks.map((v) => s("text", { x: pad.l - 8, y: y(v), "text-anchor": "end", "dominant-baseline": "central", text: tickText(v) })),
      labelled.map((i) => s("text", { x: x(i), y: H - 8, "text-anchor": i === last ? "end" : i === 0 ? "start" : "middle", text: dayText(rows[i].day) }))),
    s("path", { class: "area", d: `${path}L${x(last).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z` }),
    s("path", { class: "line", d: path }),
    cross,
    s("circle", { class: "dot", cx: pts[last][0], cy: pts[last][1], r: 4 }),
    s("text", { class: "end", x: pts[last][0] + 8, y: pts[last][1], "dominant-baseline": "central", text: view.measure === "value" ? tickText(vals[last]) : m.fmt(vals[last]) }),
    mark);
  // the pointer finds the day; it never has to land on the line
  let at = -1;
  const point = (i) => {
    at = Math.max(0, Math.min(last, i));
    cross.setAttribute("x1", pts[at][0]); cross.setAttribute("x2", pts[at][0]); cross.setAttribute("visibility", "visible");
    mark.setAttribute("cx", pts[at][0]); mark.setAttribute("cy", pts[at][1]); mark.setAttribute("visibility", "visible");
    const r = svg.getBoundingClientRect(), k = r.width / W;
    const text = view.measure === "value" ? money(vals[at]) : `${num(vals[at])} ${vals[at] === 1 ? m.one : m.many}`;
    showTip(r.left + pts[at][0] * k, r.top + pts[at][1] * (r.height / H), text, dayText(rows[at].day, true));
    return text;
  };
  const leave = () => { at = -1; cross.setAttribute("visibility", "hidden"); mark.setAttribute("visibility", "hidden"); hideTip(); };
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    point(Math.round(((px - pad.l) / (W - pad.l - pad.r)) * last));
  });
  svg.addEventListener("pointerleave", leave);
  svg.addEventListener("blur", leave);
  svg.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[e.key];
    if (e.key === "Escape") return leave();
    if (!step) return;
    e.preventDefault();
    const text = point((at < 0 ? last : at) + step);
    announce(`${dayText(rows[at].day, true)}: ${text}`);
  });
  box.replaceChildren(svg);
}

// ---- rows: a name, a bar, a figure ----------------------------------------------------------
function rowsList(list, { meter = false, whole = null, empty, unit = ["time", "times"] }) {
  if (!list.length || !list.some((r) => r.n)) return h("p", { class: "none", text: empty });
  const max = meter ? whole : Math.max(...list.map((r) => r.n));
  const all = whole ?? list.reduce((a, r) => a + r.n, 0);
  return h("ul", { class: `rows${meter ? " gauge" : ""}` }, list.map((r) => {
    const share = all ? Math.round((r.n / all) * 100) : 0;
    const li = h("li", { class: "row" },
      h("span", { class: "row-name", title: r.name }, r.name, r.note ? h("span", { class: "row-step", text: r.note }) : null),
      h("span", { class: "row-bar", "aria-hidden": "true" }, h("i", { style: `width:${max ? Math.max(r.n ? 1.5 : 0, (r.n / max) * 100) : 0}%` })),
      h("span", { class: "row-val" }, h("b", { text: num(r.n) }), h("small", { text: `${share}%` })));
    li.addEventListener("pointermove", (e) => showTip(e.clientX, e.clientY, `${num(r.n)} ${r.n === 1 ? unit[0] : unit[1]}`, `${r.name} · ${share}% of ${meter ? "visitors" : "the total"}`));
    li.addEventListener("pointerleave", hideTip);
    return li;
  }));
}
function drawRows() {
  const f = sum.funnel;
  $("#funnel").replaceChildren(rowsList(f.map((x, i) => ({ name: x.step, n: x.n, note: i && f[i - 1].n ? `${Math.round((x.n / f[i - 1].n) * 100)}% of the step before` : "" })),
    { meter: true, whole: f[0].n, empty: "No visitors in this period.", unit: ["visitor", "visitors"] }));
  $("#styles").replaceChildren(rowsList(sum.styles.slice(0, 8), { whole: sum.styles.reduce((a, r) => a + r.n, 0), empty: "No cabinets added in this period." }));
  $("#layouts").replaceChildren(rowsList(sum.layouts.slice(0, 8), { empty: "No designs saved in this period.", unit: ["design", "designs"] }));
  const names = { yes: "Wants Artisan to install", no: "Will install it themselves", unsure: "Not sure yet" };
  $("#install").replaceChildren(rowsList(sum.install.map((x) => ({ name: names[x.id], n: x.n })), { empty: "No requests in this period.", unit: ["request", "requests"] }));
}

// ---- latest requests ---------------------------------------------------------------------------
function drawRequests() {
  const box = $("#requests");
  // Requests too long for an email link never reached Artisan as an email, so they are not counted
  // as sent anywhere on this page. How often it happens is told here.
  const long = sum.totals.tooLong;
  const note = long ? [h("p", { class: "adm-long", text: `Too long for an email link: ${num(long)} ${long === 1 ? "time" : "times"} in this period. The email app was not opened, so ${long === 1 ? "it is not counted as a request" : "they are not counted as requests"}. The customer was asked to copy the text into an email or send the PDF.` })] : [];
  if (!sum.requests.length) return box.replaceChildren(h("p", { class: "none", text: "No requests in this period." }), ...note);
  const when = (t) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const install = { yes: "Yes", no: "No", unsure: "Not sure" };
  box.replaceChildren(h("div", { class: "scroll-x", tabindex: "0", role: "region", "aria-label": "Latest requests" }, h("table", {},
    h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Sent" }), h("th", { scope: "col", class: "num", text: "Closets" }), h("th", { scope: "col", class: "num", text: "Cabinets" }),
      h("th", { scope: "col", text: "Installation" }), h("th", { scope: "col", class: "num", text: `Estimated MSRP${PRICES_ARE_SAMPLE ? " (sample)" : ""}` }))),
    h("tbody", {}, sum.requests.map((r) => h("tr", {}, h("td", { text: when(r.t) }), h("td", { class: "num", text: num(r.closets) }), h("td", { class: "num", text: num(r.modules) }),
      h("td", { text: install[r.install] }), h("td", { class: "num", text: money(r.total) })))))), ...note);
}

function render() {
  load();
  drawFilters();
  drawNote();
  drawKpis();
  drawTrend();
  drawRows();
  drawRequests();
}
render();
let resizing = 0;
addEventListener("resize", () => { clearTimeout(resizing); resizing = setTimeout(drawTrend, 120); });
addEventListener("scroll", hideTip, { passive: true });
// another tab used the designer: count it without a reload
addEventListener("storage", (e) => { if (view.source === "browser" && e.key?.startsWith("artisan-closet-stats")) render(); });

// The same demo sign-in as the designer. At launch only Artisan staff accounts get past it.
initAuth({ gate: { title: "Sign in to see the statistics", text: "This page is for Artisan staff. In this demo any email and any 6-digit code sign in; at launch only staff accounts will." } });
