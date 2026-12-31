// "My designs": the closets a customer has saved, and which of them go in one request to Artisan.
// DEMO: the list is kept in this browser, one list per signed-in email. At launch the two
// storage functions at the bottom call Artisan's website instead; nothing else changes.
// Everything above them is plain data, so it runs (and is tested) without a browser.
import { decode, encode, totalPrice, lineItems, partsList, layoutName, isWalk, isCustom, defaultDesign, fixPlaces, isModuleLine } from "./design.js";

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
export const pack = (design) => { const text = encode(design); const clean = decode(text); return clean ? encode(clean) : text; };

export const find = (lib, id) => lib.items.find((it) => it.id === id) || null;
export const designOf = (item) => (item ? decode(item.hash) : null);
export const sameDesign = (item, design) => !!item && item.hash === pack(design);

// Has a design been worked on? Not while it has no cabinets, and not while it is still the sample
// closet. The sample reads differently depending on how it got on screen (fresh from
// defaultDesign(), placed by the editor, or back out of storage in another key order), so both
// sides are written the same way before they are compared.
const tidy = (design) => { const d = decode(encode(design)) || design; fixPlaces(d); return encode(d); };
export const workedOn = (design) => lineItems(design).length > 0 && tidy(design) !== tidy(defaultDesign());
// Nothing of the customer's is in it yet: the sample closet as it comes, or its room emptied
// ("New design"). A room they have measured in is theirs, even before the first cabinet goes in,
// so this is a narrower test than workedOn(): it decides what is worth putting aside for a link.
const emptied = () => { const d = defaultDesign(); d.walls.back.modules = []; return d; };
export const untouched = (design) => { const t = tidy(design); return t === tidy(defaultDesign()) || t === tidy(emptied()); };
// The customer's own work, kept when they move on from it (another design, signing out): anything
// but the sample closet or its empty room. A room measured in, with no cabinet yet, is theirs too:
// it goes into My designs like any other (the list shows it as 0 modules, its tick box greyed out).
export const ownWork = (design) => !!design && !untouched(design);

// Is this saved entry the closet `design`? Usually the stored text says so at once. But a design
// fresh from a link, or stored by an earlier version of the designer, has no cabinet places
// written in it, and the editor writes them the moment it starts. So that the same closet is not
// taken for two different ones, texts that differ are compared again written the editor's way.
function sameAs(design) {
  const hash = design ? pack(design) : null;
  let mine = null; // worked out only when a text differs
  return (item) => {
    if (!item || !hash) return false;
    if (item.hash === hash) return true;
    const theirs = designOf(item);
    return !!theirs && tidy(theirs) === (mine ??= tidy(design));
  };
}
export const sameCloset = (item, design) => sameAs(design)(item);
// The same test for two designs that are not in the list (the stored one and a link, say).
export const sameWork = (a, b) => !!a && !!b && sameCloset({ hash: encode(a) }, b);

// Which saved design a page that is starting has on screen. `lib.current` alone can't say: the
// list and the stored design are kept apart, and saving a shared link, or a second tab, leaves
// them out of step. It is the one marked open only if it really is `design`; failing that, and
// only when `anyOther` (not for a link), a saved design with exactly that content: the one the
// other tab had open.
export function itemFor(lib, design, anyOther = false) {
  const same = sameAs(design);
  const open = find(lib, lib.current);
  if (same(open)) return open;
  return (anyOther && lib.items.find(same)) || null;
}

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

// A page is starting, perhaps on a shared link (`link`, or null). `stored` is the closet this
// browser was on, `aside` the one an earlier link put aside. Opening a link must never cost the
// customer a closet of their own, so this says what has to be kept, without touching anything:
//   keep    the closet that belongs behind "Back to my own design" (null: nothing does)
//   extra   a second closet of theirs, which must join My designs because only one fits there
//   noRoom  there is such a closet and the list is full: the link must not be opened at all
// A closet is theirs when it is more than the sample closet or its empty room, or is a saved
// design. The one put aside first stays behind the button: it is the one they have had longest
// without it being in My designs, and the other is the one a switch of designs files anyway.
export function linkPlan(lib, link, stored, aside) {
  const theirs = (d) => !!d && (!untouched(d) || !!itemFor(lib, d, true));
  const prior = theirs(aside) ? aside : null;
  const before = link && theirs(stored) && !sameWork(stored, link) ? stored : null;
  const extra = prior && before && !sameWork(prior, before) && !itemFor(lib, before, true) ? before : null;
  return { keep: prior || before, extra, noRoom: !!extra && lib.items.length >= MAX_DESIGNS };
}

