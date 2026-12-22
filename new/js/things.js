// What a closet is full of, for the lifelike picture (real.js): clothes with folds and collars, folded piles,
// shoes, bags, baskets, boxes, hats, a bench and a rug. The shapes are worked out once in a few variants and
// then used many times over, each time in another size and color, so a full closet stays light enough to turn
// on a phone. (The fine ones in roomprops.js are for pictures drawn ahead of time.) All sizes are inches.
import * as THREE from "three";
import { CLOTH, SKIN, linear, seeded } from "./real.js";
import { T } from "./catalog.js";

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const spow = (v, p) => Math.sign(v) * Math.abs(v) ** p;
const curve = (marks, t) => { let i = 0; while (i < marks.length - 2 && t > marks[i + 1][0]) i++; return mix(marks[i][1], marks[i + 1][1], ease(marks[i][0], marks[i + 1][0], t)); };
function hills(x, y, s = 0) { // soft random hills, -1 to 1
  const h = (i, j) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s | 0, 982451653); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
  const i = Math.floor(x), j = Math.floor(y), u = ease(0, 1, x - i), v = ease(0, 1, y - j);
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
}

// ---- a shape, put together from skins, sheets and tubes ---------------------------------------------------------
// part: 0 the thing itself, 1 the shadow line under an edge, 2 its second color, 3 lining, 4 wood, 5 steel, 6 black.
const PART = { self: 0, line: 1, second: 2, lining: 3, wood: 4, steel: 5, black: 6 };
class Shape {
  constructor() { this.p = []; this.n = []; this.m = []; this.i = []; }
  // points in a grid of `cols` by rows, joined up; `round`: the last column meets the first
  grid(rows, { part = 0, shade = 1, turn = false, flip = null, uv = null } = {}) {
    const at = this.p.length / 3, m = rows.length, w = rows[0].length, tmp = new Float64Array(m * w * 3), P = (k, j) => rows[k][j];
    let along = 0; const uvs = [];
    rows.forEach((r, k) => {
      if (k) { let d = 0; for (let j = 0; j < w; j++) d += Math.hypot(r[j][0] - rows[k - 1][j][0], r[j][1] - rows[k - 1][j][1], r[j][2] - rows[k - 1][j][2]); along += d / w; }
      let round = 0;
      r.forEach((q, j) => { if (j) round += Math.hypot(q[0] - r[j - 1][0], q[1] - r[j - 1][1], q[2] - r[j - 1][2]); uvs.push(uv ? uv(k / (m - 1), j / (w - 1)) : turn ? [along, round] : [round, along]); });
    });
    const face = (a, b, c) => { const [ax, ay, az] = P(...a), [bx, by, bz] = P(...b), [cx, cy, cz] = P(...c), ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const [k, j] of [a, b, c]) for (let e = 0; e < 3; e++) tmp[(k * w + j) * 3 + e] += n[e]; };
    for (let k = 0; k < m - 1; k++) for (let j = 0; j < w - 1; j++) { face([k, j], [k, j + 1], [k + 1, j]); face([k, j + 1], [k + 1, j + 1], [k + 1, j]); }
    // where the skin closes on itself its two edges share one normal
    const shut = rows.every((r) => Math.hypot(r[0][0] - r[w - 1][0], r[0][1] - r[w - 1][1], r[0][2] - r[w - 1][2]) < 1e-6);
    if (shut) for (let k = 0; k < m; k++) for (let e = 0; e < 3; e++) { const a = (k * w) * 3 + e, b = (k * w + w - 1) * 3 + e, s = tmp[a] + tmp[b]; tmp[a] = tmp[b] = s; }
    let out = flip;
    if (out == null) { // the skin should face away from its middle
      const c = [0, 0, 0]; rows.forEach((r) => r.forEach((q) => { for (let e = 0; e < 3; e++) c[e] += q[e] / (m * w); }));
      let s = 0; rows.forEach((r, k) => r.forEach((q, j) => { for (let e = 0; e < 3; e++) s += (q[e] - c[e]) * tmp[(k * w + j) * 3 + e]; })); out = s < 0;
    }
    rows.forEach((r, k) => r.forEach((q, j) => {
      const o = (k * w + j) * 3, l = (Math.hypot(tmp[o], tmp[o + 1], tmp[o + 2]) || 1) * (out ? -1 : 1);
      this.p.push(q[0], q[1], q[2]); this.n.push(tmp[o] / l, tmp[o + 1] / l, tmp[o + 2] / l); this.m.push(uvs[k * w + j][0], uvs[k * w + j][1], part, typeof shade === "function" ? shade(k / (m - 1), j / (w - 1)) : shade);
    }));
    for (let k = 0; k < m - 1; k++) for (let j = 0; j < w - 1; j++) { const a = at + k * w + j, b = a + w; this.i.push(a, a + 1, b, a + 1, b + 1, b); }
    return this;
  }
  // closed rings, one after the other; the ends can be shut
  skin(rings, { ends = [true, true], ...o } = {}) {
    this.grid(rings.map((r) => [...r, r[0]]), o);
    ends.forEach((on, e) => { if (on) this.cap(rings[e ? rings.length - 1 : 0], rings[e ? rings.length - 2 : 1], o); });
    return this;
  }
  cap(r, inner, { part = 0, shade = 1 } = {}) {
    const at = this.p.length / 3, n = r.length, c = [0, 1, 2].map((e) => r.reduce((s, q) => s + q[e] / n, 0)), d = [0, 1, 2].map((e) => inner.reduce((s, q) => s + q[e] / n, 0));
    let N = [0, 0, 0]; for (let j = 0; j < n; j++) { const a = r[j], b = r[(j + 1) % n], u = a.map((v, e) => v - c[e]), w = b.map((v, e) => v - c[e]); N[0] += u[1] * w[2] - u[2] * w[1]; N[1] += u[2] * w[0] - u[0] * w[2]; N[2] += u[0] * w[1] - u[1] * w[0]; }
    const l = Math.hypot(...N) || 1, s = (c[0] - d[0]) * N[0] + (c[1] - d[1]) * N[1] + (c[2] - d[2]) * N[2] < 0 ? -1 : 1; N = N.map((v) => (v / l) * s);
    for (const q of [c, ...r]) { this.p.push(...q); this.n.push(...N); this.m.push(q[0] - c[0], q[2] - c[2], part, typeof shade === "function" ? 1 : shade); }
    for (let j = 0; j < n; j++) this.i.push(at, at + 1 + j, at + 1 + ((j + 1) % n));
  }
  // a tube along a line of points, eased through them
  tube(pts, r, { seg = pts.length - 1, round = 6, closed = false, ...o } = {}) {
    const line = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), F = line.computeFrenetFrames(seg, closed), rows = [];
    for (let k = 0; k <= seg; k++) { const p = line.getPointAt(k / seg), N = F.normals[k], B = F.binormals[k], q = typeof r === "function" ? r(k / seg) : r; rows.push(Array.from({ length: round + 1 }, (_, j) => { const a = (j / round) * TAU, c = Math.cos(a) * q, s = Math.sin(a) * q; return [p.x + N.x * c + B.x * s, p.y + N.y * c + B.y * s, p.z + N.z * c + B.z * s]; })); }
    const mid = Math.floor(seg / 2), t = line.getPointAt(mid / seg), v = rows[mid][0], b = rows[mid][1], u = rows[mid + 1]?.[0] || rows[mid - 1][0], A = [b[0] - v[0], b[1] - v[1], b[2] - v[2]], C = [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
    const n = [A[1] * C[2] - A[2] * C[1], A[2] * C[0] - A[0] * C[2], A[0] * C[1] - A[1] * C[0]], way = n[0] * (v[0] - t.x) + n[1] * (v[1] - t.y) + n[2] * (v[2] - t.z);
    return this.grid(rows, { ...o, flip: rows[mid + 1] ? way < 0 : way > 0 });
  }
  ball(c, r, { seg = 8, rows = 5, ...o } = {}) {
    const R = Array.isArray(r) ? r : [r, r, r];
    return this.grid(Array.from({ length: rows + 1 }, (_, k) => { const t = (k / rows) * Math.PI; return Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * TAU; return [c[0] + R[0] * Math.sin(t) * Math.cos(a), c[1] + R[1] * Math.cos(t), c[2] + R[2] * Math.sin(t) * Math.sin(a)]; }); }), o);
  }
  // a turned shape: [radius, height] from the bottom up
  lathe(pts, seg = 28, o = {}) { return this.grid(pts.map(([r, y]) => Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * TAU; return [Math.cos(a) * r, y, Math.sin(a) * r]; })), o); }
  done() {
    const n = this.p.length / 3;
    return { position: new Float32Array(this.p), normal: new Float32Array(this.n), more: new Float32Array(this.m), index: n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i) };
  }
}

