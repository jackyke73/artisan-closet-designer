// The top of the Slab Oak page: two boards of the material, live in 3D. They lie as in Artisan's picture of them, and the
// wood is made from that picture (tools/oak.py). Scrolling comes down to the cut edge, goes over the face until its grain
// fills the screen, and there it has become a pair of closet doors, which open on the room under them.
// Every picture is added up from several, each with the light and the eye moved a little: that is what makes the shadows
// and the edges soft. While something moves a few are enough; at rest it goes on adding until it looks like a photograph.
// All sizes are inches. The top of the upper board is y = 0, its front edge faces +z, and its grain runs front to back.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const W = 7.6, D = 7.25, T = 0.75;           // the boards, as in the picture
const LEAF = 30, TALL = 66, GAP = 0.1;       // the doors: wider and taller than the screen shows
const MOST = 72;                             // pictures added up at rest
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), rad = (deg) => (deg * Math.PI) / 180;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * (3 - 2 * t);
const part = (t, a, b) => clamp((t - a) / (b - a));
const mix = (a, b, t) => a + (b - a) * t;

// Where the scroll has come to when each part begins and ends (0 to 1 of the section). The captions in slab-oak.html
// (data-sc-cue) and the page's own switches follow these.
export const TIMES = { off: 0.05, edge: 0.27, edgeEnd: 0.4, face: 0.57, faceEnd: 0.7, doors: 0.8, open: 0.83, end: 1 };

// The boards in the opening picture: how much of the screen's width they take, and how far their middle is below and to
// the right of the screen's. css/slab-oak.css puts the still picture of them (.slab-still) in the same place.
// (On the page the place of the picture that stands in for them counts: `rest`, set by slab-oak.js.)
export const atRest = (w, h) => (w / h < 0.85 ? { wide: 0.96, low: 0.02, right: 0 } : { wide: Math.min(0.57, (0.92 * h) / w), low: 0.15, right: 0.1 });

// Places for the light and the eye: a spiral that fills a disc evenly, taken in an order in which any few are spread out.
const spot = (i) => { const r = Math.sqrt((i + 0.5) / MOST), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a)]; };
const ORDER = Array.from({ length: MOST }, (_, i) => (i * 29) % MOST);

