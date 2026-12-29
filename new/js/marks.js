// The outlines over the lifelike picture: the cabinet that is picked, the one under the pointer (with its name),
// any that overlap something, and a thin one of each cabinet that is cut away for the eye. The browser draws them, in an SVG over the canvas, so they stay sharp and the
// finished picture under them does not have to be drawn again for a click.
import * as THREE from "three";

const SVG = "http://www.w3.org/2000/svg";
const NEAR = 0.5; // what is closer to the camera than this is cut off (standing inside, part of a cabinet can be behind you)

export class Marks {
  constructor(container, before = null) {
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("class", "marks3d");
    this.svg.setAttribute("aria-hidden", "true");
    this.tag = document.createElement("div");
    this.tag.className = "mark-tag";
    this.tag.hidden = true;
    container.insertBefore(this.svg, before);
    container.insertBefore(this.tag, before);
    this.list = [];
    this.over = null; // the one under the pointer
    this.ghost = document.createElementNS(SVG, "path"); // the cabinets that are cut away
    this.ghost.setAttribute("class", "ghost");
    this.svg.append(this.ghost);
  }
  // The 3D view is about to be built anew.
  clear() {
    for (const m of this.list) m.el.remove();
    this.list = [];
    this.hover(null);
  }
  // kind: "pick" or "clash" (css/app.css)
  add(kind, group) { this.list.push(this._make(kind, group)); }
  hover(group, name = "") {
    if ((this.over?.group || null) === (group || null)) return;
    this.over?.el.remove();
    this.over = null;
    this.tag.hidden = true;
    if (!group || this.list.some((m) => m.kind === "pick" && m.group === group)) return;
    this.over = this._make("hover", group);
    if (!name) return;
    this.tag.textContent = name;
    this.tag.hidden = false;
  }
  _make(kind, group) {
    const el = document.createElementNS(SVG, "g");
    el.setAttribute("class", kind);
    el.innerHTML = `<path class="under"/><path class="line"/>`;
    this.svg.append(el);
    return { kind, group, el, d: "" };
  }

  // Where they are as `camera` sees them now, in a picture of w by h pixels. `top`: the first line that is not under a bar.
  // `cut`: the cabinets that are cut away; `beams`: the beams that hang where no ceiling is drawn.
  draw(camera, w, h, top = 0, cut = [], beams = []) {
    if (!this.list.length && !this.over && !cut.length && !beams.length && !this.ghosts) return;
    const see = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (cut.length || beams.length || this.ghosts) {
      const d = [...rows(cut), ...beams.map(beamBox)].map((b) => frame(b, see, w, h)).join("");
      if (d !== this.ghosts) this.ghost.setAttribute("d", (this.ghosts = d));
    }
    for (const m of this.over ? [...this.list, this.over] : this.list) {
      const pts = m.group.visible || cut.includes(m.group) ? outline(m.group, camera, see, w, h, !m.group.visible) : []; // one that is cut away: around the place where it stands
      const d = pts.length > 2 ? `M${pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}Z` : "";
      if (d !== m.d) { m.d = d; for (const p of m.el.children) p.setAttribute("d", d); }
      if (m !== this.over || this.tag.hidden) continue;
      const high = Math.min(...pts.map((p) => p[1])), ends = pts.filter((p) => p[1] < high + 24), x = ends.reduce((a, p) => a + p[0], 0) / (ends.length || 1);
      this.tag.style.transform = d ? `translate(${Math.round(x)}px, ${Math.round(Math.max(top + 34, high - 8))}px) translate(-50%, -100%)` : "translate(-999px, 0)";
    }
  }
}