// ---- hanging clothes --------------------------------------------------------------------------------------------
// A garment face on: x across the shoulders, y down from the rod, z its thickness, on a wooden hanger. The skin is
// a flattened tube whose top follows the hanger, with folds that open toward the hem, and sleeves, collar,
// placket, pockets and buttons laid on it. Made SPAN wide; hung in a deeper cabinet it is drawn wider.
const SPAN = 13;
const CUTS = {
  shirt: { len: 29, thick: 1.15, top: 0.46, waist: 0.41, hem: 0.44, slope: 2.5, neck: 2.5, dip: 1.0, sleeve: 23, arm: [2.6, 1.7], fold: 0.3, tail: 0.6 },
  knit: { len: 25, thick: 1.7, top: 0.46, waist: 0.43, hem: 0.4, slope: 2.3, neck: 3.0, dip: 1.6, sleeve: 21, arm: [2.7, 1.75], fold: 0.18, tail: 0 },
  jacket: { len: 29, thick: 2.1, top: 0.49, waist: 0.43, hem: 0.46, slope: 2.2, neck: 2.6, dip: 0.6, sleeve: 23, arm: [2.8, 2.1], fold: 0.18, tail: 0 },
  coat: { len: 43, thick: 2.5, top: 0.5, waist: 0.46, hem: 0.54, slope: 2.4, neck: 2.8, dip: 0.6, sleeve: 25, arm: [3.0, 2.4], fold: 0.45, tail: 0 },
  dress: { len: 45, thick: 1.4, top: 0.36, waist: 0.3, hem: 0.52, slope: 1.6, neck: 3.2, dip: 3.0, sleeve: 0, arm: [0, 0], fold: 0.6, tail: 0 },
};
const TOP = 1.75; // from the rod to the collar

function hanger(s, fine) {
  const h = SPAN * 0.43, n = fine > 1 ? 14 : 8, r = fine > 1 ? 8 : 5, rings = [];
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * 2 - 1, y = -2.7 - 2.2 * Math.abs(t) ** 1.4, q = mix(0.46, 0.32, Math.abs(t)) * (Math.abs(t) > 0.985 ? 0.6 : 1);
    rings.push(Array.from({ length: r }, (_, j) => { const a = (j / r) * TAU; return [t * h, y + Math.sin(a) * q, Math.cos(a) * 0.2]; }));
  }
  s.skin(rings, { part: PART.wood, turn: true });
  const pts = [[0, -2.4, 0], [0, -1.0, 0]];
  for (let i = 0; i <= 8; i++) { const a = -Math.PI * 0.42 + (i / 8) * Math.PI * 1.32; pts.push([0.72 * Math.cos(a) - 0.05, 0.02 + 0.72 * Math.sin(a), 0]); }
  s.tube(pts, 0.085, { seg: fine > 1 ? 16 : 9, round: fine > 1 ? 5 : 4, part: PART.steel });
}

function garment(kind, seed, fine) {
  const s = new Shape(), rnd = seeded(seed * 7919 + kind.length * 31), c = CUTS[kind], len = c.len, thick = c.thick, y1 = -TOP - len; // the hem is at y1
  const top = c.top * SPAN, waist = c.waist * SPAN, hem = c.hem * SPAN, ph = [rnd() * TAU, rnd() * TAU, rnd() * TAU], sd = (rnd() * 1e6) | 0, swing = (rnd() - 0.5) * 0.05, k1 = 1.1 + rnd() * 0.5, k2 = 2.3 + rnd() * 0.8;
  const wide = (v) => curve([[0, hem], [0.55, waist], [0.86, top * 0.985], [1, top]], v), deep = (v) => (thick / 2) * curve([[0, 1.0], [0.4, 0.86], [0.8, 1.0], [0.94, 0.95], [0.985, 0.74], [1, 0.46]], v);
  const P = (a, v) => {
    const cs = Math.cos(a), sn = Math.sin(a), X = spow(cs, 0.82), Z = spow(sn, 0.62), x = X * wide(v), ax = Math.abs(x);
    const up = len - c.slope * ease(c.neck * 0.9, top, ax) ** 0.85 - (ax < c.neck ? (sn > 0 ? c.dip : c.dip * 0.3) * (1 - (ax / c.neck) ** 2) : 0), y0 = c.tail * X * X, y = y0 + v * (up - y0), low = 1 - v;
    const f = c.fold * low ** 0.7 * (0.62 * Math.sin(k1 * x + ph[0] + y * 0.03) + 0.38 * Math.sin(k2 * x + ph[1] - y * 0.05)), pull = 0.1 * ease(0.45, 0.95, v) * Math.sin(ax * 2.1 - y * 0.55 + ph[2]) * ease(1, top, ax);
    return [x, y1 + y, Z * deep(v) * (1 + 0.1 * hills(x * 0.35, y * 0.16, sd)) + f + pull + swing * x * low + 0.12 * hills(x * 0.22 + 9, y * 0.11, sd + 1)];
  };
  const front = (x, v, lift = 0) => { const X = clamp(x / wide(v), -0.999, 0.999), p = P(Math.acos(spow(X, 1 / 0.82)), v); p[2] += lift; return p; };
  const cols = fine > 1 ? 40 : 22, rows = Math.round((len / 30) * (fine > 1 ? 15 : 8)), rings = [];
  for (let k = 0; k <= rows; k++) { const v = 1 - (1 - k / rows) ** 1.25; rings.push(Array.from({ length: cols }, (_, j) => P((j / cols) * TAU, v))); }
  s.skin(rings);
  // a strip lying on the front between two edges, over a slightly larger dark one that reads as its shadow
  const patch = (xa, xb, v0, v1, lift, part = 0, nx = 2) => {
    const nv = Math.max(2, Math.round((v1 - v0) * len * (fine > 1 ? 0.3 : 0.16))), rowsOf = (g, z) => Array.from({ length: nv + 1 }, (_, j) => { const w = j / nv, v = clamp(mix(v0 - (g * 0.5) / len, v1 + (g * 0.5) / len, w)); return Array.from({ length: nx + 1 }, (_, i) => front(mix(xa(v) - g, xb(v) + g, i / nx), v, z)); });
    s.grid(rowsOf(0, lift), { part, flip: false });
    if (fine > 1) s.grid(rowsOf(0.055, lift * 0.55), { part: PART.line, flip: false });
  };
  const button = (x, v, r = 0.2) => { const p = front(x, v, 0.13); s.grid([Array.from({ length: 7 }, (_, j) => [p[0] + Math.cos((j / 6) * TAU) * r, p[1] + Math.sin((j / 6) * TAU) * r, p[2] - 0.03]), Array.from({ length: 7 }, () => [p[0], p[1], p[2] + 0.03])], { part: PART.second, flip: false }); };
  if (c.sleeve) for (const side of [-1, 1]) { // sleeves hang from the shoulder ends, a little forward of the body
    const L = c.sleeve + rnd(), fwd = (0.12 + rnd() * 0.2) * thick * (rnd() < 0.8 ? 1 : -1), s2 = (rnd() * 1e6) | 0, bend = 0.3 + rnd() * 0.5, y0 = len - c.slope + 0.1;
    const at = (t, a, grow = 0) => {
      const cap = ease(0, 0.1, t) ** 0.55, start = 1 - ease(0, 0.12, t) ** 0.6, rx = (mix(c.arm[0], c.arm[1], ease(0, 0.95, t)) * mix(0.3, 1, cap) + grow) * (1 + 0.02 * Math.sin(t * 27 + a * 2 + ph[0]) * ease(0.25, 0.5, t));
      const rz = Math.min(thick * 0.5 + 0.06, rx * 0.72) * mix(0.35, 1, cap) + grow, crush = (0.13 * hills(a * 1.3 + 3 + t * 5, t * L * 0.3, s2) + 0.05 * hills(a * 2.6 - t * 9, t * L * 0.75, s2 + 1)) * (0.45 + 0.7 * ease(0.3, 0.45, t) * (1 - ease(0.55, 0.75, t)) + 0.8 * ease(0.8, 0.93, t));
      const x = side * (top - 1.35 - 2.1 * start + 0.75 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) - 0.7 * t * t) + spow(Math.cos(a), 0.9) * (rx + crush);
      return [x, y1 + y0 - L * t + 0.42 * start + 0.25 * Math.cos(a) * -side * t, fwd * ease(0.05, 0.4, t) + bend * 0.5 * t * t + spow(Math.sin(a), 0.9) * (rz + crush)];
    };
    const n = fine > 1 ? 15 : 8, m = fine > 1 ? 16 : 9;
    s.skin(Array.from({ length: n + 1 }, (_, k) => Array.from({ length: m }, (_, j) => at((k / n) ** 1.15, (j / m) * TAU))));
    if (fine > 1 && (kind === "shirt" || kind === "knit")) { const h = 2.4; s.skin([0, 1, 2].map((k) => Array.from({ length: m }, (_, j) => at(1 - (h / L) * (1 - k / 2) + 0.004, (j / m) * TAU, k === 0 ? 0.02 : 0.1)))); }
  }
  const ring = (rx, rz, low, prof, a0, a1, n) => { // a collar: a cross section carried around the neck
    const r2 = [];
    for (let k = 0; k <= n; k++) { const a = mix(a0, a1, k / n), f = Math.max(0, Math.sin(a)), y = y1 + len - 0.25 - low * f * f; r2.push(prof(f).map(([r, h]) => [Math.cos(a) * (rx + r), y + h, Math.sin(a) * (rz + r * 0.7)])); }
    s.skin(r2);
  };
  const cn = fine > 1 ? 16 : 9;
  if (kind === "shirt") {
    ring(c.neck * 0.86, 0.95, 1.1, (f) => [[-0.05, -0.9], [-0.04, 0.5], [0.05, 0.72], [0.2, 0.66], [0.75, -0.85 - 0.95 * f ** 3], [0.66, -0.92 - 0.95 * f ** 3], [0.14, 0.4], [0.05, -0.9]], Math.PI / 2 + 0.16, Math.PI / 2 + TAU - 0.16, cn);
    patch(() => -0.6, () => 0.6, 0.03, 0.955, 0.08);
    if (fine > 1) { for (let y = len - 3.6; y > 4; y -= 4.2) button(0, y / len, 0.19); if (rnd() < 0.6) patch(() => 2.1, () => 5.4, 0.66, 0.66 + 4.4 / len, 0.07); }
  } else if (kind === "knit") {
    ring(c.neck * 0.92, 1.05, 1.5, () => Array.from({ length: 6 }, (_, j) => [0.28 * Math.cos((j / 6) * TAU), -0.25 + 0.48 * Math.sin((j / 6) * TAU)]), 0, TAU, cn);
    s.skin([0, 1, 2].map((k) => Array.from({ length: cols }, (_, j) => { const p = P((j / cols) * TAU, (k / 2) * (2.4 / len)); return [p[0] * 1.012, p[1], p[2] * (k === 2 ? 1.02 : 1.12)]; })));
  } else if (kind === "jacket" || kind === "coat") {
    const v0 = kind === "coat" ? 0.66 : 0.5, V = (v) => c.neck * 0.95 * ease(v0, 1, v) ** 0.9, w = kind === "coat" ? 3.4 : 2.6, wideAt = (v) => w * curve([[v0, 0.05], [mix(v0, 1, 0.62), 1], [mix(v0, 1, 0.7), 0.72], [1, 0.62]], v);
    patch((v) => -V(v), (v) => V(v), v0 + 0.01, 0.97, 0.03, PART.lining, 3);
    patch((v) => V(v), (v) => V(v) + wideAt(v), v0, 0.985, 0.17); patch((v) => -V(v) - wideAt(v), (v) => -V(v), v0, 0.985, 0.17);
    ring(c.neck * 0.95, 1.05, 0.4, (f) => [[-0.05, -0.9], [0, 0.55], [0.14, 0.8], [0.34, 0.72], [1.05, -1.25 - 0.6 * f], [0.9, -1.35 - 0.6 * f], [0.24, 0.4], [0.1, -0.9]], Math.PI / 2 + 0.75, Math.PI / 2 + TAU - 0.75, cn);
    patch(() => -0.12, () => 0.02, 0.01, v0, 0.11, PART.line, 1);
    for (const v of kind === "coat" ? [0.62, 0.5, 0.38] : [0.47, 0.36]) { button(kind === "coat" ? 2.1 : 0.7, v, 0.38); if (kind === "coat") button(-2.1, v, 0.38); }
    if (fine > 1) for (const q of [-1, 1]) patch(() => (q > 0 ? 2.8 : -6.6), () => (q > 0 ? 6.6 : -2.8), 0.3, 0.3 + 2 / len, 0.15);
  } else if (kind === "dress") {
    s.skin([0, 1, 2].map((k) => Array.from({ length: cols }, (_, j) => { const p = P((j / cols) * TAU, 0.66 + (k / 2) * (1.2 / len)); return [p[0] * 1.02, p[1], p[2] * 1.16]; })));
  }
  hanger(s, fine);
  return s.done();
}
// Trousers folded over the hanger's bar: two layers, a cuff on one side and the waistband on the other.
function trousers(seed, fine) {
  const s = new Shape(), rnd = seeded(seed * 977 + 5), w = 0.31 * SPAN, sd = (rnd() * 1e6) | 0, thick = 1.35, len = 22, y0 = -4.1;
  for (const e of [-1, 1]) {
    const L = len - (e > 0 ? 0 : 1.2 + rnd() * 2), rings = [], n = fine > 1 ? 12 : 7, m = fine > 1 ? 22 : 12;
    for (let k = 0; k <= n; k++) {
      const v = (k / n) ** 1.2, y = -L * v, half = w * (1 - 0.06 * v * (e > 0 ? 1 : -0.6)), t = thick * 0.24;
      rings.push(Array.from({ length: m }, (_, j) => { const a = (j / m) * TAU, x = spow(Math.cos(a), 0.75) * half, arch = e * (thick * 0.27) * Math.sqrt(ease(0, 0.06, v)) + e * 0.1 * v; return [x, y0 + y + 0.02 * x, arch + spow(Math.sin(a), 0.7) * t * (0.75 + 0.3 * Math.cos((x / half) * Math.PI)) + 0.13 * hills(x * 0.3, y * 0.12, sd + e) * ease(0, 0.3, v)]; }));
    }
    s.skin(rings);
    s.skin(rings.slice(-2).map((r) => r.map(([x, y, z]) => { const cz = e * thick * 0.27; return [x * 1.012, y, cz + (z - cz) * 1.3]; })));
  }
  hanger(s, fine);
  return s.done();
}
// What the light meets instead of all those folds.
function plainCoat(len, pants) {
  const s = new Shape(), w = SPAN * (pants ? 0.3 : 0.44), t = 0.5, y0 = pants ? -4.2 : -TOP - 0.6, rows = pants ? [[w, y0], [w * 0.95, y0 - len + 1]] : [[1.6, y0], [w * 0.95, y0 - 1.9], [w, y0 - 3], [w * 0.88, y0 - len * 0.45], [w * 0.92, y0 - len + 1.2]];
  s.skin(rows.map(([a, y]) => [[-a, y, -t], [a, y, -t], [a, y, t], [-a, y, t]]));
  return s.done();
}

