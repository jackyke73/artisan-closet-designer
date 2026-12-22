// The views a customer adds for the PDF stay with their closet: after a reload, or when it is opened again another day, they
// are there. They are kept in this browser under a short sum of the closet's text (its link), so the closet on screen, a saved
// one and one put aside for a link each find their own.
// The store is one object, { sum: { at, shots } }, `at` counting up: the ones used longest ago make room for new ones.
export const MOST = 24;

export function sumOf(text) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

const nums = (list, n) => Array.isArray(list) && list.length === n && list.every(Number.isFinite);
// A view as it was kept, or null: from where (a spot and a direction, or one of the two named ways), as drawn, doors open or not.
export function cleanView(v) {
  const p = v?.pose;
  if (!p || typeof p !== "object") return null;
  if (!p.whole && !(p.look && p.pos === undefined) && !(nums(p.pos, 3) && nums(p.q, 4) && [p.zoom, p.fov, p.aspect].every((x) => Number.isFinite(x) && x > 0) && (!p.flat || p.halfH > 0))) return null;
  return { pose: p, sketch: !!v.sketch, doorsOpen: !!v.doorsOpen };
}

const read = (raw) => { try { const o = JSON.parse(raw || "{}"); return o && typeof o === "object" && !Array.isArray(o) ? o : {}; } catch { return {}; } };

export function viewsOf(raw, text, most) {
  const it = read(raw)[sumOf(text)];
  return (Array.isArray(it?.shots) ? it.shots : []).map(cleanView).filter(Boolean).slice(0, most);
}

// The store with the views of this closet in it. `before`: the closet's text before the change that is being kept; what was kept
// under it goes, unless `still` says that a saved closet, or one put aside, is that closet as well.
export function keepViews(raw, text, shots, before = null, still = () => false) {
  const all = read(raw), key = sumOf(text), old = before === null ? null : sumOf(before);
  if (old && old !== key && !still(before)) delete all[old];
  if (shots.length) all[key] = { at: 1 + Math.max(0, ...Object.values(all).map((v) => v?.at || 0)), shots };
  else delete all[key];
  const keys = Object.keys(all).sort((a, b) => (all[b]?.at || 0) - (all[a]?.at || 0));
  return JSON.stringify(Object.fromEntries(keys.slice(0, MOST).map((k) => [k, all[k]])));
}