// The line around a cabinet: around its front if the camera looks at that (of a corner unit, at both sides of it), else, or
// with `all`, around all of it.
function outline(group, camera, see, w, h, all = false) {
  group.updateWorldMatrix(true, false);
  const { lo, hi, line } = shape(group), at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld), eye = camera.position;
  const on = (v) => { const p = new THREE.Vector4(v.x, v.y, v.z, 1).applyMatrix4(see); return p; };
  const flat = (list) => list.map((p) => [(p.x / p.w + 1) / 2 * w, (1 - p.y / p.w) / 2 * h]);
  if (line && !all) {
    const mid = at((line[0][0] + line.at(-1)[0]) / 2, (lo.y + hi.y) / 2, (line[0][1] + line.at(-1)[1]) / 2);
    const to = camera.isOrthographicCamera ? new THREE.Vector3(0, 0, 1).transformDirection(camera.matrixWorld) : eye.clone().sub(mid).normalize();
    const out = [[0, 0, 1], ...(line.length > 2 ? [[Math.sign(line[2][0] - line[1][0]), 0, 0]] : [])].map((n) => new THREE.Vector3(...n).transformDirection(group.matrixWorld)); // the ways its front looks
    if (to.y < 0.86 && out.every((n) => to.dot(n) > 0.05)) return flat(cut([...line.map(([x, z]) => at(x, lo.y, z)), ...line.slice().reverse().map(([x, z]) => at(x, hi.y, z))].map(on)));
  }
  let feet = [[lo.x, lo.z], [hi.x, lo.z], [hi.x, hi.z], [lo.x, hi.z]]; // on the floor, all the way round
  if (line?.length > 2) { // a corner unit leaves one corner of its square free
    const [a, b, c] = line, off = (p, i) => Math.abs(p[i] - b[i]), free = [off(a, 0) > off(c, 0) ? a[0] : c[0], off(a, 1) > off(c, 1) ? a[1] : c[1]];
    const from = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    feet = feet.flatMap((p, i) => (from(p, free) < 3 ? [a, c].sort((q, r) => from(q, feet[(i + 3) % 4]) - from(r, feet[(i + 3) % 4])) : [p]));
  }
  const low = feet.map(([x, z]) => on(at(x, lo.y, z))), top = feet.map(([x, z]) => on(at(x, hi.y, z))), pts = [...low, ...top].filter((p) => p.w > NEAR);
  for (const [a, b] of feet.flatMap((_, i) => { const j = (i + 1) % feet.length; return [[low[i], low[j]], [top[i], top[j]], [low[i], top[i]]]; })) if (a.w > NEAR !== b.w > NEAR) pts.push(a.clone().lerp(b, (NEAR - a.w) / (b.w - a.w)));
  return hull(flat(pts));
}
// Where cabinets stand in the room, [x0, z0, x1, z1, top]: those side by side on a wall as one box.
function rows(groups) {
  const out = [], same = (a, b) => Math.abs(a - b) < 3; // a door stands out a little further than a shelf
  for (const g of groups) {
    g.updateWorldMatrix(true, false);
    const { lo, hi } = shape(g), a = lo.clone().applyMatrix4(g.matrixWorld), b = hi.clone().applyMatrix4(g.matrixWorld);
    const n = [Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), hi.y];
    const to = out.find((o) => same(o[4], n[4]) && ((same(o[1], n[1]) && same(o[3], n[3]) && n[0] < o[2] + 1 && n[2] > o[0] - 1) || (same(o[0], n[0]) && same(o[2], n[2]) && n[1] < o[3] + 1 && n[3] > o[1] - 1)));
    if (to) for (const k of [0, 1, 2, 3, 4]) to[k] = Math[k < 2 ? "min" : "max"](to[k], n[k]); else out.push(n);
  }
  return out;
}
const beamBox = (m) => { const p = m.position, { width, height, depth } = m.geometry.parameters; return [p.x - width / 2, p.z - depth / 2, p.x + width / 2, p.z + depth / 2, p.y + height / 2, p.y - height / 2]; };
// The upright edges and the top of such a box, as lines. One that hangs (from `y0` up) has its underside drawn as well.
function frame([x0, z0, x1, z1, y, y0 = null], see, w, h) {
  const at = (x, y, z) => new THREE.Vector4(x, y, z, 1).applyMatrix4(see), feet = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  const top = feet.map(([x, z]) => at(x, y, z)), low = feet.map(([x, z]) => at(x, y0 ?? 5.4, z));
  if ([...top, ...low].some((p) => p.w < NEAR)) return "";
  const s = (p) => `${((p.x / p.w + 1) / 2 * w).toFixed(1)} ${((1 - p.y / p.w) / 2 * h).toFixed(1)}`;
  return `M${top.map(s).join("L")}Z${low.map((p, i) => `M${s(p)}L${s(top[i])}`).join("")}${y0 == null ? "" : `M${low.map(s).join("L")}Z`}`;
}
// The box a cabinet fills, and the line of its front on the floor, in the cabinet's own directions.
function shape(group) {
  const u = group.userData;
  if (u.shape) return u.shape;
  const box = new THREE.Box3(), part = new THREE.Box3(), m = new THREE.Matrix4(), back = new THREE.Matrix4();
  group.updateMatrixWorld(true);
  back.copy(group.matrixWorld).invert();
  group.traverse((o) => { if (o.isMesh && !o.userData.mark && !o.userData.proxy) { o.geometry.computeBoundingBox(); box.union(part.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(back, o.matrixWorld))); } });
  return (u.shape = { lo: box.min, hi: box.max, line: u.front || null });
}
// A shape less what is behind the camera.
function cut(pts) {
  const out = [];
  pts.forEach((b, i) => {
    const a = pts.at(i - 1), ina = a.w > NEAR, inb = b.w > NEAR;
    if (ina !== inb) out.push(a.clone().lerp(b, (NEAR - a.w) / (b.w - a.w)));
    if (inb) out.push(b);
  });
  return out;
}
export function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return [];
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (list) => {
    const s = [];
    for (const q of list) { while (s.length > 1 && turn(s.at(-2), s.at(-1), q) <= 0) s.pop(); s.push(q); }
    s.pop();
    return s;
  };
  return [...half(p), ...half(p.slice().reverse())];
}
