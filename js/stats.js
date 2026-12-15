// Statistics: what people do in the designer, counted for the page at admin.html.
// Nothing here identifies a person: no name, no email, no address. A visitor is a random
// number kept in their browser.
//
// DEMO: events are kept in this browser, so the statistics page can only show what happened
// on this computer. At launch the one marked spot in record() sends each event to Artisan's
// website instead, and the page reads them all from there. The counting (summarize) is the same.
import { STYLES } from "./catalog.js";

const KEY = "artisan-closet-stats-v1";
const VISITOR_KEY = "artisan-closet-visitor";
const SESSION_KEY = "artisan-closet-visit";
export const MAX_EVENTS = 4000;
export const DAY = 86400000;

// The events the designer records, and what each may carry.
export const KINDS = {
  visit: [],                                   // the designer was opened (once per browser session)
  add: ["style", "w", "depth"],                // a cabinet, corner unit or filler was added
  save: ["layout", "total", "modules"],        // a design was saved to My designs
  send: ["closets", "total", "modules", "install"], // a request went to Artisan (the email app was opened with it)
  long: ["closets", "total", "modules"],       // a request too long for an email link: not sent, the customer was asked to copy it or email the PDF
  pdf: ["closets"],                            // a PDF was made
  share: [],                                   // a share link was copied
  draw: ["walls"],                             // a room was drawn by hand
};
export const STYLE_NAMES = { ...Object.fromEntries(STYLES.map((s) => [s.id, s.name])), custom: "Build your own", corner: "Corner unit", filler: "Filler strip" };
export const INSTALL = ["yes", "no", "unsure"];
const LAYOUTS = ["Reach-in", "Walk-in, L left", "Walk-in, L right", "Walk-in, U-shape", "Walk-in, two sides", "Walk-in, back only", "Walk-in", "Custom room"];

// One event as it is kept: t (when, ms), v (visitor), k (kind), and that kind's fields.
// Events come back out of storage, so each is rebuilt field by field; anything odd is dropped.
const int = (x, lo, hi) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : null);
export function cleanEvent(e) {
  if (!e || typeof e !== "object" || !Object.hasOwn(KINDS, e.k)) return null;
  const t = int(e.t, 0, 8.64e15);
  if (t === null || typeof e.v !== "string" || !/^[a-z0-9]{6,20}$/.test(e.v)) return null;
  const out = { t, v: e.v, k: e.k };
  for (const f of KINDS[e.k]) {
    if (f === "style") out.style = Object.hasOwn(STYLE_NAMES, e.style) ? e.style : "other";
    else if (f === "depth") out.depth = e.depth === "D" ? "D" : "S";
    else if (f === "layout") out.layout = LAYOUTS.includes(e.layout) ? e.layout : "Other";
    else if (f === "install") out.install = INSTALL.includes(e.install) ? e.install : "unsure";
    else out[f] = int(e[f], 0, 10000000) ?? 0;
  }
  return out;
}
export function parseEvents(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.slice(-MAX_EVENTS).map(cleanEvent).filter(Boolean);
}

// ---- recording (in the designer) ------------------------------------------------------------
const pick = (store) => { try { return store(); } catch { return null; } };
function visitor(store) {
  let v = store.getItem(VISITOR_KEY);
  if (!v || !/^[a-z0-9]{6,20}$/.test(v)) { v = Math.random().toString(36).slice(2, 12).padEnd(8, "0"); store.setItem(VISITOR_KEY, v); }
  return v;
}
// Record one event. Statistics must never get in a customer's way, so this never throws.
export function record(kind, data = {}, { store = pick(() => globalThis.localStorage), now = Date.now() } = {}) {
  try {
    if (!store) return false;
    const e = cleanEvent({ ...data, t: now, v: visitor(store), k: kind });
    if (!e) return false;
    // LAUNCH: send `e` to Artisan's website here instead of keeping it in the browser.
    const all = parseEvents(store.getItem(KEY) || "[]");
    all.push(e);
    store.setItem(KEY, JSON.stringify(all.slice(-MAX_EVENTS)));
    return true;
  } catch { return false; }
}
// A visit is counted once per browser session, however often the page is reloaded.
export function recordVisit({ store = pick(() => globalThis.localStorage), session = pick(() => globalThis.sessionStorage), now = Date.now() } = {}) {
  try {
    if (session?.getItem(SESSION_KEY)) return false;
    session?.setItem(SESSION_KEY, "1");
    return record("visit", {}, { store, now });
  } catch { return false; }
}
export function loadEvents(store = pick(() => globalThis.localStorage)) {
  try { return parseEvents(store.getItem(KEY) || "[]"); } catch { return []; }
}
export function clearEvents(store = pick(() => globalThis.localStorage)) {
  try { store.removeItem(KEY); return true; } catch { return false; }
}

// ---- counting (on the statistics page) --------------------------------------------------------
// Days are the viewer's own calendar days. `offset` is their distance from UTC in minutes (what
// Date.getTimezoneOffset() gives); with none given, each moment uses the offset the viewer's clock
// had then, so days stay right across a daylight-saving change.
const dayIndex = (t, offset) => Math.floor((t - (offset ?? new Date(t).getTimezoneOffset()) * 60000) / DAY);
export const dayLabel = (index) => new Date(index * DAY).toISOString().slice(0, 10);