// ---- folded things ----------------------------------------------------------------------------------------------
// One folded piece, 1 by 1 by 1: a few layers of cloth, each rounded at the front where it turns back on itself,
// a little uneven, sagging toward its open sides. Drawn at `size`.
function folded(layers, size, seed, fine) {
  const s = new Shape(), [w, h, d] = size, hl = h / layers, M = fine > 1 ? 9 : 5, N = fine > 1 ? 18 : 10;
  for (let l = 0; l < layers; l++) {
    const inX = 0.1 * hills(l * 1.7, 0.3, seed) - 0.05 * l, inZ = 0.16 * hills(l * 2.3, 4.1, seed), rings = [];
    for (let i = 0; i <= M; i++) {
      const e = i / M, X = -Math.cos(e * Math.PI) * 0.5 * 0.6 + (e - 0.5) * 0.4, end = Math.min(e, 1 - e), half = (hl / 2) * mix(0.7, 1.05, ease(0, 0.12, end) ** 0.5), ring = [];
      for (let j = 0; j < N; j++) {
        const a = (j / N) * TAU + 0.02, cs = Math.cos(a), sn = Math.sin(a), front = cs > 0, px = X * (w + inX * 2);
        let Z = spow(cs, front ? 0.36 : 0.22) * (d / 2 - (front ? 0 : 0.1)), Y = spow(sn, front ? 0.8 : 0.4) * half;
        Z += front ? inZ + 0.16 * hills(px * 0.5, l * 3 + 1, seed + 5) : 0; Y *= 1 + 0.14 * hills(px * 0.45, Z * 0.4 + l * 7, seed + 2);
        ring.push([px, hl * (l + 0.5) + Y + 0.09 * hills(px * 0.24, Z * 0.2, seed + 3) - 0.12 * Math.abs(X * 2) ** 4 - 0.08 * ease(d * 0.3, d * 0.5, Z), Z]);
      }
      rings.push(ring);
    }
    s.skin(rings, { turn: true });
  }
  return s.done();
}
const FOLDS = {
  knit: { cloth: CLOTH.knit, h: [2.2, 2.8], layers: 2, n: [3, 4] }, poplin: { cloth: CLOTH.poplin, h: [0.95, 1.25], layers: 2, n: [4, 7] },
  twill: { cloth: CLOTH.twill, h: [1.6, 2.0], layers: 3, n: [3, 5] }, terry: { cloth: CLOTH.terry, h: [2.3, 2.8], layers: 2, n: [3, 4] },
};

