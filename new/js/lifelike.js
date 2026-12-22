// Runs the lifelike picture (real.js) for the 3D view (scene.js): hands it each new closet, slices away the
// walls that are in the way, moves cabinets to their new places and swings the doors, lets the light build
// up over a few pictures and, once nothing moves, sharpens the picture and then rests. All sizes are inches.
import * as THREE from "three";
import { Real, UNITS } from "./real.js";
import { CURB, facing, handOver, roomWalls } from "./model.js";
import { activeWalls, cornerOn, isCustom } from "./design.js";

const FULL = 1e4, rad = (deg) => (deg * Math.PI) / 180;
const EXPOSURE = 1.2;
const DRAWN = 0.8; // seconds from the drawing to the picture
const LIFT = 4; // how far off the floor a cabinet hangs while it is dragged
const CALM = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false }; // the tests run without a window
// the short way round from one direction to another
const turn = (a, b) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; };

// No graphics card at work (a remote desktop, a browser that was told not to use it): the processor draws every point.
function drawnByProcessor(gl) {
  let name = String(gl.getParameter(gl.RENDERER));
  if (/^webkit/i.test(name)) { const e = gl.getExtension("WEBGL_debug_renderer_info"); name = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ""; }
  return /swiftshader|llvmpipe|software|basic render/i.test(name);
}

