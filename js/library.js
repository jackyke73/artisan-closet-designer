// "My designs": the closets a customer has saved, and which of them go in one request to Artisan.
// DEMO: the list is kept in this browser, one list per signed-in email. At launch the two
// storage functions at the bottom call Artisan's website instead; nothing else changes.
// Everything above them is plain data, so it runs (and is tested) without a browser.
import { decode, encode, totalPrice, lineItems, partsList, layoutName, isWalk, isCustom } from "./design.js";

export const MAX_DESIGNS = 24; // enough for a whole house, small enough to stay inside browser storage
export const MAX_NAME = 40;
const KEY = "artisan-closet-library-v1";
const ID = /^[a-z0-9]{6,24}$/;

export const emptyLibrary = () => ({ v: 1, current: null, aside: null, items: [] });

// A name typed by a customer: one line of plain text, never empty, never too long.
// (It is still escaped wherever it is shown; this only keeps it tidy.)
export function cleanName(text, fallback = "My closet") {
  const s = (typeof text === "string" ? text : "").replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  return [...s].slice(0, MAX_NAME).join("").trim() || fallback;
}

// What is in storage comes from outside the app (an old version, another tab, someone poking at
// it), so it is rebuilt entry by entry. A design that no longer decodes is dropped.
export function parseLibrary(text) {
  const lib = emptyLibrary();
  let raw;
  try { raw = JSON.parse(text); } catch { return lib; }
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) return lib;
  const seen = new Set();
  for (const it of raw.items) {
    if (lib.items.length >= MAX_DESIGNS) break;
    if (!it || typeof it !== "object" || typeof it.id !== "string" || !ID.test(it.id) || seen.has(it.id)) continue;
    const design = typeof it.hash === "string" ? decode(it.hash) : null;
    if (!design) continue;
    seen.add(it.id);
    const when = typeof it.updated === "string" && !Number.isNaN(Date.parse(it.updated)) ? new Date(it.updated).toISOString() : new Date(0).toISOString();
    lib.items.push({ id: it.id, name: cleanName(it.name), hash: pack(design), updated: when });
  }
  lib.current = seen.has(raw.current) ? raw.current : null;
  lib.aside = seen.has(raw.aside) ? raw.aside : null;
  return lib;
}

// A design as it is stored: the same text whether it comes from the editor or back out of storage.
const pack = (design) => { const text = encode(design); const clean = decode(text); return clean ? encode(clean) : text; };

export const find = (lib, id) => lib.items.find((it) => it.id === id) || null;
export const designOf = (item) => (item ? decode(item.hash) : null);
export const sameDesign = (item, design) => !!item && item.hash === pack(design);

function newId(lib) {
  for (;;) {
    const id = Math.random().toString(36).slice(2, 12).padEnd(10, "0");
    if (ID.test(id) && !find(lib, id)) return id;
  }
}

// A name nobody else in the list has: "Walk-in closet", then "Walk-in closet 2", and so on.
export function freeName(lib, base, skipId = null) {
  const taken = new Set(lib.items.filter((it) => it.id !== skipId).map((it) => it.name.toLowerCase()));
  const first = cleanName(base);
  if (!taken.has(first.toLowerCase())) return first;
  for (let n = 2; ; n++) {
    const tail = ` ${n}`;
    const name = [...first].slice(0, MAX_NAME - tail.length).join("").trim() + tail;
    if (!taken.has(name.toLowerCase())) return name;
  }
}
export const suggestName = (lib, design) => freeName(lib, isWalk(design) || isCustom(design) ? "Walk-in closet" : "Reach-in closet");

// Add a design. Returns the new entry, or null when the list is full.
export function addDesign(lib, design, name, now = new Date()) {
  if (lib.items.length >= MAX_DESIGNS) return null;
  const item = { id: newId(lib), name: freeName(lib, name), hash: pack(design), updated: now.toISOString() };
  lib.items.unshift(item);
  return item;
}