// ---- bags, baskets, hats, vases -----------------------------------------------------------------------------------
const oval = (hw, hd, y, p, n) => Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU; return [spow(Math.cos(a), p) * hw, y, spow(Math.sin(a), p) * hd]; });
function bag(kind, fine) { // 11 wide, 7.5 high, 5 deep, its front toward +z
  const s = new Shape(), tote = kind === "tote", w = tote ? 12 : 11, h = tote ? 9 : 7.4, d = tote ? 5.4 : 4.6, n = fine > 1 ? 30 : 18, y0 = 0.35, rows = fine > 1 ? 7 : 4;
  const hw = (v) => (w / 2) * mix(1, tote ? 1.06 : 0.84, v), hd = (v) => (d / 2) * mix(1, tote ? 0.72 : 0.5, v ** 1.3) * (1 + 0.06 * Math.sin(v * Math.PI)), rings = [oval(hw(0) * 0.94, hd(0) * 0.9, y0, 0.32, n)];
  for (let k = 0; k <= rows; k++) { const v = k / rows; rings.push(oval(hw(v), hd(v), y0 + 0.12 + v * (h - 0.12), 0.32, n)); }
  if (tote) rings.push(oval(hw(1) * 0.96, hd(1) * 0.85, y0 + h, 0.32, n), oval(hw(1) * 0.95, hd(1) * 0.82, y0 + h - 3, 0.32, n), oval(hw(1) * 0.93, hd(1) * 0.8, y0 + h - 6, 0.32, n));
  s.skin(rings);
  for (const v of [0, 1]) s.tube(oval(hw(v) + 0.02, hd(v) + 0.02, y0 + 0.12 + v * (h - 0.12), 0.32, n).filter((_, i) => i % 2 === 0), 0.1, { seg: n, round: 4, closed: true, part: PART.second });
  const zAt = (y) => hd(clamp((y - y0) / h)), hx = w * 0.23, hh = tote ? 5.6 : 3.7;
  if (!tote) { // the flap over the front, and its lock
    const low = y0 + h * 0.46, rowsOf = Array.from({ length: 9 }, (_, j) => { const v = j / 8, drop = v < 0.25 ? 0 : (v - 0.25) / 0.75; return Array.from({ length: 11 }, (_, i) => { const u = i / 10, x = (u - 0.5) * 2 * hw(1) * 1.02, y = mix(y0 + h + 0.14, low + 0.9 * Math.abs(u * 2 - 1) ** 6, drop); return [x * mix(1, 1.1, drop), y, v < 0.25 ? mix(-hd(1), hd(1) + 0.1, v / 0.25) : zAt(y) + 0.18]; }); });
    s.grid(rowsOf, { flip: true });
    s.ball([0, low + 1.05, zAt(low + 1) + 0.24], [0.75, 0.5, 0.16], { seg: 10, rows: 4, part: PART.steel });
  }
  for (const z of tote ? [-1, 1] : [1]) {
    const zc = tote ? z * hd(1) : 0, base = y0 + h + (tote ? -1.6 : 0.2);
    s.tube(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (i / 8); return [-Math.cos(a) * hx, base + Math.sin(a) ** 0.75 * (hh + (tote ? 1.6 : 0)), zc + (tote ? z * 0.5 : -0.2) * Math.sin(a) + (tote ? z * 0.15 : 0)]; }), 0.23, { seg: fine > 1 ? 16 : 10, round: 5, part: PART.second });
  }
  return s.done();
}
function fedora(fine) {
  const s = new Shape(), n = fine > 1 ? 32 : 20, el = (rx, rz, f) => Array.from({ length: n }, (_, j) => { const a = (j / n) * TAU; return f(Math.cos(a) * rx, Math.sin(a) * rz, a); });
  const brim = (o, dy) => el(3.2 + o, 3.8 + o, (x, z, a) => [x, 0.55 + dy + 0.55 * (o / 2.4) ** 2 * Math.cos(a) ** 2 - 0.35 * (o / 2.4) * Math.max(0, Math.sin(a)), z]);
  s.skin([brim(-0.1, 0), brim(1.2, 0), brim(2.35, 0), brim(2.45, 0.06), brim(2.35, 0.13), brim(1.2, 0.13), brim(-0.1, 0.13)], { ends: [false, false] });
  const crown = [], m = fine > 1 ? 11 : 7;
  for (let k = 0; k <= m; k++) { const v = k / m, up = Math.min(1, v / 0.72), over = clamp((v - 0.72) / 0.28), sc = mix(1, 0.86, up) * (1 - over ** 1.6); crown.push(el(3.2 * sc, 3.8 * sc, (x, z, a) => { const pinch = 0.55 * ease(0.35, 1, up) * Math.max(0, Math.sin(a)) ** 2 * Math.sign(x) * (1 - over); return [x - pinch, 0.5 + 4.5 * up ** 0.9 + 0.25 * Math.sin(over * Math.PI) - over * ease(1, 0, Math.abs(x) / 1.6), z]; })); }
  s.skin(crown, { ends: [false, true] });
  s.skin([0, 1, 2].map((k) => el(3.27 - k * 0.05, 3.87 - k * 0.055, (x, z) => [x, 0.6 + k * 0.6, z])), { ends: [false, false], part: PART.black });
  return s.done();
}
function basket(fine) { // 1 by 1 by 1, open on top, a towel in it
  const s = new Shape(), n = fine > 1 ? 32 : 20, W = 12, H = 7.5, D = 11, rr = (k, y) => oval((W / 2) * k, (D / 2) * k, y, 0.3, n), uv = (k, j) => [j * 44, k * 11];
  s.skin([rr(0.9, 0), rr(0.95, 0.3), rr(0.98, H * 0.5), rr(1, H - 0.4), rr(1, H), rr(0.94, H), rr(0.93, H * 0.6), rr(0.92, H * 0.55)], { uv });
  s.tube(rr(1, H).filter((_, i) => i % 2 === 0), 0.3, { seg: n, round: 5, closed: true });
  s.tube([[-1.9, H - 1.5, D / 2 + 0.05], [-1.5, H - 2.2, D / 2 + 0.6], [0, H - 2.5, D / 2 + 0.85], [1.5, H - 2.2, D / 2 + 0.6], [1.9, H - 1.5, D / 2 + 0.05]], 0.24, { seg: 10, round: 5, part: PART.wood });
  const lay = (y) => oval(W * 0.42, D * 0.42, y, 0.4, n);
  s.skin([lay(H * 0.6), lay(H * 0.86), oval(W * 0.38, D * 0.38, H * 0.95, 0.5, n)], { part: PART.second });
  return s.done();
}
const vase = (fine) => new Shape().lathe([[0.01, 0], [1.5, 0.02], [1.95, 0.6], [2.45, 1.7], [2.7, 3], [2.5, 4.3], [1.9, 5.4], [1.15, 6.3], [0.85, 7.1], [1.1, 7.85], [1.02, 7.95], [0.75, 7.3], [0.7, 6.6]], fine > 1 ? 28 : 18).done();