export class Lifelike {
  // `of`: another one, whose wood and shapes this one shares. It draws a picture on the side (scene.js, cabinetPicture).
  constructor(view, { fine = 2, things = null, of = null } = {}) {
    this.view = view;
    const weak = !of && drawnByProcessor(view.renderer.getContext());
    this.fine = weak ? 1 : fine;
    this.part = weak ? 0.5 : 1;  // of the picture's points each way, while something moves: see _pace
    this.late = 0;
    this.things = things;
    this.walls = new Map();   // how high each wall stands now, by wall
    this.cabinets = [];       // { uid, code, wall, home, at, cut, full, door, unit, o }: see _match
    this.count = 0;
    this.last = 0;
    this.bright = 1;
    this.woods = new Map();
    this.front = !!of;
    if (of) { this.picture = of.picture; return this._begin(); }
    this.picture = new THREE.DataTexture(new Uint8Array([178, 167, 151, 255]), 1, 1); // Slab Oak's own color until its photo is in
    this.picture.colorSpace = THREE.SRGBColorSpace; this.picture.needsUpdate = true;
    new THREE.TextureLoader().load(new URL("../img/3d/slab-oak.jpg", import.meta.url).href, (t) => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; // mirrored, so no seam shows where the photo starts again
      this.picture = t; this.dirty = true;
      if (this.real) this.real.u.wood.value = t; // no light engine on this device: the plain picture is used
    });
    this._begin();
    // The browser may drop the graphics card's memory and bring it back: everything is then drawn anew.
    view.renderer.domElement.addEventListener("webglcontextrestored", () => { view.aside = null; this._begin(); if (this.was) this.take(...this.was); });
  }
  dispose() { this.real.dispose(); }
  _begin() {
    this.real = new Real(this.view.renderer, { fine: this.fine });
    this.real.u.wood.value = this.picture;
    this.pen ||= 0; this.sign = ""; this.drawn = null; this.dirty = true; this.rounds = this.fine > 1 ? 2 : 1;
  }

  // What the light and the shapes depend on.
  signOf(design, doorsOpen = false, inside = false) {
    return JSON.stringify([design.type, design.cab, design.walls, design.corners, design.room, design.crown, design.wallT, design.ceiling, design.slope, design.openings, design.obstacles, design.shape, design.island, design.finish, !!doorsOpen, !!inside, this.front]);
  }
  // The 3D view has just been rebuilt for `design`. `still`: for a picture, so nothing moves to its place.
  take(design, { doorsOpen = false, still = false, sketch = false } = {}) {
    const v = this.view, inside = v.look;
    this.was = [design, { doorsOpen, still: true, sketch }];
    const list = v.root.children.filter((o) => o.isGroup && o.userData.pick);
    const calm = still || CALM.matches || !this.cabinets.length || this.stillNext;
    this.stillNext = still;
    this._match(list, calm);
    // the light and the shapes are only worked out again for what they depend on: not for a click that picks a cabinet
    const sign = this.signOf(design, doorsOpen, inside);
    this.doors = doorsOpen ? 1 : 0;
    this.pen = sketch ? 1 : 0;
    if (sign === this.sign) { this.fresh = true; for (const c of this.cabinets) c.unit = this.units.get(c.uid) ?? c.unit; } else {
      this.sign = sign; this.dirty = true;
      this.house = handOver(this.real, v, design, { inside, things: this.things });
      this.units = this.house.units;
      if (this.front) this._fromFront();
      const lit = this.real.lit.image.data;
      for (const c of this.cabinets) { c.unit = this.units.get(c.uid); lit[(UNITS + c.unit) * 4 + 2] = this.doors; } // lit for the doors as they will stand
      this.real._start();
    }
    const first = !still && this.hold != null ? [this.hold, this.real.ink] : null; // a closet that is just being shown (unveil) goes on with that
    if (calm) this._stand(Infinity); else this._stand(0);
    if (first) [this.hold, this.real.ink] = first;
  }

  // A closet that is seen for the first time is a pen drawing for a moment, then it turns into the real thing.
  unveil() {
    if (CALM.matches || this.pen || this.part < 1) return;
    this.real.ink = 1; this.hold = 0.4; this.dirty = true;
  }

  // A cabinet on its own, looked at straight from the front: the light comes from over your shoulder, so that it reaches in.
  _fromFront() {
    const L = this.real.recipe, a = rad(14), e = rad(24);
    L.sunWay = [-Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)];
    L.sky = L.sky.map((v) => v * 1.3); L.sun = [0.86, 0.855, 0.84]; L.fill = [0.06, 0.058, 0.055];
  }

  // Which cabinet is which after a change, so that each one keeps its light and its grain and glides to its new
  // place. A cabinet being dragged says who it is; the others are found by what they are and where they stood.
  _match(list, calm) {
    const old = this.cabinets.slice(), now = [];
    const place = (o) => o.userData.home || { x: o.position.x, z: o.position.z, r: o.rotation.y };
    const claim = (o, c) => { old.splice(old.indexOf(c), 1); now.push(Object.assign(c, { o, code: o.userData.code, home: place(o), id: o.userData.id || null, spot: o.userData.spot })); };
    const left = [];
    for (const o of list) { // by name, while something is dragged
      const id = o.userData.id, c = id && old.find((k) => (k.id || k.spot) === id);
      if (c) claim(o, c); else left.push(o);
    }
    const pairs = [];
    for (const o of left) for (const c of old) if (c.code === o.userData.code) { const p = place(o); pairs.push([Math.hypot(p.x - c.home.x, p.z - c.home.z) + Math.abs(turn(p.r, c.home.r)) * 40, o, c]); }
    pairs.sort((a, b) => a[0] - b[0]);
    const done = new Set();
    for (const [, o, c] of pairs) if (!done.has(o) && old.includes(c)) { done.add(o); claim(o, c); }
    const there = (o, c) => { // the same box in the same place
      const p = place(o), a = o.userData.base, b = c.o.userData.base;
      return !!a && !!b && a.every((n, i) => Math.abs(n - b[i]) < 0.01) && Math.hypot(p.x - c.home.x, p.z - c.home.z) < 0.1 && Math.abs(turn(p.r, c.home.r)) < 0.01;
    };
    for (const o of left) if (!done.has(o)) { // one that was changed inside, where it stands, stays standing
      const c = old.find((k) => there(o, k));
      if (c) { done.add(o); claim(o, c); }
    }
    for (const o of left) if (!done.has(o)) { // a new one is built up from the floor
      const p = place(o);
      now.push({ uid: `c${this.count++}`, code: o.userData.code, wall: o.userData.pick.wall, o, home: p, id: o.userData.id || null, spot: o.userData.spot, at: { ...p, y: 0 }, cut: calm ? FULL : 0, full: calm ? 1 : 0, door: this.doors || 0, unit: 0 });
    }
    for (const c of now) { c.wall = c.o.userData.pick.wall; c.o.userData.uid = c.uid; c.float = null; }
    this.cabinets = now;
  }
  // The cabinets being dragged hang at these places: [{ x, z, r }], in the order the 3D view numbered them.
  float(places) {
    for (const c of this.cabinets) { const i = c.o.userData.float; c.float = i == null ? null : places?.[i] || null; }
    if (places || this.held) this.dirty = true;
    this.held = !!places;
  }

  // Move every wall, cabinet and door on toward where it should be. dt: seconds since the last picture.
  _stand(dt) {
    const v = this.view, R = this.real, h = this.house;
    if (!h) return false;
    if (CALM.matches) dt = Infinity;
    const seen = new Map(); // walls the 3D view leaves out from here
    for (const o of v.cutters) if (o.userData.side) seen.set(o.userData.side, (seen.get(o.userData.side) ?? true) && o.visible);
    const low = v.look || !v.flatView ? CURB : 0, tall = h.ceil + 8, now = R.now.image.data, sunny = R.sunny.image.data, lit = R.lit.image.data;
    let moved = false;
    const go = (s, k, want, speed, near) => { // one number on its way
      if (s[k] === want) return;
      const gap = want - s[k];
      s[k] = dt === Infinity || Math.abs(gap) < near ? want : s[k] + gap * (1 - Math.exp(-Math.max(0, dt) * speed));
      moved = true;
    };
    const put = (unit, row0, row1, sun) => {
      const a = unit * 4, b = (UNITS + unit) * 4;
      for (let i = 0; i < 4; i++) if (now[a + i] !== row0[i] || now[b + i] !== row1[i]) { now[a + i] = row0[i]; now[b + i] = row1[i]; R.now.needsUpdate = true; moved = true; }
      const s1 = [lit[b], sun ?? 1, row1[2], lit[b + 3]]; // the sun sees doors and cabinets where they are, walls as the light does
      for (let i = 0; i < 4; i++) if (sunny[a + i] !== row0[i] || sunny[b + i] !== s1[i]) { sunny[a + i] = row0[i]; sunny[b + i] = s1[i]; R.sunny.needsUpdate = true; R.sunOld = true; }
    };
    const none = [0, 0, 0, 0], uncut = (c) => (c >= tall - 0.2 ? FULL : c);
    for (const [k, w] of Object.entries(h.walls)) {
      const away = seen.get(k) === false || (k === "front" && !h.inside && (v.flatView || v.camera.position.z > h.D + 1)), want = away ? low : w.high || h.inside ? tall : CURB;
      if (!this.walls.has(k)) this.walls.set(k, { cut: want });
      const s = this.walls.get(k);
      go(s, "cut", want, 9, 0.15);
      w.cut = s.cut;
      put(w.unit, none, [1, 1, 0, uncut(s.cut)]);
    }
    for (const d of h.doors) { const c = h.walls[d.wall].cut; put(d.unit, none, [c > tall - 0.2 ? 1 : 0, 1, 0, FULL]); }
    for (const c of this.cabinets) {
      const to = c.float ? { ...c.float, y: LIFT } : { ...c.home, y: 0 }, quick = c.float ? 28 : 13, want = c.o.visible ? tall : low;
      if (c.cut > tall) c.cut = tall;
      go(c, "cut", want, want > c.cut ? 8 : 10, 0.4);
      go(c, "full", want === tall && c.cut > tall * 0.86 ? 1 : 0, want === tall ? 6 : 30, 0.03);
      go(c, "door", this.doors, 7, 0.002);
      const a = c.at; a.r = to.r - turn(a.r, to.r); // the short way round
      go(a, "r", to.r, quick, 0.002); go(a, "x", to.x, quick, 0.03); go(a, "z", to.z, quick, 0.03); go(a, "y", to.y, quick, 0.03);
      // from where its boards were laid to where it is now: turned about the room's corner, then moved
      const r = a.r - c.home.r, cs = Math.cos(r), sn = Math.sin(r), x = c.home.x * cs + c.home.z * sn, z = c.home.z * cs - c.home.x * sn, off = Math.abs(r) > 1e-4 || a.y > 0 || Math.hypot(a.x - c.home.x, a.z - c.home.z) > 1e-3;
      put(c.unit, off ? [a.x - x, a.y, a.z - z, r] : none, [c.cut > 0.01 ? 1 : 0, c.full, c.door, uncut(c.cut)], c.full);
      // the parts that are clicked go along
      c.o.position.set(a.x, a.y, a.z); c.o.rotation.y = a.r;
    }
    this._gaps(tall);
    // a side wall turns away from the light: there the picture is taken a little brighter, as a photographer would
    go(this, "bright", v.flatView && !v.look && v.viewName !== "front" ? 1.32 : 1, 7, 0.01);
    R.u.exposure.value = EXPOSURE * this.bright * h.gain;
    // Sketch: the drawing turns into the real thing from the floor up, and back
    R.high = h.ceil;
    if (R.ink !== this.pen) {
      if (dt !== Infinity && this.hold > 0) this.hold -= dt;
      else R.ink = dt === Infinity ? this.pen : this.pen ? Math.min(1, R.ink + dt / DRAWN) : Math.max(0, R.ink - dt / DRAWN);
      moved = true;
      if (R.ink === this.pen) {
        this.hold = null;
        R._drop("tintRt");
        if (!this.pen) { R._drop("seenRt"); R._drop("seen4Rt"); }
      }
    }
    return moved;
  }

  // Where cabinets are cut away for the eye: a box for each wall's row of them.
  _gaps(tall) {
    const U = this.real.u, rows = new Map();
    for (const c of this.cabinets) {
      const b = c.o.userData.base;
      if (!b || c.cut >= tall - 0.2) continue;
      const cs = Math.cos(c.home.r), sn = Math.sin(c.home.r), row = rows.get(c.wall) || { x0: 1e4, z0: 1e4, x1: -1e4, z1: -1e4, open: 0 };
      for (const x of [b[0], b[2]]) for (const z of [b[1], b[3]]) {
        const X = c.home.x + x * cs + z * sn, Z = c.home.z + z * cs - x * sn;
        Object.assign(row, { x0: Math.min(row.x0, X), z0: Math.min(row.z0, Z), x1: Math.max(row.x1, X), z1: Math.max(row.z1, Z), open: Math.max(row.open, 1 - c.cut / tall) });
      }
      rows.set(c.wall, row);
    }
    let n = 0;
    for (const r of rows.values()) if (n < 8) { U.gaps.value[n].set(r.x0 - 0.7, r.z0 - 0.7, r.x1 + 0.7, r.z1 + 0.7); U.gapOf.value[n++].set(tall, 0.62 * r.open); }
    U.gapCount.value = n;
  }

  // A device that can't keep up while something moves is given rougher pictures until it can.
  _pace(gap) {
    this.late = gap > 45 ? this.late + 1 : Math.max(0, this.late - 2);
    if (this.late > 5 && this.part > 0.36) { this.part *= 0.7; this.late = 0; }
  }

  // One picture for the screen. Returns true if something was drawn.
  frame(camera, overlay) {
    const v = this.view, R = this.real, t = performance.now(), gap = t - this.last, dt = Math.min(0.05, gap / 1000);
    this.last = t;
    if (!this.house) return false;
    let moved = this._stand(dt);
    if (this.busy) this._pace(gap);
    this.busy = false;
    if (!R.done) { // as much light as this device can add without stumbling
      if (gap > 26 && this.rounds > 1) this.rounds--; else if (gap < 18 && this.rounds < (R.fine > 1 ? 4 : 2)) this.rounds++;
      if (R.work(this.rounds)) moved = true;
    }
    const e = [...camera.matrixWorldInverse.elements, ...camera.projectionMatrix.elements], c = v.renderer.domElement, size = `${c.width}x${c.height}`;
    if (!this.drawn || size !== this.size || e.some((n, i) => n !== this.drawn[i])) { moved = true; this.drawn = e; this.size = size; }
    // only something drawn over the picture has changed (sizes, a measurement): the finished picture stays
    if (this.fresh && !moved && !this.dirty && R.still >= 8) { this.fresh = false; R.present(); overlay(); return true; }
    if (moved || this.dirty || this.fresh) {
      this.dirty = this.fresh = false; R.still = 0; this.rested = 0;
      if (this.part < 1) R.rough(camera, c.width, c.height, this.part); else R.draw(camera);
      overlay(); this.busy = R.done;
      return true;
    }
    if (++this.rested < 6 || this.held) return false; // a moment's pause before the finer picture; none while a cabinet is dragged
    if (this.part < 1 && this.rested === 6) { R.draw(camera); overlay(); return true; }
    if (this.part < 0.6) return false; // too slow to add up many of them
    if (R.refine(camera, c.width, c.height)) { if (R.still >= 8) { R.present(); overlay(); } return true; }
    return false;
  }

  // A picture to keep: all the light, smooth edges.
  shoot(camera, w, h, most = 12) {
    const R = this.real;
    this._stand(Infinity); this.stillNext = true; // what comes back on the screen afterwards is there at once
    while (R.work(6));
    R.still = 0;
    while (R.refine(camera, w, h, most));
    R.present();
    this.dirty = true;
  }

  // The opening view: over the shoulder of the light, high enough to see in.
  static overview(design, aspect, fill = 0.92) {
    const f = facing(design), p = rad(f.pitch), r = rad(f.turn);
    return Lifelike.fit(design, new THREE.Vector3(Math.sin(r) * Math.cos(p), Math.sin(p), Math.cos(r) * Math.cos(p)), f.fov, aspect, fill);
  }
  // Where the camera stands to have the whole room just fill `fill` of the picture, seen from direction `dir`
  // (a wall it would look through is cut low, and so is one without cabinets). Returns { pos, target, fov }.
  static fit(design, dir, fov, aspect, fill) {
    const t = design.wallT || 4.5, ceil = design.ceiling || 96, bare = !activeWalls(design).some((k) => design.walls[k]?.modules.length), pts = [];
    for (const w of roomWalls(design)) {
      const away = dir.x * w.n[0] + dir.z * w.n[1] < -0.05, used = w.k === "back" || (activeWalls(design).includes(w.k) && design.walls[w.k]?.modules.length) || (w.k !== "front" && !isCustom(design) && cornerOn(design, w.k));
      for (const u of [w.a, w.b]) for (const v of [0, -t]) for (const y of [0, !away && (bare || used) ? ceil : CURB]) pts.push(new THREE.Vector3(w.A[0] + w.u[0] * u + w.n[0] * v, y, w.A[1] + w.u[1] * u + w.n[1] * v));
    }
    const right = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), up = new THREE.Vector3().crossVectors(dir, right).normalize(), tall = Math.tan(rad(fov) / 2) * fill, wide = tall * aspect;
    const target = pts.reduce((s, q) => s.add(q), new THREE.Vector3()).divideScalar(pts.length), d = new THREE.Vector3();
    let far = 400;
    for (let i = 0; i < 12; i++) {
      let l = 9, h = -9, b = 9, c = -9;
      for (const q of pts) { d.copy(q).sub(target); const z = far - d.dot(dir), x = d.dot(right) / z / wide, y = d.dot(up) / z / tall; l = Math.min(l, x); h = Math.max(h, x); b = Math.min(b, y); c = Math.max(c, y); }
      target.addScaledVector(right, ((l + h) / 2) * wide * far).addScaledVector(up, ((b + c) / 2) * tall * far);
      far *= Math.max((h - l) / 2, (c - b) / 2);
    }
    return { pos: target.clone().addScaledVector(dir, far), target, fov };
  }
}