export class Slab {
  // `stage`: the box it fills. `dir`: where its pictures of wood are.
  constructor(stage, { dir = "img/slab/" } = {}) {
    this.stage = stage;
    const r = (this.r = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "high-performance" }));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.setClearColor(0, 0); r.autoClear = false;
    this.canvas = r.domElement;
    this.canvas.className = "slab-3d"; this.canvas.setAttribute("aria-hidden", "true");
    this.sway = [0, 0];   // where the pointer is, -1 to 1: the eye follows it a little
    this.size = [0, 0]; this.ratio = 0;
    this.few = 4;         // pictures added at a time
    this.late = 0; this.sum = 0; this.key = "";

    const s = (this.scene = new THREE.Scene());
    this.eye = new THREE.PerspectiveCamera(30, 1, 0.3, 400);
    s.add(new THREE.HemisphereLight("#ffffff", "#efe6da", 1.62));
    this.sun = new THREE.DirectionalLight("#fffaf2", 1.55);
    this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow, { bias: -0.0006, normalBias: 0.014, radius: 3 });
    this.fill = new THREE.DirectionalLight("#fffdf8", 1.05);
    s.add(this.sun, this.sun.target, this.fill, this.fill.target);
    this.ground = shade(0.36); this.ground.rotation.x = -Math.PI / 2;
    this.back = shade(0.2); this.back.position.z = -8; // behind the doors: the page itself, with their shadow on it
    this.dark = new THREE.Mesh(new THREE.PlaneGeometry(0.5, TALL), new THREE.MeshBasicMaterial({ color: "#1d150d" })); this.dark.position.z = -T; // the gap between shut doors is dark
    this.boards = []; this.leaves = null;
    s.add(this.ground, this.back, this.dark);
    this.ready = this._boards(dir).then(() => { this._doors(dir); }); // (the doors have time to arrive while the boards are looked at)

    const target = (more) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...more });
    this.one = target({ depthBuffer: true }); this.all = target();
    this.flat = new THREE.OrthographicCamera();
    this.add = screen("gl_FragColor = texture2D(t, v) * k;", { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
    // the sum as a picture: light becomes the screen's colors, with a soft end to what is very bright
    this.show = screen(`vec4 c = texture2D(t, v) * k; float a = clamp(c.a, 0.0, 1.0); vec3 l = a > 0.0 ? c.rgb / a : vec3(0.0);
      l = mix(l, 1.0 - 0.3 * exp((0.7 - l) / 0.3), step(0.7, l));
      vec3 s = mix(l * 12.92, 1.055 * pow(max(l, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l));
      s += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
      gl_FragColor = vec4(clamp(s, 0.0, 1.0) * a, a);`, { blending: THREE.NoBlending });
  }

  _load(url) {
    return new Promise((ok, no) => new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(16, this.r.capabilities.getMaxAnisotropy()); ok(t); }, undefined, no));
  }
  async _boards(dir) {
    const [face, a, b] = await Promise.all(["face", "edge-a", "edge-b"].map((n) => this._load(`${dir}${n}.webp`)));
    const wood = (map, more) => new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.5, roughness: 0.6, ...more });
    const top = wood(face), cut = wood(a, { roughness: 0.85 }), side = wood(b, { roughness: 0.85 }), shape = new RoundedBoxGeometry(W, T, D, 2, 0.014);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(shape, [side, side, top, top, cut, cut]); // right, left, top, under, front, back
      m.castShadow = m.receiveShadow = true;
      this.boards.push(m); this.scene.add(m);
    }
  }
  async _doors(dir) {
    const map = await this._load(`${dir}door.webp`), edge = new THREE.MeshStandardMaterial({ color: "#d3b99a", roughness: 0.75 }), steel = new THREE.MeshStandardMaterial({ color: "#171513", roughness: 0.4, metalness: 0.35 });
    this.leaves = [-1, 1].map((side) => {
      const own = map.clone(); // each leaf its own piece of the wood
      own.wrapS = own.wrapT = THREE.MirroredRepeatWrapping; own.repeat.set(1, TALL / LEAF); own.offset.set(side < 0 ? 0.04 : 0.36, side < 0 ? 0.1 : 0.45); own.needsUpdate = true;
      const front = new THREE.MeshStandardMaterial({ map: own, bumpMap: own, bumpScale: 1, roughness: 0.6 });
      const g = new THREE.Group(), w = LEAF - GAP / 2, leaf = new THREE.Mesh(new RoundedBoxGeometry(w, TALL, T, 2, 0.05), [edge, edge, edge, edge, front, front]);
      leaf.position.set((-side * w) / 2, 0, -T / 2); g.add(leaf); // it hangs by its outer edge
      for (const [y, z, h, d] of [[0, 1.25, 11, 0.4], [4.6, 0.55, 0.4, 1.1], [-4.6, 0.55, 0.4, 1.1]]) { const m = new THREE.Mesh(new RoundedBoxGeometry(0.44, h, d, 1, 0.05), steel); m.position.set(-side * (w - 1.9), y, z); g.add(m); } // a black bar on two feet
      g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      g.position.x = side * LEAF; g.visible = false;
      this.scene.add(g);
      return g;
    });
    this.key = ""; // what is on the screen may need them
  }

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight, ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.4e6 / (w * h)), this.late > 40 ? 1 : 2); // no more points than a graphics card can add up in time
    if (!w || !h || (w === this.size[0] && h === this.size[1] && ratio === this.ratio)) return;
    this.size = [w, h]; this.ratio = ratio; this.key = "";
    this.r.setPixelRatio(ratio); this.r.setSize(w, h, false);
    for (const t of [this.one, this.all]) t.setSize(this.canvas.width, this.canvas.height);
  }

  // ---- where everything is at `t`, 0 to 1 -------------------------------------------------------------
  _still(t) {
    const [A, B] = this.boards, away = ease(part(t, TIMES.off, TIMES.edge)), over = ease(part(t, TIMES.edgeEnd, TIMES.face));
    const lift = 0.5 * Math.sin(Math.PI * part(t, TIMES.off, TIMES.edge));
    A.position.set(0, -T / 2 + lift, 0);
    // the lower one lies across it (its grain runs along its front edge), and goes down and away
    B.position.set(-0.08 + 4.9 * away, -1.5 * T - 2.5 * away, 0.77 - 3.4 * away); B.rotation.y = 0.564 - Math.PI / 2 + 0.6 * away;
    this.ground.position.y = -2 * T - 0.02 - 2.4 * away; this.ground.material.opacity = 0.36 * (1 - 0.7 * away);
    this.how = { away, over, doors: part(t, TIMES.faceEnd, TIMES.doors), open: part(t, TIMES.open, TIMES.end), first: part(t, TIMES.edge, TIMES.edgeEnd), second: part(t, TIMES.face, TIMES.doors) };
  }
  // What the eye sees of the boards: from the corner and above, as in the picture; then low before the cut edge; then
  // straight over the face. `see`: how many inches fit into the screen's height at what is looked at.
  _overBoards() {
    const { away, over, doors, first, second } = this.how, [w, h] = this.size, a = w / h, tall = a < 0.85, [mx, my] = this.sway, c = this.eye;
    const { wide, low, right } = this.rest || atRest(w, h);
    const way = V(6.68, 6.25, 8.74).applyAxisAngle(UP, 0.07 * mx); way.y += 0.6 * my;
    const one = { aim: V(0.05, -0.8, 0.4), way, see: 9.7 / wide / a, up: -low, side: right };
    const two = { aim: V((tall ? 1.4 : 0.7) + mix(-0.4, 0.4, first), tall ? -0.45 : -0.55, D / 2), way: V(0.9 + 0.12 * mx, 0.9 + 0.1 * my, 5.4), see: tall ? 3.2 : 2.35, up: tall ? 0.12 : 0.075, side: 0 };
    const three = { aim: V(-0.1, 0, mix(0.5, -0.5, second)), way: V(0, 11, 0.004), see: Math.min(5.4, 6.2 / a) * mix(1, 1.14, doors), up: 0, side: 0 };
    const last = over > 0, k = last ? over : away, [p, q] = last ? [two, three] : [one, two];
    // from one place to the next it goes round what it looks at, not straight through
    const aim = p.aim.lerp(q.aim, k), r0 = p.way.length(), r1 = q.way.length(), far = r0 * (r1 / r0) ** k, see = p.see * (q.see / p.see) ** k;
    c.position.copy(aim).addScaledVector(p.way.normalize().lerp(q.way.normalize(), k).normalize(), far);
    c.up.set(0, 1 - (last ? over : 0), last ? -over : 0).normalize(); c.lookAt(aim);
    c.fov = (2 * Math.atan(see / 2 / far)) / rad(1); c.near = 0.3;
    this.focus = far; this.lens = 0.016 * far * (last ? 1 - over : away);
    this.shift = [mix(p.side, q.side, k), mix(p.up, q.up, k)]; // how far it stands to the right of the middle of the screen and above it: the words have the rest
    this.boards[0].visible = true; this.boards[1].visible = this.ground.visible = over < 0.9;
    for (const g of this.leaves || []) g.visible = false;
    this.back.visible = this.dark.visible = false;
    this._sun(-6, 12, 1.5, 4.6, 9.5, -1);
    this.fill.position.set(1, 2.5, 10);
  }
  // The doors from straight in front. The eye steps back until both are in the picture, and they open towards it.
  _overDoors() {
    const { doors, open } = this.how, [w, h] = this.size, a = w / h, c = this.eye, fov = 34, wide = Math.min(2 * LEAF - 1, 44 * a) * mix(0.5, 1, ease(doors));
    c.fov = fov; c.near = 1; c.up.set(0, 1, 0); c.position.set(0, 0, wide / a / 2 / Math.tan(rad(fov / 2))); c.lookAt(0, 0, 0);
    this.focus = c.position.z; this.lens = 0; this.shift = [0, 0];
    for (const b of this.boards) b.visible = false;
    this.ground.visible = false; this.back.visible = open > 0; this.dark.visible = open < 0.05; this.dark.scale.x = 1 - open * 20;
    this.leaves.forEach((g, i) => { g.visible = true; const o = ease(part(open, i ? 0.05 : 0, i ? 1 : 0.95)); g.rotation.y = (i ? 1 : -1) * 1.9 * o; });
    this._sun(-40, 70, 85, 26, 52, 0);
    this.fill.position.set(40, 10, 60);
  }
  // The light: a window to the upper left, `soft` across. `reach`: how much round the middle can throw a shadow.
  _sun(x, y, z, soft, reach, at) { this.light = { x, y, z, soft, at }; const s = this.sun.shadow.camera; if (s.right !== reach) { Object.assign(s, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 5 }); s.updateProjectionMatrix(); } }

  // One picture, with the light and the eye in the i-th place, added to the others with the weight `k`.
  _one(i, k) {
    const c = this.eye, [w, h] = this.size, [lx, ly] = spot(i), [ex, ey] = spot((i * 17 + 5) % MOST), jx = ((i * 0.754877) % 1) - 0.5, jy = ((i * 0.56984) % 1) - 0.5, L = this.light, r = this.r;
    c.aspect = w / h; c.setViewOffset(w, h, jx / this.ratio - this.shift[0] * w, jy / this.ratio + this.shift[1] * h, w, h);
    const home = c.position.clone();
    if (this.lens) { // the lens is as wide as this: what is nearer or further than what is looked at gets soft
      const x = ex * this.lens, y = ey * this.lens, e = c.projectionMatrix.elements;
      c.position.add(V(x, y, 0).applyQuaternion(c.quaternion)); e[8] -= (x / this.focus) * e[0]; e[9] -= (y / this.focus) * e[5];
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    }
    this.sun.position.set(L.x + L.soft * lx, L.y, L.z + L.soft * ly); this.sun.target.position.set(0, L.at, 0);
    r.setRenderTarget(this.one); r.clear(); r.render(this.scene, c);
    c.position.copy(home);
    this._pass(this.add, this.one, this.all, k);
  }
  _pass(what, from, to, k) { what.m.uniforms.t.value = from.texture; what.m.uniforms.k.value = k; this.r.setRenderTarget(to); this.r.render(what.s, this.flat); }

  // Where a place on the upper board is on the stage now, in pixels.
  spot(x, y, z) {
    const [w, h] = this.size, c = this.eye;
    this._still(this.t); this._overBoards();
    c.aspect = w / h; c.setViewOffset(w, h, -this.shift[0] * w, this.shift[1] * h, w, h); c.updateMatrixWorld();
    const p = V(x, y + this.boards[0].position.y + T / 2, z).project(c);
    return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
  }

  // Draws the picture at `t`, or makes it finer. False when there is nothing left to do.
  draw(t) {
    if (!this.boards.length || !this.size[0]) return false;
    this.t = t;
    const key = [t.toFixed(5), ...this.sway.map((v) => v.toFixed(3)), !!this.leaves].join(), moved = key !== this.key, now = performance.now();
    if (!moved && this.sum >= MOST) { this.last = 0; return false; }
    if (moved) {
      this.key = key; this.sum = 0; this.r.setRenderTarget(this.all); this.r.clear();
      // a device that can't keep up adds fewer pictures at a time, and then draws fewer points
      const gap = now - (this.last || now);
      this.late = clamp(this.late + (gap > 28 && gap < 300 ? 1 : -0.25), 0, 60);
      this.few = this.late > 14 ? 2 : 4; if (this.late > 40) this.resize();
    }
    this.last = now;
    this._still(t);
    const much = this.leaves ? ease(this.how.doors) : 0; // the doors are laid over the grain
    for (let n = 0; n < this.few && this.sum < MOST; n++, this.sum++) {
      const i = ORDER[this.sum];
      if (much < 1) { this._overBoards(); this._one(i, 1 - much); }
      if (much > 0) { this._overDoors(); this._one(i, much); }
    }
    this.r.setRenderTarget(null); this.r.clear();
    this._pass(this.show, this.all, null, 1 / this.sum);
    return true;
  }
  dispose() { this.r.dispose(); this.one.dispose(); this.all.dispose(); }
}

// Something that only shows the shadows that fall on it.
function shade(opacity) { const m = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), new THREE.ShadowMaterial({ color: "#2b1d10", opacity })); m.receiveShadow = true; return m; }
// A shader over the whole picture.
function screen(main, blend) {
  const m = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }", fragmentShader: `uniform sampler2D t; uniform float k; varying vec2 v; void main() { ${main} }`, depthTest: false, depthWrite: false, transparent: true, ...blend });
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  return { s, m };
}