// ---- shoes ----------------------------------------------------------------------------------------------------------
// A shoe is 9.8" long with its toe toward +z: cross sections from heel to toe, [how far along, half width, height].
const SHOE = 9.8, SHOES = {
  sneaker: { sole: 1.0, grow: 0.17, open: [0.06, 0.4], shape: [[0, 1.0, 2.8], [0.05, 1.24, 3.05], [0.2, 1.28, 2.8], [0.34, 1.26, 2.75], [0.46, 1.34, 2.6], [0.6, 1.52, 2.2], [0.76, 1.62, 1.85], [0.88, 1.44, 1.6], [0.95, 1.02, 1.3], [0.985, 0.62, 1.16], [1, 0.12, 1.08]] },
  loafer: { sole: 0.42, grow: 0.09, open: [0.05, 0.47], heel: 0.55, shape: [[0, 0.85, 2.1], [0.05, 1.08, 2.35], [0.2, 1.12, 2.05], [0.36, 1.08, 1.8], [0.48, 1.24, 1.85], [0.62, 1.46, 1.62], [0.78, 1.5, 1.3], [0.9, 1.2, 1.05], [0.965, 0.78, 0.85], [0.99, 0.42, 0.72], [1, 0.08, 0.66]] },
  boot: { sole: 0.6, grow: 0.12, open: [0.03, 0.34], heel: 0.7, shape: [[0, 1.0, 5.9], [0.05, 1.25, 6.1], [0.18, 1.34, 6.15], [0.32, 1.26, 6.0], [0.4, 1.22, 4.2], [0.5, 1.34, 3.0], [0.64, 1.5, 2.35], [0.78, 1.55, 1.9], [0.9, 1.3, 1.58], [0.965, 0.88, 1.25], [0.99, 0.48, 1.06], [1, 0.1, 0.98]] },
  pump: { sole: 0.16, grow: 0.03, open: [0.04, 0.72], lift: 3.1, shape: [[0, 0.75, 1.9], [0.05, 0.98, 2.15], [0.2, 1.02, 1.75], [0.36, 0.98, 1.3], [0.52, 1.1, 1.15], [0.66, 1.3, 1.1], [0.8, 1.22, 1.0], [0.9, 0.86, 0.85], [0.97, 0.42, 0.62], [1, 0.06, 0.45]] },
};
function shoe(type, fine) {
  const s = new Shape(), t = SHOES[type], bed = (q) => (t.lift ? t.lift * (1 - ease(0.12, 0.72, q)) : 0), N = fine > 1 ? 26 : 14, J = fine > 1 ? 7 : 4, y0 = t.sole - 0.05, high = t.heel || 0;
  const at = (q) => { let i = 0; while (i < t.shape.length - 2 && q > t.shape[i + 1][0]) i++; const [s0, w0, h0] = t.shape[i], [s1, w1, h1] = t.shape[i + 1], u = clamp((q - s0) / (s1 - s0)), e = 0.5 * u + 0.5 * u * u * (3 - 2 * u); return [mix(w0, w1, e), mix(h0, h1, e)]; };
  const on = (q, a, lift = 0) => { const [w, h] = at(q); return [spow(Math.cos(a), 0.62) * (w + lift), y0 + (h - y0 + lift) * Math.abs(Math.sin(a)) ** 0.8 + bed(q) + high, (q - 0.5) * SHOE]; };
  const up = [], so = [];
  for (let k = 0; k <= N; k++) {
    const q = 0.5 - 0.5 * Math.cos((Math.PI * k) / N), [w, h] = at(q), z = (q - 0.5) * SHOE, b = bed(q) + high, open = q > t.open[0] && q < t.open[1], ring = [];
    for (let j = 0; j <= J; j++) { const e = j / J; ring.push(open ? [w * (1 - 0.16 * e * e), y0 + (h - y0) * e + b, z] : [on(q, (Math.PI / 2) * e)[0], on(q, (Math.PI / 2) * e)[1], z]); }
    if (open) ring.push([w * 0.74, h + b - 0.02, z], [w * 0.68, y0 + (h - y0) * 0.5 + b, z], [w * 0.5, y0 + 0.22 + b, z]); else for (let i = 0; i < 3; i++) ring.push([0.001, h + b, z]);
    for (let i = ring.length - 1; i >= 0; i--) ring.push([-ring[i][0], ring[i][1], z]);
    up.push(ring);
    const o = w + t.grow * ease(1, 0.97, q), z2 = z * (1 + (t.grow * 2) / SHOE);
    const side = [[o * 0.93, b, z2], [o, b + 0.12, z2], [o, b + t.sole - 0.06, z2], [o - 0.06, b + t.sole, z2], [w * 0.9, b + t.sole + 0.02, z2]];
    so.push([...side, ...side.map(([x, y, zz]) => [-x, y, zz]).reverse()]);
  }
  s.skin(up); s.skin(so, { part: PART.second });
  const line = (pts, r, part = PART.line) => s.tube(pts, r, { seg: Math.max(6, pts.length), round: 4, part });
  if (type === "sneaker" && fine > 1) for (let i = 0; i < 5; i++) { const q = mix(0.43, 0.63, i / 4); line(Array.from({ length: 6 }, (_, k) => on(q, mix(1.05, Math.PI - 1.05, k / 5), 0.1)), 0.085, PART.second); }
  if (type === "loafer") { line(Array.from({ length: 12 }, (_, i) => { const a = Math.PI * (i / 11); return on(Math.min(0.5 + 0.36 * Math.sin(a) ** 0.7, 0.9), Math.PI / 2 - Math.cos(a) * 0.86, 0.02); }), 0.07); s.grid([0.5, 0.61].map((q) => Array.from({ length: 9 }, (_, k) => on(q, mix(0.12, Math.PI - 0.12, k / 8), 0.09))), { flip: false }); }
  if (type === "boot") for (const sd of [1, -1]) s.grid([0, 1, 2, 3].map((j) => [0.12, 0.27].map((q) => { const [w, h] = at(q), e = mix(0.42, 0.97, j / 3); return [sd * w * (1 - 0.16 * e * e) * 1.012, y0 + (h - y0) * e + high, (q - 0.5) * SHOE]; })), { part: PART.black, flip: sd < 0 });
  if (t.heel) s.skin([0, t.heel].map((y) => Array.from({ length: 12 }, (_, j) => { const a = (j / 12) * TAU; return [spow(Math.cos(a), 0.7) * 1.12, y, -SHOE * 0.36 + spow(Math.sin(a), 0.7) * 1.42]; })), { part: PART.second });
  if (t.lift) s.skin([0, 1, 2, 3, 4].map((k) => { const v = k / 4, r = mix(0.24, 0.86, v ** 2.2); return Array.from({ length: 10 }, (_, j) => { const a = (j / 10) * TAU; return [Math.cos(a) * r, v * (t.lift + 0.05), -SHOE * 0.4 - 0.25 * (1 - v) + Math.sin(a) * r * 0.95]; }); }));
  return s.done();
}
const LOOKS = [ // kind, color, cloth, sole
  ["sneaker", "#f1efe9", CLOTH.leather, "#efece5", 0.55], ["loafer", "#5a3d29", 0, "#1d1815", 0.34], ["boot", "#8b6a4b", CLOTH.wool, "#1f1a17", 0.95], ["pump", "#1c1b1c", 0, "#141313", 0.3], ["sneaker", "#cdc7bc", CLOTH.wool, "#f4f1ea", 0.95],
  ["boot", "#26221f", 0, "#151312", 0.34], ["loafer", "#1d1c1d", 0, "#141313", 0.3], ["pump", "#c2a485", 0, "#a48868", 0.35], ["sneaker", "#2f3135", CLOTH.wool, "#efece5", 0.95], ["loafer", "#a27850", CLOTH.wool, "#2a211b", 0.95],
];

// ---- furniture -----------------------------------------------------------------------------------------------------
const BENCH = { w: 20, l: 42, low: 11.4, high: 18 };
function seat(fine) { // the tufted cushion, long side along z
  const s = new Shape(), { w, l, low, high } = BENCH, h = high - low, nx = 3, nz = 7, px = w / nx, pz = l / nz, M = fine > 1 ? 44 : 22, N = fine > 1 ? 48 : 26, rings = [];
  const dent = (X, Z) => { const u = X / px + (nx - 1) / 2, v = Z / pz + (nz - 1) / 2, du = u - clamp(Math.round(u), 0, nx - 1), dv = v - clamp(Math.round(v), 0, nz - 1), r = Math.hypot(du * px, dv * pz); return 0.85 * Math.exp(-((r / 1.25) ** 2)) + 0.2 * (1 - Math.min(1, Math.abs(du) * 5)) + 0.2 * (1 - Math.min(1, Math.abs(dv) * 5)); };
  for (let i = 0; i <= M; i++) {
    const e = i / M, Z = (-Math.cos(e * Math.PI) * 0.12 + (e - 0.5) * 0.76) * l, end = ease(0, 1.4, l / 2 - Math.abs(Z)) ** 0.5;
    rings.push(Array.from({ length: N }, (_, j) => { const a = (j / N) * TAU, X = spow(Math.cos(a), 0.3) * (w / 2) * mix(0.94, 1, end); let Y = low + h / 2 + spow(Math.sin(a), 0.3) * (h / 2) * mix(0.72, 1, end); if (Math.sin(a) > 0) Y -= dent(X, Z) * ease(low + h * 0.6, high - 0.1, Y); return [X, Y, Z]; }));
  }
  s.skin(rings, { turn: true });
  for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) s.ball([(i - 1) * px, high - 0.95, (k - 3) * pz], [0.42, 0.24, 0.42], { seg: 7, rows: 3 });
  for (const y of [low + 0.5, low + h * 0.62]) s.tube(oval(w / 2 + 0.02, l / 2 + 0.02, y, 0.2, 24), 0.14, { seg: 60, round: 4, closed: true, shade: 0.7 });
  return s.done();
}
function throwOver(fine) { // a wool throw over one end of it
  const s = new Shape(), { w, l, high } = BENCH, t0 = l / 2 - 13.5, tw = 11, dA = 8.2, dB = 6.6, seatW = w + 0.5, run = dA + seatW + dB, nu = fine > 1 ? 24 : 12, nv = fine > 1 ? 34 : 18;
  const at = (u, v, lift) => {
    const q = v * run, z = t0 + (u - 0.5) * tw * (1 + 0.05 * Math.sin(v * 9)), f = 0.62 * Math.sin(u * 13 + v * 3.1 + Math.sin(v * 5)) + 0.3 * Math.sin(u * 24 - v * 4), R = 1.1;
    let X, Y;
    if (q < dA) { X = -seatW / 2 - 0.15 - f * 0.55 * (1 - q / dA) - lift; Y = high - R - (dA - q) + R * 0.9 * ease(dA - 2, dA, q); } else if (q > dA + seatW) { const k = q - dA - seatW; X = seatW / 2 + 0.15 + f * 0.55 * (k / dB) + lift; Y = high - R - k + R * 0.9 * ease(2, 0, k); } else { const k = (q - dA) / seatW; X = -seatW / 2 + seatW * k; Y = high + 0.12 + f * 0.13 - 0.2 * Math.abs(k * 2 - 1) ** 6 + lift; }
    return [X, Y, z + 0.3 * Math.sin(v * 7 + 1)];
  };
  for (const lift of [0.18, 0]) s.grid(Array.from({ length: nv + 1 }, (_, j) => Array.from({ length: nu + 1 }, (_, i) => at(i / nu, j / nv, lift))), { flip: lift > 0 ? null : null });
  for (const v of [0, 1]) for (let i = 0; i < 22; i++) { const p = at((i + 0.5) / 22, v, 0.08); s.tube([p, [p[0], p[1] - 0.8, p[2] + 0.06 * Math.sin(i * 5)], [p[0], p[1] - 1.7, p[2] + 0.12 * Math.sin(i * 3)]], 0.12, { seg: 2, round: 3 }); }
  return s.done();
}
function fringe() { // 40 wide, at the end of a rug
  const s = new Shape(), r = seeded(8);
  for (let i = 0; i < 74; i++) { const x = -20 + 0.27 + i * 0.54, a = (r() - 0.5) * 0.7, e = 2 + r() * 0.5; s.tube([[x, 0.4, -0.1], [x + a * 0.4, 0.16, 1], [x + a, 0.09, e]], 0.12, { seg: 2, round: 3 }); }
  return s.done();
}