// The same, for a list that another tab may have changed. `seen` is the entry's text as this tab
// last read or wrote it (null: nothing to compare with). When the entry is no longer that, the
// other tab's work is never written over: "behind" when this tab has nothing new (the entry is
// left alone), "clash" when it was changed in both (the caller keeps both, see forkDesign).
export function syncDesign(lib, id, design, seen, now = new Date()) {
  const item = find(lib, id);
  if (!item) return "gone";
  if (changedElsewhere(item, pack(design), seen)) return sameCloset({ hash: seen }, design) ? "behind" : "clash";
  return updateDesign(lib, id, design, now);
}
// Has someone else changed this entry since this tab last read or wrote it (`seen`)? `hash` is
// this tab's own closet as it would be stored. Only a real change counts: cabinet places written
// in by the editor as it started are the same closet (see sameCloset), not somebody's work.
function changedElsewhere(item, hash, seen) {
  if (!seen || item.hash === seen || item.hash === hash) return false;
  const was = decode(seen);
  return !was || !sameCloset(item, was);
}

// Closets saved without an account (`items`) go into the list of the person they belong to: as many as there is room for, the
// one on the screen (`first`, its id) before all, then the newest. Returns a Map from each entry's id to the one it has now.
// (One that is there already, by its name and all, is that one. Two that are alike but have names of their own are two closets.
// The others keep their ids, so another tab that has one of them open, or ticked, still finds it.)
export function takeAlong(lib, items, first = null) {
  const moved = new Map(), there = new Set(lib.items);
  for (const it of items) {
    const design = designOf(it), twin = [...there].find((o) => o.name === it.name && sameWork(designOf(o), design));
    if (!twin) continue;
    there.delete(twin);
    moved.set(it.id, twin.id);
  }
  const rest = items.filter((it) => !moved.has(it.id));
  const fit = new Set([...rest].sort((a, b) => (b.id === first) - (a.id === first)).slice(0, MAX_DESIGNS - lib.items.length));
  for (const it of rest.reverse()) if (fit.has(it)) { // the newest is added last, so that it stays on top
    const item = { ...it, id: find(lib, it.id) ? newId(lib) : it.id, name: freeName(lib, it.name) };
    lib.items.unshift(item);
    moved.set(it.id, item.id);
  }
  return moved;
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

// "Keep the original", for a list another tab may have changed. Normally that is forkDesign():
// the entry goes back to how this tab opened it (`was`) and `design` becomes a copy. But when the
// entry was changed elsewhere since this tab last read or wrote it (`seen`), that newer work is
// not put back: it stays where it is, this tab's closet becomes a copy, and the closet as it was
// first opened is added as one more copy when there is room (so all three are kept).
// Returns { copy, original, elsewhere }, or null when the entry is gone or the list is full.
export function keepApart(lib, id, design, was, seen, now = new Date()) {
  const item = find(lib, id);
  if (!item) return null;
  if (!changedElsewhere(item, pack(design), seen)) {
    const copy = forkDesign(lib, id, design, was, now);
    return copy && { copy, original: item, elsewhere: false };
  }
  const copy = forkDesign(lib, id, design, item, now); // the entry itself is left exactly as it is
  if (!copy) return null;
  let original = null;
  if (was?.hash && decode(was.hash) && !lib.items.some((it) => it.hash === was.hash) && lib.items.length < MAX_DESIGNS) {
    original = { id: newId(lib), name: copyName(lib, item.name), hash: was.hash, updated: was.updated || now.toISOString() };
    lib.items.splice(lib.items.indexOf(copy) + 1, 0, original);
  }
  return { copy, original, elsewhere: true };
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
    modules: items.filter(isModuleLine).length,
    total: totalPrice(design),
  };
}

// Which of the ticked designs can still go in a request: the ones still in the list that have a
// cabinet. A closet that was deleted or emptied after it was ticked drops out.
export function sendable(lib, ids) {
  const want = new Set(ids);
  return lib.items.filter((it) => want.has(it.id) && cardOf(it).modules > 0).map((it) => it.id);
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

// A browser that blocks site data throws on reading the property itself, before the try in the
// two functions below is entered. Then there is no store, and the list lasts for the visit.
const local = () => { try { return globalThis.localStorage; } catch { return null; } };

export function loadLibrary(owner, store = local()) {
  try { return parseLibrary(store.getItem(keyFor(owner)) || ""); } catch { return emptyLibrary(); }
}
// Returns false when the browser would not keep it (private window, storage full).
export function storeLibrary(owner, lib, store = local()) {
  try { store.setItem(keyFor(owner), JSON.stringify(lib)); return true; } catch { return false; }
}
// Has anyone but `owner` kept a list in this browser? A closet that was in the browser before
// anyone signed in is known to be the customer's only when nobody else has (it was made before
// the designer asked for a sign-in). When the browser can't say, the answer is yes.
export function othersHere(owner, store = local()) {
  try {
    const mine = keyFor(owner), guest = keyFor(null);
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(`${KEY}:`) && k !== mine && k !== guest) return true;
    }
    return false;
  } catch { return true; }
}