function totals(list) {
  const of = (k) => list.filter((e) => e.k === k);
  const sends = of("send");
  const value = sends.reduce((a, e) => a + e.total, 0);
  return {
    visits: of("visit").length,
    visitors: new Set(list.map((e) => e.v)).size,
    adds: of("add").length,
    saves: of("save").length,
    requests: sends.length,
    value,
    average: sends.length ? Math.round(value / sends.length) : 0,
    tooLong: of("long").length,
    pdfs: of("pdf").length,
    shares: of("share").length,
    draws: of("draw").length,
  };
}
const ranked = (list, key, names) => {
  const count = new Map();
  for (const e of list) count.set(e[key], (count.get(e[key]) || 0) + 1);
  return [...count.entries()].map(([id, n]) => ({ id, name: names?.[id] || (id === "other" ? "Other" : id), n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
};

// Everything the page shows for the `days` days ending today (`now`).
export function summarize(events, { days = 30, now = Date.now(), offset = null } = {}) {
  const last = dayIndex(now, offset), first = last - days + 1;
  const inRange = events.filter((e) => { const d = dayIndex(e.t, offset); return d >= first && d <= last; });
  const before = events.filter((e) => { const d = dayIndex(e.t, offset); return d >= first - days && d < first; });
  const byDay = Array.from({ length: days }, (_, i) => ({ day: dayLabel(first + i), visits: 0, saves: 0, requests: 0, value: 0 }));
  for (const e of inRange) {
    const row = byDay[dayIndex(e.t, offset) - first];
    if (e.k === "visit") row.visits++;
    if (e.k === "save") row.saves++;
    if (e.k === "send") { row.requests++; row.value += e.total; }
  }
  // the funnel counts people, not clicks: how many visitors got as far as each step
  const who = (k) => new Set(inRange.filter((e) => e.k === k).map((e) => e.v));
  const all = new Set(inRange.map((e) => e.v));
  const funnel = [
    { step: "Opened the designer", n: all.size },
    { step: "Added a cabinet", n: who("add").size },
    { step: "Saved a design", n: who("save").size },
    { step: "Sent a request to Artisan", n: who("send").size },
  ];
  const sends = inRange.filter((e) => e.k === "send");
  return {
    days: byDay,
    totals: totals(inRange),
    previous: totals(before),
    funnel,
    styles: ranked(inRange.filter((e) => e.k === "add"), "style", STYLE_NAMES),
    layouts: ranked(inRange.filter((e) => e.k === "save"), "layout"),
    install: INSTALL.map((id) => ({ id, n: sends.filter((e) => e.install === id).length })),
    requests: [...sends].sort((a, b) => b.t - a.t).slice(0, 12),
    empty: inRange.length === 0,
  };
}

// The top of the day-by-day chart's scale, at or above the busiest day `v`. The chart marks it in
// four equal steps, so every top here splits into four whole numbers: 4, 8, 12, 20, then 1, 2, 4,
// 8 or 10 times a power of ten. (Visits, designs and requests are whole things: a step of 1.25
// visits reads as nonsense.)
export function niceMax(v) {
  for (const top of [4, 8, 12, 20]) if (v <= top) return top;
  const pow = 10 ** Math.floor(Math.log10(v)), lead = v / pow;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 4 ? 4 : lead <= 8 ? 8 : 10) * pow;
}

// ---- sample data (for looking at the page before real numbers exist) ---------------------------
// Made up, the same every time for the same seed, and never mixed with real events.
export function sampleEvents({ days = 90, now = Date.now(), seed = 7 } = {}) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const weighted = (pairs) => { let x = r() * pairs.reduce((s, [, w]) => s + w, 0); for (const [v, w] of pairs) { if ((x -= w) < 0) return v; } return pairs[0][0]; };
  const styles = [["2hr", 26], ["5s", 22], ["3gdr", 12], ["3dr", 9], ["door", 7], ["glass", 7], ["shoe", 6], ["open", 5], ["corner", 3], ["filler", 6], ["custom", 4], ["door2hr", 2]];
  const layouts = [["Reach-in", 46], ["Walk-in, U-shape", 18], ["Walk-in, L left", 11], ["Walk-in, L right", 10], ["Walk-in, back only", 6], ["Walk-in, two sides", 4], ["Custom room", 5]];
  const out = [];
  const start = Math.floor(now / DAY) * DAY - (days - 1) * DAY;
  for (let d = 0; d < days; d++) {
    const weekday = new Date(start + d * DAY).getUTCDay();
    const base = (18 + (d / days) * 22) * (weekday === 0 || weekday === 6 ? 1.35 : 1);
    const visits = Math.max(1, Math.round(base * (0.7 + r() * 0.6)));
    for (let i = 0; i < visits; i++) {
      const v = `s${d.toString(36)}x${i.toString(36)}`.padEnd(6, "0");
      let t = start + d * DAY + Math.floor(r() * (DAY - 3600000));
      if (t > now) continue;
      const e = (k, data = {}) => { out.push({ t, v, k, ...data }); t = Math.min(now, t + 30000 + Math.floor(r() * 240000)); };
      e("visit");
      if (r() > 0.63) continue;
      const cabinets = 2 + Math.floor(r() * 7);
      for (let c = 0; c < cabinets; c++) e("add", { style: weighted(styles), w: [18, 24, 30, 36][Math.floor(r() * 4)], depth: r() < 0.8 ? "S" : "D" });
      if (r() < 0.06) e("draw", { walls: 4 + 2 * Math.floor(r() * 3) });
      if (r() > 0.4) continue;
      const layout = weighted(layouts), total = Math.round((900 + cabinets * 430 * (0.8 + r() * 0.5)) / 10) * 10;
      e("save", { layout, total, modules: cabinets });
      if (r() < 0.3) e("share");
      if (r() < 0.45) e("pdf", { closets: 1 });
      if (r() > 0.3) continue;
      const closets = r() < 0.8 ? 1 : 2;
      e("send", { closets, total: total * closets, modules: cabinets * closets, install: weighted([["yes", 5], ["no", 3], ["unsure", 4]]) });
    }
  }
  return out.map(cleanEvent).filter(Boolean).sort((x, y) => x.t - y.t);
}