// ---- pictures of cloth ------------------------------------------------------------------------------------------------
// Each is light grey (the color of the thing tints it) and repeats every few inches (clothSize in real.js), so a
// thread is a thread whatever it is on.
const grey = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const WEAVES = [
  (g, s) => { g.fillStyle = "#fff"; g.fillRect(0, 0, s, s); },
  (g, s, r) => { g.fillStyle = grey(240); g.fillRect(0, 0, s, s); for (let i = 0; i < s; i += 3) { g.fillStyle = grey(200 + r() * 55, 0.3); g.fillRect(0, i, s, 1.5); g.fillStyle = grey(190 + r() * 60, 0.3); g.fillRect(i, 0, 1.5, s); } },
  (g, s, r) => { g.fillStyle = grey(246); g.fillRect(0, 0, s, s); for (let i = 0; i < 12; i++) { g.fillStyle = grey(150, 0.62); g.fillRect((i * s) / 12, 0, s / 36, s); } for (let i = 0; i < s; i += 3) { g.fillStyle = grey(205 + r() * 50, 0.22); g.fillRect(0, i, s, 1.5); } },
  (g, s) => { // knit: columns of V stitches
    g.fillStyle = grey(150); g.fillRect(0, 0, s, s); const cols = 12, w = s / cols, h = s / 16; g.lineCap = "round";
    for (let i = 0; i < cols; i++) for (let j = -1; j < 17; j++) for (const k of [0, 1]) { const x = i * w + (k ? w * 0.75 : w * 0.25), y = j * h, gr = g.createLinearGradient(x - w * 0.25, 0, x + w * 0.25, 0); gr.addColorStop(0, grey(178)); gr.addColorStop(0.5, grey(250)); gr.addColorStop(1, grey(178)); g.strokeStyle = gr; g.lineWidth = w * 0.38; g.beginPath(); g.moveTo(x + (k ? w * 0.13 : -w * 0.13), y); g.lineTo(x + (k ? -w * 0.1 : w * 0.1), y + h * 1.15); g.stroke(); }
  },
  (g, s, r) => { // wool: a faint herringbone under loose fibres
    g.fillStyle = grey(224); g.fillRect(0, 0, s, s); const w = s / 16;
    for (let i = 0; i < 16; i++) for (let y = -w; y < s + w; y += 4) { g.strokeStyle = grey(i % 2 ? 176 : 190, 0.35); g.lineWidth = 1.6; g.beginPath(); g.moveTo(i * w, y + (i % 2 ? w : 0)); g.lineTo((i + 1) * w, y + (i % 2 ? 0 : w)); g.stroke(); }
    for (let i = 0; i < 1600; i++) { const x = r() * s, y = r() * s, a = r() * TAU, l = 3 + r() * 7; g.strokeStyle = grey(r() < 0.5 ? 255 : 120, 0.16); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  },
  (g, s, r) => { g.fillStyle = grey(206); g.fillRect(0, 0, s, s); g.lineWidth = 2; for (let i = -s; i < s; i += 5) { g.strokeStyle = grey(236 + r() * 19, 0.6); g.beginPath(); g.moveTo(i, s); g.lineTo(i + s, 0); g.stroke(); } for (let i = 0; i < 700; i++) { g.fillStyle = grey(r() * 255, 0.12); g.fillRect(r() * s, r() * s, 1.5, 5 * r()); } },
  (g, s, r) => { g.fillStyle = grey(228); g.fillRect(0, 0, s, s); for (let i = 0; i < s; i += 2) { g.fillStyle = grey(150 + r() * 105, 0.3); g.fillRect(0, i, s, 1 + r()); g.fillStyle = grey(150 + r() * 105, 0.3); g.fillRect(i, 0, 1 + r(), s); } },
  (g, s, r) => { g.fillStyle = grey(205); g.fillRect(0, 0, s, s); for (let i = 0; i < 2400; i++) { g.strokeStyle = grey(175 + r() * 80, 0.8); g.lineWidth = 1.6; g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 2, r() * 6, r() * 6 + 4); g.stroke(); } },
  (g, s, r) => { g.fillStyle = grey(222); g.fillRect(0, 0, s, s); for (let i = 0; i < 1500; i++) { const x = r() * s, y = r() * s, R = 3 + r() * 3; g.fillStyle = grey(236 + r() * 16, 0.5); g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill(); g.strokeStyle = grey(190, 0.3); g.lineWidth = 0.6; g.stroke(); } },
  (g, s, r) => { // wicker
    g.fillStyle = grey(60); g.fillRect(0, 0, s, s); const rows = 12, h = s / rows, w = s / 5;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 6; i++) { const x = i * w + (j % 2 ? w / 2 : 0), l = 190 + r() * 60, gr = g.createLinearGradient(0, j * h, 0, (j + 1) * h); gr.addColorStop(0, grey(l * 0.62)); gr.addColorStop(0.45, grey(l)); gr.addColorStop(1, grey(l * 0.55)); g.fillStyle = gr; g.beginPath(); g.rect(x + 1, j * h + 1, w - 2, h - 2); g.fill(); }
  },
];
const paint = (w, h, draw) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true }); draw(g, w, h); return g; };
function clothPictures() {
  const s = 256, data = new Uint8Array(s * s * 4 * WEAVES.length);
  WEAVES.forEach((draw, i) => data.set(paint(s, s, (g) => draw(g, s, seeded(i * 97 + 3))).getImageData(0, 0, s, s).data, i * s * s * 4));
  const t = new THREE.DataArrayTexture(data, s, s, WEAVES.length);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
const asPicture = (g) => { const t = new THREE.CanvasTexture(g.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
// A wool rug with a quiet pattern of open diamonds, w by l inches.
const rugPicture = (w, l) => asPicture(paint(512, Math.round((512 * l) / w), (g, W, H) => {
  const k = W / w, dx = 9.5 * k, dy = 14.7 * k;
  g.fillStyle = "#c4bcb0"; g.fillRect(0, 0, W, H); g.lineJoin = "round";
  for (let a = -1; a < w / 9.5 + 1; a++) for (let b = -1; b < l / 7.35 + 1; b++) for (const [m, col, lw] of [[1, "#8f8371", 0.55], [0.52, "#a89c89", 0.36]]) { const cx = (a + 0.5 + (b % 2 ? 0.5 : 0)) * dx - dx * 0.1, cy = ((b + 0.5) * dy) / 2; g.strokeStyle = col; g.lineWidth = lw * k; g.beginPath(); g.moveTo(cx, cy - (dy / 2) * m); g.lineTo(cx + (dx / 2) * m, cy); g.lineTo(cx, cy + (dy / 2) * m); g.lineTo(cx - (dx / 2) * m, cy); g.closePath(); g.stroke(); }
  g.fillStyle = "#c4bcb0"; for (const [a, b, c, d] of [[0, 0, w, 3.4], [0, l - 3.4, w, 3.4], [0, 0, 3.4, l], [w - 3.4, 0, 3.4, l]]) g.fillRect(a * k, b * k, c * k, d * k);
  g.strokeStyle = "#857865"; g.lineWidth = 0.6 * k; g.strokeRect(3.1 * k, 3.1 * k, (w - 6.2) * k, (l - 6.2) * k);
}));
// Outside the window: a pale morning over a garden, far out of focus. Small on purpose, so it stays soft.
const gardenPicture = () => asPicture(paint(64, 64, (g) => {
  const r = seeded(5), sky = g.createLinearGradient(0, 0, 0, 64);
  for (const [k, v] of [[0, "#cfdbe4"], [0.45, "#e3e8ea"], [0.6, "#e9eae6"], [0.68, "#b4baae"], [1, "#a3aa9b"]]) sky.addColorStop(k, v);
  g.fillStyle = sky; g.fillRect(0, 0, 64, 64);
  for (const [y, size, n, colors] of [[37, 2.2, 34, ["#cfd3cd", "#c2c8bf", "#d6d9d4"]], [41, 2, 40, ["#a3aa9d", "#b1b7ab", "#969e8f"]], [45, 2.2, 40, ["#99a190", "#a7ae9f", "#8b9382"]]]) for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r() * 3)]; g.globalAlpha = 0.8; g.beginPath(); g.ellipse((i + r()) * (64 / n), y + (r() - 0.5) * 2, size * (0.6 + r() * 0.7), size * (0.8 + r()) * (r() < 0.2 ? 2 : 1), 0, 0, 7); g.fill(); }
}));