// Keep a saved design up to date with the editor. Returns "changed", "same", or "gone" when
// the entry is no longer in the list (deleted in another tab, say).
export function updateDesign(lib, id, design, now = new Date()) {
  const item = find(lib, id);
  if (!item) return "gone";
  const hash = pack(design);
  if (item.hash === hash) return "same";
  item.hash = hash;
  item.updated = now.toISOString();
  return "changed";
}

export function renameDesign(lib, id, name) {
  const item = find(lib, id);
  if (!item) return null;
  item.name = freeName(lib, name, id);
  return item;
}

// "Master" -> "Master copy"; a copy of a copy is "Master copy 2", not "Master copy copy".
function copyName(lib, name) {
  const tail = " copy";
  const base = name.replace(/ copy(?: \d+)?$/, "");
  return freeName(lib, [...base].slice(0, MAX_NAME - tail.length).join("").trim() + tail);
}

export function copyDesign(lib, id, now = new Date()) {
  const item = find(lib, id);
  const design = designOf(item);
  if (!design || lib.items.length >= MAX_DESIGNS) return null;
  const copy = { id: newId(lib), name: copyName(lib, item.name), hash: pack(design), updated: now.toISOString() };
  lib.items.splice(lib.items.indexOf(item) + 1, 0, copy);
  return copy;
}

// Changes went into a saved design that should have stayed as it was: put the entry back the
// way it was opened (`was`: its hash and date then) and keep `design`, the changed closet, as a
// copy right after it. Returns the copy, or null when the entry is gone or the list is full.
export function forkDesign(lib, id, design, was, now = new Date()) {
  const item = find(lib, id);
  if (!item || !was?.hash || lib.items.length >= MAX_DESIGNS) return null;
  const copy = { id: newId(lib), name: copyName(lib, item.name), hash: pack(design), updated: now.toISOString() };
  item.hash = was.hash;
  item.updated = was.updated;
  lib.items.splice(lib.items.indexOf(item) + 1, 0, copy);
  return copy;
}

export function removeDesign(lib, id) {
  const i = lib.items.findIndex((it) => it.id === id);
  if (i < 0) return false;
  lib.items.splice(i, 1);
  if (lib.current === id) lib.current = null;
  if (lib.aside === id) lib.aside = null;
  return true;
}

// What a row in the list shows. Price and counts are worked out from the design each time,
// so they can never disagree with what opens.
export function cardOf(item) {
  const design = designOf(item);
  const items = lineItems(design);
  return {
    id: item.id,
    name: item.name,
    hash: item.hash,
    updated: item.updated,
    design,
    layout: layoutName(design),
    modules: items.filter((it) => !it.crown && it.module?.style !== "filler").length, // cabinets: not the crown, not filler strips
    total: totalPrice(design),
  };
}

// The request: the chosen designs, in list order, with one total and one parts list for all of them.
export function cartOf(lib, ids) {
  const want = new Set(ids);
  const cards = lib.items.filter((it) => want.has(it.id)).map(cardOf);
  const parts = new Map();
  for (const c of cards) {
    for (const p of partsList(c.design)) {
      const row = parts.get(p.part) || { part: p.part, qty: 0, total: 0 };
      row.qty += p.qty;
      row.total += p.total;
      parts.set(p.part, row);
    }
  }
  return {
    cards,
    total: cards.reduce((a, c) => a + c.total, 0),
    modules: cards.reduce((a, c) => a + c.modules, 0),
    parts: [...parts.values()].sort((a, b) => a.part.localeCompare(b.part)),
  };
}

// ---- storage (DEMO: this browser) ---------------------------------------------------------
// LAUNCH: load and store the signed-in customer's list on Artisan's website here.
const keyFor = (owner) => `${KEY}:${String(owner || "guest").trim().toLowerCase().slice(0, 254)}`;

export function loadLibrary(owner, store = globalThis.localStorage) {
  try { return parseLibrary(store.getItem(keyFor(owner)) || ""); } catch { return emptyLibrary(); }
}
// Returns false when the browser would not keep it (private window, storage full).
export function storeLibrary(owner, lib, store = globalThis.localStorage) {
  try { store.setItem(keyFor(owner), JSON.stringify(lib)); return true; } catch { return false; }
}