// ---- filling a closet ------------------------------------------------------------------------------------------------
const SHIRTS = [["#f1efea", 1], ["#e9e4da", 1], ["#ffffff", 2], ["#cfd3d6", 1], ["#d9cfbf", 6], ["#8b9198", 1], ["#34363b", 1], ["#f4f2ee", 1], ["#b9c4cf", 1]];
const KNITS = ["#d8cdbb", "#b9a78f", "#8d857b", "#5c564f", "#ece6da", "#3a3937", "#a57f57"], TAILORED = ["#3a3937", "#26272a", "#6b655d", "#8a7c6a", "#4c4a4a"], COATS = ["#b08d63", "#2b2b2d", "#8a8177", "#d3c6b1", "#55504a"];
const DRESSES = [["#1e1e20", 1], ["#d9cdbb", 6], ["#7c6a58", 1], ["#f0ebe1", 6], ["#6f3a2c", 1]], PANTS = [["#2c2d31", 4], ["#535a63", 5], ["#8f8471", 5], ["#5d5750", 4], ["#c9bca6", 5], ["#3b414a", 5]];
const PILES = { knit: KNITS, poplin: ["#f1efea", "#e2dccf", "#8b9198", "#34363b", "#cfc3b0"], twill: ["#535a63", "#3b414a", "#8f8471", "#25272c"], terry: ["#f3f0ea", "#e4ddd0", "#cbc1b2"] };
const BAGS = [["#1f1e1e", "flap", "#121212"], ["#c9b79c", "tote", "#8a6f50"], ["#7a5638", "flap", "#4d3521"], ["#e4dccd", "flap", "#b8a88e"], ["#a9825a", "tote", "#7a5a3a"], ["#3b3430", "tote", "#221d1a"]], BOXES = ["#cfc4b2", "#8f877c", "#e2dacb"], HATS = ["#8d7a63", "#3a3734", "#b7a48a"];
const light = (hex) => { const n = linear(hex); return 0.3 * n[0] + 0.59 * n[1] + 0.11 * n[2]; };
// What stands on a cabinet's shelves, from the bottom up, for one, two or three things side by side.
const SHELVES = [["pile:twill", "pile:knit", "pile:twill"], ["bag:4", "pile:poplin", "bag:3"], ["pile:poplin", "pile:terry", "pile:poplin"], ["hat:1", "pile:knit", "bag:1"], ["pile:knit", "pile:poplin", "hat:0"], ["pile:terry", "bag:2", "pile:knit"]];
const SHOWN = [["bag:1", "vase", "bag:3"], ["pile:knit", "bag:3", "pile:poplin"], ["books", "pile:terry", "vase"], ["pile:poplin", "hat:0", "bag:0"], ["vase", "books", "pile:knit"]];

export class Things {
  constructor({ fine = 2 } = {}) { this.fine = fine; this.made = new Map(); }
  // The pictures the shapes are painted with, given to the light once.
  ready(real) {
    if (real.u.cloth.value) return;
    this.pictures ||= [clothPictures(), gardenPicture(), rugPicture(60, 84)];
    [real.u.cloth.value, real.u.viewTex.value, real.u.rugTex.value] = this.pictures;
  }
  kind(real, name) {
    const [a, b, c] = name.split(":"), f = this.fine, once = (make) => () => { if (!this.made.has(name)) this.made.set(name, make()); return this.made.get(name); }; // a second light engine takes the same shapes
    return real.kind(name, once(() => {
      if (a === "hang") return { shape: b === "pants" ? trousers(+c, f) : garment(b, +c, f), rough: plainCoat(b === "pants" ? 22 : CUTS[b].len, b === "pants") };
      if (a === "fold") return { shape: folded(FOLDS[b].layers, FOLD_SIZE(b), +c * 37 + 5, f) };
      return { shape: { bag: () => bag(b, f), hat: () => fedora(f), basket: () => basket(f), vase: () => vase(f), shoe: () => shoe(b, f), seat: () => seat(f), throw: () => throwOver(f), fringe }[a]() };
    }));
  }
  put(real, name, o) { this.kind(real, name); real.thing(name, o); }

  // One thing in a cabinet: m is where the cabinet is, (x, y, z) the place in it, `ry` how far it is turned.
  at(m, x, y, z, ry = 0) {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(m), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m));
    if (ry) q.multiply(new THREE.Quaternion(0, Math.sin(ry / 2), 0, Math.cos(ry / 2)));
    return { p: p.toArray(), q: q.toArray() };
  }
  fill(real, list, m, unit, name) {
    this.ready(real);
    list.forEach((f, i) => this[f.kind](real, f, m, unit, `${name}/${i}`));
  }

  // clothes along a rod: by kind, light to dark, as a tidy closet is kept
  hang(real, { axis, a0, a1, y, c, span, avail, seed }, m, unit, name) {
    const rnd = seeded(seed), pick = (l) => l[Math.floor(rnd() * l.length)], variants = this.fine > 1 ? 3 : 2;
    const kinds = avail > 52 ? [["coat", 0.34], ["dress", 0.4], ["shirt", 0.1], ["jacket", 0.16]] : avail > 30 ? [["shirt", 0.46], ["jacket", 0.22], ["knit", 0.1], ["pants", 0.22]] : [["pants", 1]];
    const items = []; let pos = a0 + 1;
    while (pos < a1 - 1) {
      let r = rnd(), kind = kinds[0][0];
      for (const [k, p] of kinds) { if (r < p) { kind = k; break; } r -= p; }
      const base = kind === "pants" ? 1.35 : CUTS[kind].thick, thick = base * (0.9 + rnd() * 0.25);
      if (pos + thick > a1 - 1) break;
      const [color, cloth] = kind === "shirt" ? pick(SHIRTS) : kind === "dress" ? pick(DRESSES) : kind === "pants" ? pick(PANTS) : [pick({ knit: KNITS, jacket: TAILORED, coat: COATS }[kind]), kind === "knit" ? CLOTH.knit : CLOTH.wool];
      const full = kind === "pants" ? 22 : CUTS[kind].len, len = Math.min(avail - 3.5 - (kind === "pants" ? 2.4 : 0), full + (rnd() - 0.5) * 3);
      if (len > full * 0.6) items.push({ kind, thick, color, cloth, sy: len / full, sz: thick / base, gap: 0.3 + rnd() * 0.6, v: Math.floor(rnd() * variants) });
      pos += thick + 0.6;
    }
    const order = ["coat", "dress", "jacket", "shirt", "knit", "pants"];
    items.sort((p, r) => order.indexOf(p.kind) - order.indexOf(r.kind) || light(r.color) - light(p.color));
    const used = items.reduce((s, it) => s + it.thick + it.gap, 0), slack = Math.max(0, a1 - a0 - 2 - used) / Math.max(1, items.length);
    let x = a0 + 1;
    items.forEach((it, i) => {
      const mid = x + it.thick / 2 + slack / 2, yaw = (rnd() - 0.5) * 0.13; x += it.thick + it.gap + slack;
      const o = axis === "x" ? this.at(m, mid, y + 0.53, c, Math.PI / 2 + yaw) : this.at(m, c, y + 0.53, mid, yaw);
      this.put(real, `hang:${it.kind}:${it.v}`, { unit, key: `${name}.${i}`, ...o, s: [span / SPAN, it.sy, it.sz], color: linear(it.color), cloth: it.cloth, second: it.kind === "shirt" ? [0.8, 0.76, 0.68] : [0.02, 0.018, 0.016], rough: it.kind === "dress" && it.cloth === 1 ? 0.62 : 0.93 });
    });
    // for the bounced light the whole rail is one block of cloth
    if (items.length) { const L = Math.min(avail - 6, 30), mean = items.reduce((s, it) => linear(it.color).map((v, k) => s[k] + v / items.length), [0, 0, 0]), o = axis === "x" ? this.at(m, (a0 + a1) / 2, y - L / 2 - 2, c) : this.at(m, c, y - L / 2 - 2, (a0 + a1) / 2); real.bulk(o.p, axis === "x" ? [(a1 - a0) / 2 - 1, L / 2, span * 0.42] : [span * 0.42, L / 2, (a1 - a0) / 2 - 1], mean, unit, Math.abs(o.q[3]) > 0.9999 ? null : o.q); }
  }

  // what stands on one shelf. rank: which shelf it is from the bottom, of how many; glass: it is on show
  shelf(real, { w, z1, z0, top, gap, rank, of, glass, low, seed }, m, unit, name) {
    const rnd = seeded(seed), inner = w - 2 * T, dz = z1 - z0, n = Math.max(1, Math.round((inner - 1) / 11.8)), turn = Math.floor(seed % 97), set = glass ? SHOWN : SHELVES;
    let list = Array.from({ length: n }, (_, k) => set[(rank + turn) % set.length][(k + (turn >> 2)) % 3]);
    if (rank === of - 1 && !glass && gap > 7.5) list = Array(n).fill(`box:${turn % 3}`); // boxes on top, baskets at the bottom
    if (rank === 0 && low && gap > 9.5 && !glass) list = Array(Math.max(1, Math.round((inner - 1) / 15))).fill("basket");
    const step = (inner - 1) / list.length;
    list.forEach((what, k) => {
      const x = T + 0.5 + step * (k + 0.5), sw = Math.min(10.6, step - 0.9), key = `${name}.${k}`; let [kind, arg] = what.split(":");
      if ((kind === "bag" && (gap < 11.5 || step < 9.5)) || (kind === "hat" && (gap < 7.5 || step < 12)) || (kind === "vase" && gap < 9.5)) { kind = "pile"; arg = ["knit", "poplin", "terry"][k % 3]; }
      if (kind === "pile") this.pile(real, { x, z1, top, gap, w: sw, dz, cloth: arg }, rnd, m, unit, key);
      else if (kind === "bag") { const [color, shape, second] = BAGS[+arg], bh = Math.min(1.1, (gap - (shape === "tote" ? 4.6 : 4.4)) / (shape === "tote" ? 9 : 7.4)), bw = Math.min(1, (step - 1.4) / (shape === "tote" ? 12.6 : 11.2)); if (bh > 0.55) this.put(real, `bag:${shape}`, { unit, key, ...this.at(m, x, top, z1 - 4.2, (rnd() - 0.5) * 0.24), s: [bw, bh, Math.min(bw, 1)], color: linear(color), cloth: CLOTH.leather, second: linear(second), rough: 0.5 }); }
      else if (kind === "box") this.box(real, x, top, z1 - 0.4, Math.min(step - 0.8, 10.8), Math.min(gap - 1.6, 7.2), Math.min(dz, 11.5), BOXES[+arg % 3], m, unit, key);
      else if (kind === "basket") this.put(real, "basket", { unit, key, ...this.at(m, x, top, z1 - 0.6 - Math.min(dz - 0.8, 11) / 2), s: [Math.min(step - 1, 15) / 12, Math.min(gap - 3, 8.5) / 7.5, Math.min(dz - 0.8, 11) / 11], color: linear("#c9a878"), cloth: CLOTH.wicker, second: linear("#ece6da"), rough: 0.93 });
      else if (kind === "hat") this.put(real, "hat", { unit, key, ...this.at(m, x, top, z1 - 6, 0.3 + (rnd() - 0.5) * 0.5), color: linear(HATS[+arg % 3]), cloth: CLOTH.wool, rough: 0.95 });
      else if (kind === "vase") { const v = Math.min(1.1, (gap - 2) / 8); this.put(real, "vase", { unit, key, ...this.at(m, x - (step > 9 ? 1.6 : 0), top, z1 - 5), s: [v, v, v], color: linear("#e9e3d7"), rough: 0.5 }); if (step > 9) this.put(real, "vase", { unit, key: `${key}b`, ...this.at(m, x + 2.9, top, z1 - 3.6), s: [0.58, 0.58, 0.58], color: linear("#8d8378"), rough: 0.55 }); }
      else if (kind === "books") this.books(real, x, top, z1, step, gap, rnd, m, unit, key);
    });
  }
  pile(real, { x, z1, top, gap, w, dz, cloth }, rnd, m, unit, key) {
    const f = FOLDS[cloth], pal = PILES[cloth], main = pal[Math.floor(rnd() * pal.length)], n = f.n[0] + Math.floor(rnd() * (f.n[1] - f.n[0] + 1)), size = FOLD_SIZE(cloth); let y = top;
    for (let i = 0; i < n; i++) {
      const h = mix(...f.h, rnd()); if (y + h > top + gap - 1.4) break;
      const base = linear(rnd() < 0.68 ? main : pal[Math.floor(rnd() * pal.length)]), d = Math.min(dz, 11.5) * mix(0.93, 1, rnd()), k = [0.92, 1, 0.96][i % 3];
      this.put(real, `fold:${cloth}:${Math.floor(rnd() * (this.fine > 1 ? 3 : 2))}`, { unit, key: `${key}.${i}`, ...this.at(m, x + (rnd() - 0.5) * 0.5, y, z1 - d / 2 - rnd() * 0.5, (rnd() - 0.5) * 0.05), s: [(w * mix(0.92, 1, rnd())) / size[0], h / size[1], d / size[2]], color: base.map((v) => v * k), cloth: f.cloth, rough: 0.95 });
      y += h - 0.04;
    }
    if (y > top + 1) { const o = this.at(m, x, (top + y) / 2, z1 - Math.min(dz, 11.5) / 2); real.bulk(o.p, [w * 0.46, (y - top) / 2, Math.min(dz, 11.5) * 0.46], linear(main), unit, Math.abs(o.q[3]) > 0.9999 ? null : o.q); }
  }
  // boxes and books are boards, in cloth
  plank(real, m, unit, key, [x0, x1], [y0, y1], [z0, z1], o) { const { p, q } = this.at(m, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); real.board({ unit, key, c: p, h: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], q, ...o }); }
  box(real, x, y, z1, w, h, d, color, m, unit, key) {
    const cloth = { skin: SKIN.cloth + CLOTH.linen, color: linear(color), r: 0.16 }, a = w / 2, z0 = z1 - d, P = (k, ...r) => this.plank(real, m, unit, `${key}${k}`, ...r);
    P("b", [x - a, x + a], [y, y + h - 1.5], [z0, z1], cloth); P("l", [x - a - 0.12, x + a + 0.12], [y + h - 1.7, y + h], [z0 - 0.12, z1 + 0.12], cloth);
    const ly = y + (h - 1.6) * 0.52; P("t", [x - 1.35, x + 1.35], [ly - 0.7, ly + 0.7], [z1, z1 + 0.07], { skin: SKIN.steel, color: [0.48, 0.36, 0.17], r: 0.03, casts: false }); P("p", [x - 1.15, x + 1.15], [ly - 0.5, ly + 0.5], [z1 + 0.05, z1 + 0.09], { skin: SKIN.plain, color: linear("#f4f0e6"), r: 0, casts: false });
  }
  books(real, x, y, z1, room, gap, rnd, m, unit, key) {
    const pal = ["#e6e0d4", "#2b2b2d", "#a08a70", "#6b655d", "#c7baa5"]; let yy = y;
    for (let i = 0; i < 3 + Math.floor(rnd() * 2) && yy + 2 < y + gap; i++) {
      const w = Math.min(room - 0.8, mix(8.4, 10.2, rnd())) / 2, d = w * 1.5, h = mix(0.8, 1.35, rnd()), sx = (rnd() - 0.5) * 0.5, c = { skin: SKIN.cloth + CLOTH.linen, color: linear(pal[Math.floor(rnd() * 5)]), r: 0.05 }, z = z1 - 0.5, P = (k, ...r) => this.plank(real, m, unit, `${key}${i}${k}`, ...r);
      P("a", [x + sx - w, x + sx + w], [yy, yy + 0.13], [z - d, z], c); P("b", [x + sx - w, x + sx + w], [yy + h - 0.13, yy + h], [z - d, z], c); P("s", [x + sx - w, x + sx + w], [yy, yy + h], [z - 0.15, z], c); P("p", [x + sx - w + 0.2, x + sx + w - 0.2], [yy + 0.12, yy + h - 0.12], [z - d + 0.2, z - 0.1], { skin: SKIN.plain, color: linear("#efe9dc"), r: 0 });
      yy += h;
    }
    if (y + gap - yy > 6) this.put(real, "vase", { unit, key: `${key}v`, ...this.at(m, x + 1, yy, z1 - 4.8), s: [0.5, 0.5, 0.5], color: linear("#3b3733"), rough: 0.5 });
  }
  // a pair on a sloped shelf: x is the middle of the pair, the shelf at y = 0
  shoes(real, { x, z = 0.1, seed }, m, unit, name) {
    const rnd = seeded(seed), [type, color, cloth, sole, rough] = LOOKS[seed % LOOKS.length];
    for (const side of [-1, 1]) this.put(real, `shoe:${type}`, { unit, key: `${name}${side}`, ...this.at(m, x + side * 1.72, 0.25, z + (rnd() - 0.5) * 0.25, side * (0.03 + rnd() * 0.05)), color: linear(color), cloth, second: linear(sole), rough });
  }

  // ---- the room's own things
  furnish(real, list, unit) { this.ready(real); for (const f of list) this[f.kind](real, f, unit); }
  rug(real, { x, z, w, l }, unit) {
    real.board({ unit, key: "rug", c: [x, 0.3, z], h: [w / 2, 0.3, l / 2], r: 0.25, skin: SKIN.rug, spot: 1.4, albedo: [0.55, 0.49, 0.4] });
    real.u.rugAt.value.set(x - w / 2, z - l / 2, w, l);
    for (const s of [-1, 1]) this.put(real, "fringe", { unit, key: `f${s}`, p: [x, 0, z + s * (l / 2)], q: s > 0 ? [0, 0, 0, 1] : [0, 1, 0, 0], s: [w / 40, 1, 1], color: linear("#cdc5b8"), rough: 1 });
  }
  bench(real, { x, z, w, l }, unit) { // the long side goes along the longer way
    const across = w > l, [a, b] = across ? [l, w] : [w, l], q = across ? [0, Math.SQRT1_2, 0, Math.SQRT1_2] : [0, 0, 0, 1], s = [a / BENCH.w, 1, b / BENCH.l];
    this.put(real, "seat", { unit, key: "seat", p: [x, 0, z], q, s, color: linear("#a2978b"), cloth: CLOTH.linen, rough: 0.95 }); this.put(real, "throw", { unit, key: "throw", p: [x, 0, z], q, s, color: linear("#76716b"), cloth: CLOTH.wool, rough: 1 });
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion(...q)).setPosition(x, 0, z), P = (k, ...r) => this.plank(real, m, unit, `bench${k}`, ...r, { skin: SKIN.metal, color: [0.0145, 0.0135, 0.013], r: 0.08 }), fx = a / 2 - 1.4, fz = b / 2 - 1.6, h = BENCH.low;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(`l${sx}${sz}`, [sx * fx - 0.42, sx * fx + 0.42], [0, h], [sz * fz - 0.42, sz * fz + 0.42]);
    for (const e of [-1, 1]) { P(`s${e}`, [e * fx - 0.36, e * fx + 0.36], [h - 0.8, h], [-fz, fz]); P(`e${e}`, [-fx, fx], [h - 0.8, h], [e * fz - 0.36, e * fz + 0.36]); }
    real.bulk([x, 14.5, z], across ? [b / 2, 3, a / 2] : [a / 2, 3, b / 2], linear("#a2978b"), unit);
  }
}
const FOLD_SIZE = (cloth) => [10, (FOLDS[cloth].h[0] + FOLDS[cloth].h[1]) / 2, 11];
