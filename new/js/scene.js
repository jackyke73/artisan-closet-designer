// 3D view. World units are inches. The room's back-left floor corner is the origin;
// +x runs along the back wall, +z comes out of the back wall toward the viewer.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CSS2DRenderer, CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { fmtIn } from "./units.js";
import { hangClothes, shelfItems, shoePair, rug as decorRug, ottoman as decorOttoman, trimShared } from "./decor.js";
import { HEIGHT as H, TOE, T, DRAWER_ZONE, DEPTHS, cornerByCode, CROWNS, doorLeaves } from "./catalog.js";
import { activeWalls, wallGeometry, moduleInfo, cornerInfo, cornerOn, cornersOn, cornersAlong, roomDepth, isWalk, ceilingAt, wallLength, ROOM_WALLS, ROOM_FLOORS, FINISHES, finishOf, clashWords, crownPlan, isCustom, shapeWalls, shapeBox, insideCornerAt, insideShape, boxInShape, wallFrame, WALL_NAMES, picked } from "./design.js";
import { obstaclePart, stackTop, islandOn, islandBox, footprints } from "./design.js";
import { insideView } from "./inside.js";
import { stackerOf, islandStyle, islandDoors, islandLength, islandDepth, ISLAND_H, ISLAND_TOP } from "./kitchen.js";
import { Lifelike } from "./lifelike.js";
import { Marks } from "./marks.js";
import { OPEN } from "./real.js";
import { Things } from "./things.js";

// Dimension marks for one wall's run: every cabinet's two ends (gaps between them show as unlabelled
// stretches), a width label over each cabinet, and the deepest cabinet.
function runMarks(mods, xs) {
  const marks = [...new Set(mods.flatMap((m, i) => [+xs[i].toFixed(2), +(xs[i] + m.w).toFixed(2)]))].sort((a, b) => a - b);
  const labels = mods.map((m, i) => [xs[i] + m.w / 2, m.says ?? fmtIn(m.w, { feet: false })]).filter(([, text]) => text);
  const deep = Math.max(0, ...mods.map((m) => DEPTHS[m.depth].inches));
  return { marks, labels, deep };
}

// What stands along wall k, for its sizes: the corner units at its ends and its cabinets, each with its width, its depth and where it starts.
// A corner unit's size is written once, over the first of its two walls.
function alongIt(design, geo, k) {
  const ends = cornersAlong(design, k);
  return [[...ends.map((u) => ({ w: u.size, depth: cornerByCode[u.code].depth, says: u.walls[0] === k ? `${u.size}" × ${u.size}"` : "" })), ...design.walls[k].modules], [...ends.map((u) => u.at), ...geo[k].xs]];
}

// A length of crown moulding: runs along +x from 0 to L, its profile stepping out along +z
// and up along +y. mA / mB cut the ends at 45°: 1 for an outside corner, 0 for a square end.
const CROWN_GEO = {};
// `ret`: which end of a piece turning back along a side meets the one in front ("a" or "b").
function crownGeo(id, L, mA, mB, ret = "") {
  const key = `${id}|${L.toFixed(2)}|${mA}|${mB}|${ret}`;
  if (CROWN_GEO[key]) return CROWN_GEO[key];
  const sh = new THREE.Shape(CROWNS[id].pts.map(([o, y]) => new THREE.Vector2(o, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false, curveSegments: 4 });
  g.rotateY(-Math.PI / 2); // shape x (out) -> +z, extrusion -> -x
  g.translate(L, 0, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    const z = p.getZ(i);
    if (x < 0.001) x = -z * mA;
    else if (x > L - 0.001) x = L + z * mB;
    p.setX(i, x);
    uv.setXY(i, x / 30, (p.getY(i) + z) / 6); // wood grain along the length
  }
  g.computeVertexNormals();
  g.userData.shared = true;
  g.userData.crown = { L, h: CROWNS[id].h, back: ret }; // for the lifelike picture (model.js)
  return (CROWN_GEO[key] = g);
}

// A drag is read on a level plane when the line of sight meets that plane at more than about 6 degrees
// (the sine of the angle); flatter than that, a pixel up or down is worth feet, so the wall's plane is used.
const GRAB_LEVEL = 0.1;

// Turn a group built along +x (out of the wall along +z) onto a wall frame, `t` along it.
function onFrame(o, f, t) {
  o.rotation.y = Math.atan2(-f.u[1], f.u[0]);
  o.position.set(f.A[0] + f.u[0] * t, 0, f.A[1] + f.u[1] * t);
}

const CALM = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
const OPEN_ANGLE = 1.75; // about 100 degrees, in the plain picture; the lifelike one: real.js, OPEN
const EYE = 63;           // standing eye height for the look-around view, inches
const ORBIT_FOV = 38, LOOK_FOV = 74;
const TURN = 0.6;         // how fast a drag turns the closet: across the whole height of the picture it goes a little over half way round
const LOWEST = Math.PI / 2 - 0.12; // the closet can't be looked at from floor height: a floor seen from its edge is only a line
const ORBIT_FAR = 900;    // how far the camera can be pulled back from the room, inches (more where the opening view needs it)
const SNAP_R = 2.5;       // measuring snaps to a corner this close, inches
const PICTURE = [1600, 1200]; // a picture to keep (the PDF), pixels
const FILL = 0.93;        // how much of the picture the closet takes up
const LOWER = 0.3;        // a picture from inside: how far it is slid down, so that the camera can be held level (_renderPose)
// Camera views. dir points from the room toward the camera; flat views start without perspective.
export const VIEWS = {
  overview: { name: "3D" },
  front: { name: "Front", dir: [0, 0, 1], flat: true, title: "Straight at the back wall" },
  top: { name: "Top", dir: [0, 1, 0.0001], flat: true, title: "From above, like the floor plan" },
  left: { name: "Left wall", dir: [1, 0, 0], flat: true, title: "Straight at the left wall" },
  right: { name: "Right wall", dir: [-1, 0, 0], flat: true, title: "Straight at the right wall" },
  cornerL: { name: "Left corner", dir: [-0.8, 0.6, 1], title: "From the front left corner" },
  cornerR: { name: "Right corner", dir: [0.8, 0.6, 1], title: "From the front right corner" },
  // for the PDF of a room of its own shape, where cabinets can also stand along its front
  backL: { name: "Back left corner", dir: [-0.8, 0.6, -1], pdf: true },
  backR: { name: "Back right corner", dir: [0.8, 0.6, -1], pdf: true },
};

function carpetTexture(base) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  const rnd = mulberry(5);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${rnd() * 0.06})` : `rgba(255,255,255,${rnd() * 0.08})`;
    g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function woodTexture(vertical, base = "#c9a273") {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  const rnd = mulberry(vertical ? 7 : 11);
  for (let i = 0; i < 260; i++) {
    const y = rnd() * 512, amp = 1 + rnd() * 5, f = 0.003 + rnd() * 0.01, ph = rnd() * 6;
    g.strokeStyle = rnd() < 0.55 ? `rgba(118,78,42,${0.04 + rnd() * 0.12})` : `rgba(240,212,170,${0.05 + rnd() * 0.12})`;
    g.lineWidth = 0.5 + rnd() * 2.2;
    g.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const yy = y + Math.sin(x * f + ph) * amp;
      x ? g.lineTo(x, yy) : g.moveTo(x, yy);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (vertical) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
  return t;
}

// Slab Oak is the photo of Artisan's swatch from the catalog (img/3d/slab-oak.jpg), grain running
// along its height. Loaded the first time a Slab Oak closet is drawn. (The Slab Oak page has it in the
// color of Artisan's picture of the boards: ClosetScene.wood.)
let slabTex = null;
function slabOak() {
  if (!slabTex) {
    slabTex = new THREE.TextureLoader().load(new URL(ClosetScene.wood, import.meta.url).href);
    slabTex.colorSpace = THREE.SRGBColorSpace;
    slabTex.wrapS = slabTex.wrapT = THREE.RepeatWrapping;
    slabTex.anisotropy = 8;
  }
  return slabTex;
}

// One repeat of the wood covers 28" across the grain and 96" along it, about a real panel, so a
// photo of grain is not squashed onto small parts or stretched over big ones.
const GRAIN_ACROSS = 28, GRAIN_ALONG = 96;

// Does a column stand where a rug of w by l would lie?
const inTheWay = (design, x, z, w, l) => (design.obstacles || []).some((b) => b.kind !== "soffit" && b.x < x + w / 2 + 2 && b.x + b.w > x - w / 2 - 2 && b.z < z + l / 2 + 2 && b.z + b.d > z - l / 2 - 2);

// false if the object or any parent is hidden (raycasting ignores visibility)
function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ClosetScene {
  static wood = "../img/3d/slab-oak.jpg";
  // `lifelike`: draw the closet with real light (lifelike.js) where the graphics card can; the plain picture
  // below stays for Sketch, and for a device that can't.
  constructor(container, { onPick, onMenu, onDrag, onDragEnd, onMeasure, onStep, canDragCorner, nameOf, lifelike = null } = {}) {
    this.onStep = onStep;
    this.nameOf = nameOf; // what the tag over a cabinet under the pointer says
    this.canDragCorner = canDragCorner;
    this.container = container;
    this.onPick = onPick;
    this.onMenu = onMenu;
    this.onDrag = onDrag;
    this.onDragEnd = onDragEnd;
    this.onMeasure = onMeasure;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#ece8e1");
    // The room light is a texture drawn once on the graphics card. If the browser drops the graphics
    // context and brings it back (three.js restores the rest), it has to be drawn again or the view stays dark.
    const light = () => { this.scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; };
    light();
    r.domElement.addEventListener("webglcontextrestored", light);
    this.scene.environmentIntensity = 0.55;

    this.persp = this.camera = new THREE.PerspectiveCamera(38, 1, 1, 3000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 8000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12; // it comes to rest within half a second
    this.controls.rotateSpeed = TURN;
    this.controls.maxPolarAngle = Math.PI / 2; // never from below the floor
    this.controls.minZoom = 0.3;
    this.controls.maxZoom = 12;
    // labels for dimensions and measurements
    const css = (this.labels = new CSS2DRenderer());
    css.domElement.className = "labels3d";
    container.appendChild(css.domElement);
    this.controls.minDistance = 30;
    this.controls.maxDistance = ORBIT_FAR;

    this.scene.add(new THREE.HemisphereLight("#fffaf2", "#b8a993", 0.55));
    const sun = (this.sun = new THREE.DirectionalLight("#fff3e0", 2.1));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    sun.shadow.radius = 4;
    this.scene.add(sun, sun.target);

    this.mat = {
      oakV: new THREE.MeshStandardMaterial({ map: woodTexture(true, "#c39a68"), roughness: 0.58 }),
      oakH: new THREE.MeshStandardMaterial({ map: woodTexture(false, "#c39a68"), roughness: 0.58 }),
      black: new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.35, metalness: 0.4 }),
      window: new THREE.MeshStandardMaterial({ color: "#dfeef5", emissive: "#cfe6f2", emissiveIntensity: 0.55, roughness: 0.1 }),
      trim: new THREE.MeshStandardMaterial({ color: "#fbfaf6", roughness: 0.6 }),
      doorLeaf: new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.55 }),
      glass: new THREE.MeshPhysicalMaterial({ color: "#cfd8d6", transparent: true, opacity: 0.22, roughness: 0.04, metalness: 0, depthWrite: false }),
      chrome: new THREE.MeshStandardMaterial({ color: "#d8d8d8", roughness: 0.22, metalness: 0.95 }),
      shoeShelf: new THREE.MeshStandardMaterial({ color: "#3b3b3d", roughness: 0.5, metalness: 0.2 }),
      counter: new THREE.MeshStandardMaterial({ color: "#efece6", roughness: 0.3 }), // the island's countertop: a plain light slab, not something Artisan's list sells
      wall: new THREE.MeshStandardMaterial({ color: "#f3efe8", roughness: 0.95 }),
      ceiling: new THREE.MeshStandardMaterial({ color: "#fbfaf7", roughness: 1 }),
      select: new THREE.LineBasicMaterial({ color: "#ee3c24" }), // Artisan orange
      dimLine: new THREE.LineBasicMaterial({ color: "#1d1d1d", depthTest: false, transparent: true, opacity: 0.85 }),
      tape: new THREE.LineBasicMaterial({ color: "#ee3c24", depthTest: false }),
      tapeDot: new THREE.MeshBasicMaterial({ color: "#ee3c24", depthTest: false }),
      clash: new THREE.MeshBasicMaterial({ color: "#ff2a1f", transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false }),
      clashLine: new THREE.LineBasicMaterial({ color: "#d1150b", toneMapped: false }),
      // sketch mode
      sketchFill: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      sketchGlass: new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, opacity: 0.12, depthWrite: false }),
      ink: new THREE.LineBasicMaterial({ color: "#1d1d1d", toneMapped: false }),
      inkSoft: new THREE.LineBasicMaterial({ color: "#a9a49c", toneMapped: false }),
    };
    this.floorMats = {};

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.dimGroup = new THREE.Group();
    this.tapeGroup = new THREE.Group();
    this.scene.add(this.dimGroup, this.tapeGroup);
    this.dimGroup.renderOrder = this.tapeGroup.renderOrder = 10;
    this.viewName = "overview";
    this.flat = false;
    this.cut = true;        // hide walls between the camera and the room
    this.cutters = [];      // wall pieces that can be hidden
    this.posts = [];        // columns and beams
    this.back = this.backNow = 0; // look-around: how far the customer has stepped back (below zero: in), and is by now
    this.showDims = false;
    this.measuring = false;
    this.measures = [];     // [{ a, b }] in world inches
    this.pending = null;    // first point of a measurement in progress
    this.tween = null;
    this._astray = false;   // whether the closet has been zoomed into or pushed aside, as last told (strayed)
    this.frameKey = "";
    this.look = false;     // look-around (first-person) view
    this.motion = false;   // phone motion drives the look-around view
    this.sketch = false;
    this.decor = true;
    this.eye = new THREE.Vector3(0, EYE, 100); this.way = 0; this.far = 100;
    this.inset = { l: 0, r: 0, t: 0, b: 0 }; // how much of each edge the page's panels cover (setInsets)
    this.sheet = null;     // [width, height] of the picture being taken, while one is
    this.framed = false;   // a picture is being framed (setFramed)

    if (lifelike) try { this.life = new Lifelike(this, { ...lifelike, things: new Things(lifelike) }); } catch (e) { console.warn("The plain 3D picture is used:", e.message); this.life = null; }
    this.marks = this.life ? new Marks(container, this.labels.domElement) : null; // what is picked, pointed at or in the way

    this._bindPicking();
    new ResizeObserver(() => this._resize()).observe(container);
    this._resize();
    // the browser's zoom, or the window moving to a sharper screen, changes the pixel ratio without a resize
    const watchRatio = () => {
      this._ratioQuery = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`); // kept, so its listener stays alive
      this._ratioQuery.addEventListener("change", () => { this._resize(); watchRatio(); }, { once: true });
    };
    watchRatio();
    const loop = () => {
      if (this.motion && this._orient) this._applyOrientation();
      else {
        if (this.tween) this._stepTween();
        this.controls.update();
        if (this.look) this._stand(); else this._turntable();
      }
      if (this.strayed !== this._astray) { this._astray = this.strayed; this.onStep?.(); } // the buttons follow
      if (this._moving?.size) this._stepSlides();
      if (this._inward) this._stepInsets();
      if (container.clientWidth) { // hidden behind the drawings: nothing to draw (pictures for the PDF draw themselves)
        this._cutaway();
        this._paint(this.camera);
        this._drawMarks();
        this.labels.render(this.scene, this.camera);
        this._labelsClear();
      }
      requestAnimationFrame(loop);
    };
    loop();
  }

  _resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    const ratio = Math.min(window.devicePixelRatio, 2);
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this._reshape();
    if (this._real && this.bounds) { this._cutaway(); this._paint(this.camera); } // a canvas that changes size goes blank: no flash of nothing
  }
  // The part of the picture that shows has a new shape.
  _reshape() {
    if (this.look) this.persp.fov = this._lookFov();
    this._lens();
    if (this.life) this.life.dirty = true;
    // A view that is still as it was fitted is fitted to the new shape (a window made narrower, a
    // tablet turned), or the ends of the closet would be cut off until a view button is clicked.
    // One the customer has turned or zoomed is theirs and is left alone.
    if (!this.look && this._asFitted()) this._applyView(true, this._fit);
  }

  // The picture fills the window and the page's panels lie over its edges. `to` says how much each edge is
  // covered, in pixels: the closet is fitted to the part in between and stays in the middle of it.
  setInsets(to, { instant = false } = {}) {
    const now = this._inward?.to || this.inset;
    if (["l", "r", "t", "b"].every((k) => Math.abs(now[k] - to[k]) < 1)) return;
    if (instant || CALM.matches || !this.bounds) { this._inward = null; this.inset = { ...to }; return this._reshape(); }
    this._inward = { from: { ...this.inset }, to: { ...to }, start: performance.now(), ms: 340 };
  }
  _stepInsets() {
    const { from, to, start, ms } = this._inward, k = Math.min(1, (performance.now() - start) / ms), e = 1 - (1 - k) ** 3;
    this.inset = Object.fromEntries(Object.keys(to).map((i) => [i, from[i] + (to[i] - from[i]) * e]));
    if (k >= 1) this._inward = null;
    if (!this.tween) this._reshape(); else this._lens(); // a camera on its way somewhere is not pulled off it
  }
  // The part of the picture that shows: where it starts, its size, and the size of the whole. A picture to keep
  // has nothing over it. Standing inside, the bars above and below don't count: the room goes on behind them.
  _free() {
    if (this.sheet) { const [w, h] = this.sheet; return { x: 0, y: 0, w, h, W: w, H: h }; }
    const c = this.renderer.domElement, k = this.renderer.getPixelRatio?.() || 1, i = this.inset || { l: 0, r: 0, t: 0, b: 0 };
    const W = c.width / k || 3, H = c.height / k || 2, all = this.look && !this.framed, y = all ? 0 : i.t, w = W - i.l - i.r, h = all ? H : H - i.t - i.b;
    return w > 100 && h > 100 ? { x: i.l, y, w, h, W, H } : { x: 0, y: 0, w: W, h: H, W, H };
  }
  // Both cameras see what fits the part that shows; the rest of the picture is what lies around that.
  _lens() {
    const f = this._free(), more = f.h * (this.framed && this.look ? LOWER : this.sheet && this.lower || 0), a = f.w / (f.h + more), half = this.halfH || 80;
    this.persp.aspect = a;
    Object.assign(this.ortho, { left: -half * a, right: half * a, top: half, bottom: -half });
    for (const c of [this.persp, this.ortho]) if (f.w === f.W && f.h === f.H && !more) c.clearViewOffset(); else c.setViewOffset(f.w, f.h + more, -f.x, more - f.y, f.W, f.H);
  }

  // One picture on the screen. The lifelike one is only drawn anew when something in it has changed.
  // Straight at a wall, without perspective: nothing of the wall in the way may stay. Turned by hand it is a view like any other.
  get flatView() {
    const v = VIEWS[this.viewName];
    if (this.look || this.viewName === "top" || !v?.flat) return false;
    if (this.tween) return true;
    this.camera.updateMatrixWorld(); // it may have been put here just now, for a picture
    const m = this.camera.matrixWorld.elements; // its z axis points from the room to the camera
    return (m[8] * v.dir[0] + m[9] * v.dir[1] + m[10] * v.dir[2]) / Math.hypot(...v.dir) > 0.99;
  }
  get _real() { return this.life || null; }
  get _wide() { return this._real ? OPEN : OPEN_ANGLE; } // how far an open door stands
  _paint(cam) {
    if (this._real) this._real.frame(cam, () => this._over(cam));
    else this.renderer.render(this.scene, cam);
  }
  // The marks that lie over the lifelike picture: sizes, the tape, a cabinet that overlaps.
  _over(cam) {
    const r = this.renderer;
    r.autoClear = false;
    r.render(this.scene, cam);
    r.autoClear = true;
  }

  _drawMarks() {
    if (!this.marks) return;
    this.marks.svg.style.display = this._real ? "" : "none";
    if (this._real) { const f = this._free(); this.marks.draw(this.camera, f.W, f.H, this.inset.t, this.look || this.flatView ? [] : this._real.cutDown, this.look ? [] : this.posts.filter((o) => !o.visible && o.userData.obstacle.beam)); }
  }

  _ray(cx, cy) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.layers.enable(1); // the parts the lifelike picture draws itself
    ray.setFromCamera(ndc, this.camera);
    return ray;
  }

  // The first shown cabinet under the pointer: { pick, point, group, ray }. One behind a wall that stands can't be pointed at.
  _hitAt(cx, cy) {
    const rc = this._ray(cx, cy);
    for (const hit of rc.intersectObjects(this.root.children, true)) {
      if (!shown(hit.object)) continue;
      let o = hit.object, wall = false;
      while (o && !o.userData.pick) { wall ||= !!o.userData.side || !!o.userData.obstacle; o = o.parent; }
      if (o) return { pick: o.userData.pick, point: hit.point, group: o, ray: rc.ray };
      if (wall && this._real) return null;
    }
    return null;
  }

  // What the lifelike picture has to know to tell the cabinets apart from one change to the next: what this one
  // is, where it belongs, who it is while something is dragged (id), and its number on its wall.
  _tell(g, code, id = null, spot = null) {
    Object.assign(g.userData, { code, id, spot, home: { x: g.position.x, z: g.position.z, r: g.rotation.y } });
  }

  // The plane a drag is read on. It goes through the point where the cabinet was grabbed, so that
  // point stays under the pointer: level (the cabinet slides over the floor, to any wall) when the
  // view looks down or up at it steeply enough, else upright along the cabinet's own wall (it slides
  // along that wall). null when neither can be read from here (a side wall in the Front view): no drag.
  _grabPlane(hit) {
    if (!hit) return null;
    const out = new THREE.Vector3(0, 0, 1).transformDirection(hit.group.matrixWorld); // out of the cabinet's wall
    const dir = hit.ray.direction;
    const normal = Math.abs(dir.y) > GRAB_LEVEL ? new THREE.Vector3(0, 1, 0) : Math.abs(dir.dot(out)) > GRAB_LEVEL ? out : null;
    return normal && new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point);
  }

  // Where the pointer is on that plane, as floor-plan x/z.
  _planePoint(cx, cy, plane) {
    const p = new THREE.Vector3();
    return plane && this._ray(cx, cy).ray.intersectPlane(plane, p) ? p : null;
  }

  // Mouse: drag a module to move it, right-click for its settings.
  // Touch: press and hold a module, then drag to move it or let go for its settings. Two fingers turn, zoom and slide the
  // view (OrbitControls), whatever they land on.
  _bindPicking() {
    const el = this.renderer.domElement;
    const box = this.container;
    let down = null;      // { id, x, y, button, pick, touch }: the press that counts, and whose it is
    const fingers = new Set(); // on the picture now
    let drag = null;      // the module being dragged: { wall, index }
    let armed = false;    // touch: held long enough
    let holdTimer = null;
    const canDrag = (p) => p && (!p.corner || !!this.canDragCorner?.(p.wall)) && !this.look && !this.measuring; // a corner unit drags to the other back corner, if there is one
    const stop = () => {
      clearTimeout(holdTimer);
      const was = drag;
      drag = null; armed = false;
      this.carrying = false;
      this.controls.enabled = !this.motion;
      el.style.cursor = "";
      return was;
    };
    const endDrag = () => { const was = stop(); if (was) this.onDragEnd?.(); return was; };
    this.dropCarry = () => { if (stop()) down = null; }; // Escape: what is carried goes back (app.js puts it there), and letting go does nothing more
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    box.addEventListener("pointerdown", (e) => {
      if (e.target !== el) return;
      if (e.pointerType === "touch") {
        if (e.isPrimary) fingers.clear(); // the first finger of all: whatever is still noted never said that it left
        fingers.add(e.pointerId);
        // A second finger: nothing is being held any more. (A cabinet that is on its way already stays with the first one.)
        if (fingers.size > 1) { if (!drag) { stop(); down = null; } return; }
      }
      if (this.framed) return; // while a picture is framed a press turns the view, wherever it lands
      this.onMenu?.(null);
      this.marks?.hover(null);
      const hit = this._hitAt(e.clientX, e.clientY);
      const pick = hit?.pick || null;
      const plane = this._grabPlane(hit);
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, button: e.button, pick, plane, upright: !!plane && Math.abs(plane.normal.y) < 0.5, touch: e.pointerType === "touch" };
      if (down.touch) {
        if (!canDrag(pick)) return;
        holdTimer = setTimeout(() => {
          armed = true;
          this.controls.enabled = false;
          navigator.vibrate?.(12);
          this.onPick?.(pick);
        }, 450);
      } else if (e.button === 0 && canDrag(pick)) {
        this.controls.enabled = false; // the press is on a module: move it, don't turn the view
        // Keep the pointer until the button comes up: let go over a side panel, or outside the window, the
        // release still arrives here and ends the drag. (OrbitControls does the same for a press that turns the view.)
        try { el.setPointerCapture(e.pointerId); } catch { /* an event made up by a script has no live pointer to keep */ }
      }
    }, true);
    box.addEventListener("pointermove", (e) => {
      if (!down) {
        if (this.framed) { el.style.cursor = "grab"; return; }
        if (this.measuring) { el.style.cursor = "crosshair"; if (e.pointerType === "mouse") this._tapeHover(e.clientX, e.clientY, e.shiftKey); return; }
        if (e.pointerType !== "mouse" || e.target !== el) return this.marks?.hover(null);
        const hit = this._hitAt(e.clientX, e.clientY);
        el.style.cursor = canDrag(hit?.pick) && this._grabPlane(hit) ? "grab" : hit?.pick ? "pointer" : "";
        this.marks?.hover(hit?.group, hit && this.nameOf?.(hit.pick));
        return;
      }
      if (e.pointerId !== down.id) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (down.touch && !armed) { if (moved > 8) clearTimeout(holdTimer); return; }
      const ok = down.touch ? armed : down.button === 0 && canDrag(down.pick);
      if (!ok) return;
      if (!drag && moved > 5 && down.plane) { drag = { ...down.pick }; this.carrying = true; el.style.cursor = "grabbing"; }
      if (!drag) return;
      const p = this._planePoint(e.clientX, e.clientY, down.plane);
      if (p) {
        const to = this.onDrag?.(drag, p.x, p.z, { upright: down.upright });
        if (to) drag = to;
      }
    }, true);
    // A finger that held a cabinet has done what it was there for: no click follows, or it would press whatever the menu put under it.
    let held = false;
    el.addEventListener("touchend", (e) => { if (held && e.cancelable) e.preventDefault(); held = false; }, { passive: false });
    const up = (e) => {
      fingers.delete(e.pointerId);
      if (!down || e.pointerId !== down.id) return;
      const d = down;
      down = null;
      const wasArmed = armed;
      held = d.touch && wasArmed;
      if (endDrag(e)) return;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (moved > 5) return;
      if (this.measuring) {
        if (d.button === 2) this.cancelMeasure();
        else if (d.button === 0) this._tapeClick(e.clientX, e.clientY, e.shiftKey);
        return;
      }
      if (d.touch && wasArmed) return this.onMenu?.(d.pick, e.clientX, e.clientY);
      if (d.button === 2) {
        if (d.pick) { this.onPick?.(d.pick); this.onMenu?.(d.pick, e.clientX, e.clientY); }
        return;
      }
      if (d.button === 0) {
        this.onPick?.(d.pick || null, { add: e.metaKey || e.ctrlKey || e.shiftKey }); // ⌘, Ctrl or Shift: add to a group
        if (d.pick?.corner) this.onMenu?.(d.pick, e.clientX, e.clientY); // a corner unit's options open on a click
      }
    };
    // looking around, the wheel walks in and out (the overview's zoom is off in that mode)
    box.addEventListener("wheel", (e) => {
      if (!this.look) return;
      e.preventDefault();
      if (this.step(e.deltaY < 0 ? 9 : -9)) this.onStep?.();
    }, { passive: false });
    box.addEventListener("pointerleave", () => { if (!down) this.marks?.hover(null); });
    box.addEventListener("pointerup", up, true);
    box.addEventListener("pointercancel", (e) => {
      fingers.delete(e.pointerId);
      if (down && e.pointerId !== down.id) return;
      down = null;
      endDrag();
    }, true);
  }

  // A picture is the WebGL canvas only. The figures of Sizes and Measure are HTML labels on top
  // of it, so their lines are left out of a picture rather than drawn without their numbers.
  // With a `sheet` the canvas takes that size for as long as the picture takes, and then its own again.
  // `into`: a function that takes the canvas with the picture on it, when it is not to become a file.
  _shoot(cam = this.camera, { most = 12, type = "image/png", into = null } = {}) {
    const r = this.renderer, marks = [this.dimGroup, this.tapeGroup], was = marks.map((g) => g.visible);
    const size = r.getSize(new THREE.Vector2()), ratio = r.getPixelRatio();
    for (const g of marks) g.visible = false;
    if (this.sheet) { r.setPixelRatio(1); r.setSize(...this.sheet, false); }
    if (this._real) { this._real.shoot(cam, r.domElement.width, r.domElement.height, most); this._over(cam); } else r.render(this.scene, cam);
    marks.forEach((g, i) => { g.visible = was[i]; });
    const url = into ? into(r.domElement) : r.domElement.toDataURL(type, 0.92);
    if (this.sheet) { r.setPixelRatio(ratio); r.setSize(size.x, size.y, false); } // drawn again before it is next shown
    return url;
  }
  // `long` pixels along the longer side of a picture `a` times as wide as it is high.
  _sheetOf(a, long = PICTURE[0]) { return a >= 1 ? [long, Math.round(long / a)] : [Math.round(long * a), long]; }

  // What is on screen now, without the panels: `long` pixels wide (or high, if it is higher than wide), or `size` pixels.
  snapshot({ long = 2400, size = null, most = 24, type } = {}) {
    this._cutaway(); // the caller has just rebuilt the room, so every wall is showing again
    this.sheet = size || this._sheetOf(this._aspect(), long);
    this._lens();
    const url = this._shoot(this.camera, { most, type });
    this.sheet = null;
    this._lens();
    return url;
  }

  // ---- framing a picture (app.js, "Save image") ----
  // The frame is the part that shows (setInsets), standing inside as well. The sizes, the tape and the marks stay out of it.
  setFramed(on) {
    if (this.framed === on) return;
    this.framed = on;
    this.dimGroup.visible = this.tapeGroup.visible = !on;
    this.marks?.hover(null);
    this.renderer.domElement.style.cursor = "";
    this._reshape();
  }
  // Nearer (`k` over 1) or further away, as the wheel does it; standing inside it is a step.
  zoomBy(k) {
    if (this.look) return this.step(k > 1 ? 14 : -14);
    const c = this.camera, t = this.controls.target, way = c.position.clone().sub(t), { minDistance, maxDistance, minZoom, maxZoom } = this.controls;
    if (c === this.ortho) { this.tween = null; c.zoom = Math.min(maxZoom, Math.max(minZoom, c.zoom * k)); c.updateProjectionMatrix(); return true; }
    const from = this.tween ? this.tween.p1.distanceTo(this.tween.t1) : way.length(), far = Math.min(maxDistance, Math.max(minDistance, from / k));
    this._glide(t.clone().addScaledVector(way.normalize(), far), t.clone());
    return Math.abs(far - from) > 0.1;
  }
  // A little further round (`a`) and up (`b`), in radians: the arrow keys.
  turnBy(a, b = 0) {
    const c = this.camera.position, t = this.controls.target, [still, moves] = this.look ? [c, t] : [t, c];
    const s = new THREE.Spherical().setFromVector3(moves.clone().sub(still));
    s.theta += a; s.phi = Math.min(this.look ? Math.PI - 0.15 : this.controls.maxPolarAngle, Math.max(0.15, s.phi - b));
    this.tween = null;
    moves.copy(still).add(new THREE.Vector3().setFromSpherical(s));
  }
  // All of the closet, from the side `dir` points to (from the closet to the camera).
  lookFrom(dir) {
    if (this.look) return;
    if (this.flat) this.setFlat(false, { reframe: false });
    this.viewName = "overview";
    this._fit = { keepDir: true };
    this.persp.fov = 30; this._lens();
    this._whole(new THREE.Vector3(...dir).normalize(), false);
  }
  _glide(pos, target, ms = 240) {
    if (CALM.matches) { this.tween = null; this.camera.position.copy(pos); this.controls.target.copy(target); return; }
    this.tween = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: target, start: performance.now(), ms };
  }
  // Where the camera is, to come back to it (backTo) once the picture is taken.
  holdView() {
    const c = this.camera, { maxDistance, maxPolarAngle } = this.controls;
    return { stood: this.look ? this._standing() : null, view: this.viewName, flat: this.flat, halfH: this.halfH, zoom: this.ortho.zoom, fov: this.persp.fov, fit: this._fit && { ...this._fit },
      pos: c.position.clone(), q: c.quaternion.clone(), target: this.controls.target.clone(), maxDistance, maxPolarAngle };
  }
  backTo(s) {
    this.tween = null;
    if (s.stood) { this._standAt(s.stood); return; }
    if (this.look) this.setLook(false);
    this.viewName = s.view; this.flat = s.flat; this.halfH = s.halfH; this._fit = s.fit;
    this._useCamera(s.flat ? this.ortho : this.persp);
    Object.assign(this.controls, { maxDistance: s.maxDistance, maxPolarAngle: s.maxPolarAngle });
    this.persp.fov = s.fov; this.ortho.zoom = s.zoom;
    this.camera.position.copy(s.pos); this.camera.quaternion.copy(s.q); this.controls.target.copy(s.target);
    this.controls.update();
    this._reshape(); // a view that showed all of the closet does so again in the picture's own shape
  }

  // The camera as it is now, so the same picture can be taken again after the design changes.
  getPose() {
    const c = this.camera;
    return { look: this.look, flat: c === this.ortho, view: this.viewName, pos: c.position.toArray(), q: c.quaternion.toArray(), zoom: this.ortho.zoom, halfH: this.halfH, fov: this.persp.fov, aspect: this._aspect() };
  }
  // A picture of `design` from a saved pose. The camera goes back to where it was; the caller
  // rebuilds the scene afterwards (update), since a pose from inside the room builds it closed.
  // Without a place in it (`p.pos`) the picture is taken from where Look around starts.
  renderPose(design, opts, p, size, how) { return this._lit(design, opts, !!p.look, () => this._renderPose(design, opts, p, size, how), !!p.front); }
  _renderPose(design, opts, p, size, how) {
    const keep = { cam: this.camera, pos: this.camera.position.clone(), q: this.camera.quaternion.clone(), target: this.controls.target.clone(),
      halfH: this.halfH, zoom: this.ortho.zoom, fov: this.persp.fov, look: this.look, view: this.viewName };
    this.tween = null;
    this.look = !!p.look;
    this.viewName = p.view || "overview"; // what is left out of the picture goes by the view it was saved in (_cutaway)
    this._holdFrame = true; // build the room without moving the camera
    this.update(design, opts);
    const cam = p.flat ? this.ortho : this.persp;
    this.camera = cam;
    if (p.flat) { this.halfH = p.halfH; cam.zoom = p.zoom; }
    else cam.fov = p.fov;
    this.sheet = size || this._sheetOf(p.aspect || this._aspect());
    // Standing at that spot the camera is held level and its picture is slid down: floor and ceiling are both in, and what is upright stays upright.
    this.lower = p.pos ? 0 : LOWER;
    if (!p.pos) cam.fov = this._insideFov();
    this._lens();
    if (p.pos) { cam.position.fromArray(p.pos); cam.quaternion.fromArray(p.q); }
    else { cam.position.copy(this.eye); cam.lookAt(this.eye.x - Math.sin(this.way), this.eye.y, this.eye.z - Math.cos(this.way)); }
    cam.updateMatrixWorld();
    this._cutaway();
    const url = this._shoot(cam, how);
    this.sheet = null; this.lower = 0;
    // put everything back
    this.look = keep.look;
    this.viewName = keep.view;
    this.halfH = keep.halfH;
    this.camera = keep.cam;
    this.ortho.zoom = keep.zoom;
    this.persp.fov = keep.fov;
    this._lens();
    this.camera.position.copy(keep.pos);
    this.camera.quaternion.copy(keep.q);
    this.controls.target.copy(keep.target);
    this._holdFrame = false;
    return url;
  }

  // One cabinet as it will look, straight from the front (the only one in `design`, at `at` inches along its back wall).
  // `see`: what the picture shows of the plane the cabinet's front is in, { x, y, w, h, far }, in inches from its bottom left
  // corner, looked at from `far` away. The caller puts the closet on the screen back afterwards (update). Returns null where
  // the plain 3D picture is used.
  cabinetPicture(design, at, see, size, how) {
    if (!this._real) return null;
    const z = DEPTHS[design.walls.back.modules[0].depth].inches + T;
    return this.renderPose(design, { doorsOpen: how.doorsOpen }, { view: "front", front: true, fov: THREE.MathUtils.radToDeg(2 * Math.atan(see.h / 2 / see.far)), pos: [at + see.x + see.w / 2, see.y + see.h / 2, z + see.far], q: [0, 0, 0, 1] }, size, how);
  }
  get lifelike() { return !!this._real; }
  // Another closet comes on the screen: it is a drawing for a moment, then it turns into the real thing.
  unveil() { this.life?.unveil(); }

  // A picture that needs light of its own (another closet, or this one from inside) is drawn by a second light engine, so the
  // closet on the screen keeps its light and is back at once. When it has not been used for a while it goes again.
  _lit(design, opts, inside, draw, front = false) {
    const main = this._real;
    if (!main || this.life === this.aside || (!front && main.signOf(design, opts?.doorsOpen, inside) === main.sign)) return draw();
    clearTimeout(this._asideGone);
    this._asideGone = setTimeout(() => { this.aside?.dispose(); this.aside = null; }, 20000);
    this.aside ||= new Lifelike(this, { fine: main.fine, things: main.things, of: main });
    this.aside.front = front;
    this.life = this.aside;
    try { return draw(); } finally { this.life = main; }
  }

  // --- build ------------------------------------------------------------------
  // Put a group built along +x onto wall k of `design`, starting `s` inches along it.
  _onWall(g, design, k, w, s) {
    if (isCustom(design)) return onFrame(g, wallFrame(design, k), s);
    g.rotation.set(0, k === "left" ? Math.PI / 2 : k === "right" ? -Math.PI / 2 : 0, 0);
    if (k === "back") g.position.set(s, 0, 0);
    if (k === "left") g.position.set(0, 0, s + w);
    if (k === "right") g.position.set(design.walls.back.width, 0, s);
  }

  // ---- dragging ------------------------------------------------------------------------------
  // The cabinets being dragged float under the pointer, see-through, and a pad on the floor shows
  // where they would land (red where they can't). Cabinets pushed aside slide to their new places.
  // `drag` = { landing: { wall, indices }, ghost: { wall, xs }, ok, mods } (see dragPreview).
  setGhost(design, drag) {
    if (this._real) {
      this._dropGhost();
      const at = new THREE.Object3D();
      return this.life.float(drag?.ghost && drag.mods?.length ? drag.mods.map((m, j) => { this._onWall(at, design, drag.ghost.wall, m.w, drag.ghost.xs[j]); return { x: at.position.x, z: at.position.z, r: at.rotation.y }; }) : null);
    }
    if (!drag?.ghost || !drag.mods?.length) return this._dropGhost();
    const key = drag.mods.map((m) => JSON.stringify({ ...m, pos: 0 })).join("|");
    if (!this.ghost || this.ghost.key !== key) {
      this._dropGhost();
      const group = new THREE.Group();
      const seeThrough = new Map();
      drag.mods.forEach((m, j) => {
        const g = this._module(moduleInfo(m).look, m.w, DEPTHS[m.depth].inches, { hinge: m.hinge, seed: j * 31 });
        g.traverse((o) => {
          if (!o.material || Array.isArray(o.material)) return;
          if (!seeThrough.has(o.material)) {
            const c = o.material.clone();
            c.transparent = true; c.opacity = Math.min(c.opacity ?? 1, 0.3); c.depthWrite = false;
            seeThrough.set(o.material, c);
          }
          o.material = seeThrough.get(o.material);
          o.castShadow = false;
          o.raycast = () => {};
        });
        group.add(g);
      });
      group.renderOrder = 5;
      this.scene.add(group);
      this.ghost = { key, group, mats: [...seeThrough.values()] };
    }
    drag.mods.forEach((m, j) => {
      const g = this.ghost.group.children[j];
      this._onWall(g, design, drag.ghost.wall, m.w, drag.ghost.xs[j]);
      g.position.y = 1.5; // just off the floor: picked up
    });
  }
  // Take the floating copy away and free what was made for it: its own boxes and its see-through
  // materials (_clear() only looks under this.root, and shared shapes belong to decor.js).
  _dropGhost() {
    if (!this.ghost) return;
    this.scene.remove(this.ghost.group);
    this.ghost.group.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
    for (const m of this.ghost.mats) m.dispose();
    this.ghost = null;
  }
  // The pad on the floor where dragged cabinets would land.
  _spot(m, ok) {
    const d = DEPTHS[m.depth].inches;
    const g = new THREE.Group();
    const color = ok ? "#2f9e5b" : "#e5322d";
    const pad = new THREE.Mesh(new THREE.BoxGeometry(m.w - 0.5, 0.5, d - 0.5),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false }));
    pad.position.set(m.w / 2, 0.3, d / 2);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(m.w - 0.5, 84, d - 0.5)),
      new THREE.LineDashedMaterial({ color, dashSize: 2, gapSize: 1.5, transparent: true, opacity: 0.7, toneMapped: false }));
    edges.computeLineDistances();
    edges.position.set(m.w / 2, 42, d / 2);
    edges.raycast = () => {};
    pad.raycast = () => {};
    pad.userData.mark = true;
    g.add(pad, edges);
    return g;
  }
  // Slide cabinets that moved since the last build (during a drag) from where they were.
  _slide(g, id) {
    const to = { p: g.position.clone(), r: g.rotation.y };
    const was = this._was?.get(id);
    this._now.set(id, to);
    if (!was || Math.abs(was.r - to.r) > 0.01 || was.p.distanceTo(to.p) < 0.05 || CALM.matches) return;
    const at = this._moving.get(id); // still sliding: carry on from where it is on screen
    g.position.copy(at ? at.g.position : was.p);
    this._moving.set(id, { g, from: g.position.clone(), to: to.p, t0: performance.now() });
  }
  _stepSlides() {
    const now = performance.now();
    for (const [id, s] of this._moving) {
      const t = Math.min(1, (now - s.t0) / 160);
      const e = 1 - (1 - t) ** 3;
      s.g.position.lerpVectors(s.from, s.to, e);
      if (t >= 1) this._moving.delete(id);
    }
  }

  update(design, { doorsOpen = false, selected = null, sketch = false, drag = null } = {}) {
    this._clear();
    this.marks?.clear();
    this._finish(design);
    this.sketch = sketch;
    this.decor = design.room?.decor !== false;
    const walls = activeWalls(design);
    const geo = wallGeometry(design);
    const custom = isCustom(design);
    const box = custom ? shapeBox(design) : null;
    const W = custom ? box.W : design.walls.back.width;
    const sideLen = roomDepth(design);
    const layout = isWalk(design) || custom ? "walk" : "reach";
    if (custom) this._roomCustom(design, W, sideLen); else this._room(design, W, sideLen);
    const clash = clashWords(design);
    const crowns = crownPlan(design);

    this._was = drag ? this._now : null;
    this._now = new Map();
    this._moving = this._moving || new Map();
    if (!drag) this._moving.clear();
    const place = (k, m, i, s) => {
      if (drag?.landing?.wall === k && drag.landing.indices.includes(i)) {
        const spot = this._spot(m, drag.ok);
        this._onWall(spot, design, k, m.w, s);
        this.root.add(spot);
        if (!this._real) return; // the lifelike picture carries the cabinet itself (setGhost)
      }
      const info = moduleInfo(m);
      const d = DEPTHS[m.depth].inches;
      const g = this._module(info.look, m.w, d, { hinge: m.hinge, doorsOpen, seed: m._seed ?? i * 31 + k.length }); // _seed: the same clothes as where it really stands (cabinetPicture)
      const up = stackerOf(m);
      if (up) this._stacker(g, m.w, up, doorsOpen);
      if (crowns) this._crown(g, design.crown, crowns[k][i]);
      g.userData.pick = { wall: k, index: i };
      g.userData.front = [[0, d + T], [m.w, d + T]];
      g.userData.made = m.custom ? JSON.stringify(m.custom) : "";
      g.userData.base = [0, 0, m.w, d];
      this._onWall(g, design, k, m.w, s);
      this._tell(g, `${info.code} ${m.w} ${m.depth}`, m._id, `${k}.${i}`);
      if (drag?.landing?.wall === k && drag.landing.indices.includes(i)) g.userData.float = drag.landing.indices.indexOf(i);
      this.root.add(g);
      if (picked(selected, k, i)) this._outline(g);
      if (clash.has(`${k}:${i}`)) this._clashMark(g, clash.get(`${k}:${i}`));
      if (m._id && !this._real) this._slide(g, m._id); // after the marks, which are drawn where it ends up
    };
    for (const k of walls) {
      design.walls[k].modules.forEach((m, i) => place(k, m, i, geo[k].xs[i]));
    }
    if (islandOn(design)) {
      const g = this._island(design, doorsOpen);
      g.userData.pick = { island: true };
      this._tell(g, "island");
      this.root.add(g);
      if (selected?.island) this._outline(g);
      if (clash.has("island")) this._clashMark(g, clash.get("island"));
    }
    this.held = this.carrying && selected?.corner ? selected.wall : null; // the corner unit in your hand is whole, wherever you take it
    // A corner unit is built for a corner at 0,0 with its walls along +x and +z. The back-right one of a box room is its
    // mirror image; in a custom room it is turned into its corner.
    cornersOn(design).forEach((u, nth) => {
      const { key, size: S } = u, d = u.d + T, mirror = !custom && key === "right" ? W : null, mx = (x) => (mirror == null ? x : W - x);
      const g = this._corner(u, mirror, doorsOpen, custom ? S + 101 * nth : S);
      if (crowns) this._cornerCrown(g, design.crown, u, mirror, crowns.corners[key]);
      g.userData.pick = { wall: key, corner: true };
      g.userData.walls = u.walls; // it is cut away with either of them (_cutaway)
      g.userData.front = [[mx(d), S], [mx(d), d], [mx(S), d]];
      g.userData.base = [Math.min(mx(0), mx(S)), 0, Math.max(mx(0), mx(S)), S];
      if (custom) onFrame(g, { A: u.P, u: u.a }, 0);
      this._tell(g, `corner ${u.code}`);
      this.root.add(g);
      if (selected?.corner && selected.wall === key) this._outline(g);
      if (clash.has(`corner:${key}`)) this._clashMark(g, clash.get(`corner:${key}`));
    });

    if (this.mat.oakV.map && !this._real) this._grain(); // a wood color (a plain color has no grain to lay)
    this.bounds = { W, D: sideLen, H: Math.max(design.ceiling || 96, H), t: design.wallT || 4.5, walk: layout === "walk" };
    this._aboutWalls(design);
    this._buildDims(design, geo, walls);
    const key = `${layout}|${W}|${sideLen}|${this.look}|${custom ? design.shape.pts.join() : ""}`;
    const v = (this.inside = insideView(design, doorsOpen)), [ex, ez] = v.at(v.way);
    this.eye.set(ex, v.high, ez); // where you stand at first,
    this.way = v.way; this.far = v.far; // which way you face there, and how far off the wall you face is
    this.design = design;
    this.roomKey = JSON.stringify([design.type, W, sideLen, design.ceiling, design.slope, design.openings, design.obstacles, design.shape]);
    if (!drag && !this._holdFrame) this._oldMeasures();
    const high = `${design.ceiling || 96} ${stackTop(design)}`;
    if (key !== this.frameKey && !this._holdFrame) {
      const turned = this._real && !this.look && this._fit?.keepDir && this.frameKey.startsWith(`${layout}|`) && this.frameKey.split("|")[3] === "false"; // the same room, only bigger: still seen from where you turned it to
      this.frameKey = key;
      if (layout === "reach" && (this.viewName === "left" || this.viewName === "right")) { this.viewName = "overview"; this.setFlat(false, { reframe: false }); } // it has no cabinets on its sides
      if (this.look) this._placeEye(); else this._applyView(true, { keepDir: !!turned });
    } else if (this._real && !this.look && !this._holdFrame && !drag && high !== this.high && !this._fit?.loose) this._applyView(true, { keepDir: !!this._fit?.keepDir }); // a higher ceiling: still all of it in the picture
    if (!this._holdFrame && !drag) { this.high = high; if (this._real) this._showNew(design, walls); }
    const round = this._real && layout === "reach" ? 1.35 : Infinity; // a reach-in stands against its wall: nothing to see from behind, nor in the room before it
    this.controls.minAzimuthAngle = -round; this.controls.maxAzimuthAngle = round;
    this._light(W, sideLen);
    if (sketch && !this._real) this._sketchify();
    if (this._real) {
      // the picture draws every part itself; the ones here stay to be clicked, measured and dragged
      this.root.traverse((o) => { if (o.isMesh && !o.userData.mark) o.layers.set(1); });
      this.life.take(design, { doorsOpen, still: !!this._holdFrame, sketch });
      this.litBy = this.life;
      this.scene.background = null;
    } else (this.scene.background ||= new THREE.Color()).set(sketch ? "#ffffff" : "#ece8e1");
    trimShared(this.scene); // the whole scene, so a cabinet being dragged (the ghost) keeps its shapes
  }

  // A cabinet that was just put where the picture is cut away for the eye would only be an outline: the closet is turned until it shows.
  _showNew(design, walls) {
    if (this.carrying) return; // not under a drag: it is looked for once it is let go
    const units = cornersOn(design), had = this.full, now = (this.full = Object.fromEntries([...walls.map((k) => [k, design.walls[k].modules.length]), ...units.map((u) => [`corner ${u.key}`, 1])]));
    if (!had || this.look || this._downward()) return;
    // each new thing by the walls it stands on: one, or the two of a corner unit
    const fresh = [...walls.filter((k) => now[k] > (had[k] || 0)).map((k) => [k]), ...units.filter((u) => !had[`corner ${u.key}`]).map((u) => u.walls)];
    const lost = (at) => fresh.find((on) => on.some((k) => this._behind(k, at)));
    const at = () => (this.tween ? this.tween.p1 : this.camera.position), it = lost(at());
    if (!it) return;
    const ns = it.map((k) => wallFrame(design, k).n), own = ["front", "left", "right"].find((v) => ns.some((n) => VIEWS[v].dir[0] * n[0] + VIEWS[v].dir[2] * n[1] > 0.9));
    if (own && this.flatView) return this.setView(own);
    this.setView("overview");
    if (lost(at()) !== it) return;
    // the overview looks at the other side of the room: turn to this wall, seen a little from the side, or straight into the corner
    const [nx, nz] = ns.reduce((s, n) => [s[0] + n[0], s[1] + n[1]], [0, 0]), a = Math.atan2(nx, nz) + (ns.length > 1 ? 0 : 0.5), p = 0.54;
    this._fit = { keepDir: true };
    this._whole(new THREE.Vector3(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)), false);
  }
  // Is a camera at `p` behind wall k?
  _behind(k, p) {
    const f = wallFrame(this.design, k);
    return !!f && (p.x - f.A[0]) * f.n[0] + (p.z - f.A[1]) * f.n[1] < -1;
  }

  _clear() {
    this.root.traverse((o) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); });
    this.root.clear();
  }

  // ---- look-around view -------------------------------------------------------
  // forPicture: stepping out only to take a picture, and straight back in, so phone motion stays on
  setLook(on, { forPicture = false } = {}) {
    if (this.look === on) return;
    this.look = on;
    const c = this.controls;
    this.tween = null;
    if (on) this._useCamera(this.persp);
    else this._useCamera(this.flat ? this.ortho : this.persp);
    this.persp.fov = on ? this._lookFov() : ORBIT_FOV;
    this._lens();
    c.enableZoom = c.enablePan = !on;
    c.minDistance = on ? 0 : 30;
    c.maxDistance = on ? Infinity : ORBIT_FAR;
    c.rotateSpeed = on ? -0.35 : TURN;
    c.minPolarAngle = on ? 0.15 : 0;
    c.maxPolarAngle = on ? Math.PI - 0.15 : Math.PI / 2;
    if (!on && !forPicture) this.setMotion(false);
    this.frameKey = ""; // re-place the camera on the next update
  }

  // As wide as it takes to have floor and ceiling in a picture from the starting spot.
  _insideFov() { return Math.min(84, Math.max(54, THREE.MathUtils.radToDeg(2 * Math.atan(this.eye.y / Math.max(50, this.far - 20))))); }
  // Portrait screens (phones) get a wider view so the closet still fits.
  _lookFov() {
    if (this.framed) return this._insideFov();
    // keep at least an 80-degree horizontal view
    const v = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(40)) / this._aspect());
    return Math.min(105, Math.max(LOOK_FOV, THREE.MathUtils.radToDeg(v)));
  }

  // Look around: walk `inches` the way you are facing (negative steps back). You can back out through a wall to
  // take in the whole closet; that wall is then left out, as in the overview. Returns false when there is nowhere
  // further to go.
  step(inches) {
    if (!this.look || !this.inside) return false;
    const [least, most] = this.inside.reach(this._facing()), was = Math.min(most, Math.max(least, this.back)), to = Math.min(most, Math.max(least, was - inches));
    if (Math.abs(to - was) < 0.1) return false;
    this.back = to;
    return true;
  }
  get stepped() { return Math.abs(this.back) > 0.1; }
  // Which way you face, seen from above: 0 looks at the back wall.
  _facing() {
    const m = this.camera.matrixWorld.elements; // its z axis points out of the back of your head, its y axis to the top of the picture
    return Math.abs(m[9]) < 0.98 ? Math.atan2(m[8], m[10]) : Math.atan2(-Math.sign(m[9]) * m[4], -Math.sign(m[9]) * m[6]);
  }
  // You stand where the way you face is best seen from (inside.js), and get there at a walk after a step.
  _stand() {
    if (!this.inside) return;
    const t = performance.now(), dt = Math.min(0.05, (t - (this._stoodAt || 0)) / 1000), c = this.camera;
    this._stoodAt = t;
    this.backNow = CALM.matches || Math.abs(this.back - this.backNow) < 0.05 ? this.back : this.backNow + (this.back - this.backNow) * (1 - Math.exp(-dt * 9));
    c.updateMatrixWorld();
    const way = this._facing(), [least, most] = this.inside.reach(way), [x, z] = this.inside.at(way, Math.min(most, Math.max(least, this.backNow)));
    const dx = x - c.position.x, dz = z - c.position.z;
    if (Math.abs(dx) + Math.abs(dz) < 1e-3) return;
    c.position.x += dx; c.position.z += dz;
    this.controls.target.x += dx; this.controls.target.z += dz;
  }

  _placeEye() {
    this.back = this.backNow = 0;
    this.camera.position.copy(this.eye);
    this.controls.target.copy(this.eye).add(new THREE.Vector3(-0.1 * Math.sin(this.way), this.framed ? 0 : -0.012, -0.1 * Math.cos(this.way))); // (a picture is taken level: what is upright stays upright)
    this.camera.quaternion.identity();
    this.controls.update();
  }

  // Phone motion: returns false if the browser does not allow it or the phone has no working sensor.
  async setMotion(on) {
    if (!on) {
      if (this._onOrient) window.removeEventListener("deviceorientation", this._onOrient);
      this.motion = false; this._orient = null; this._alpha0 = null;
      this.controls.enabled = true;
      if (this.look) this._placeEye();
      return false;
    }
    // tapped again while the sensor is still starting: the same wait answers both taps (two waits
    // would each take the other's listener away)
    if (!this._motionWait) this._motionWait = this._startMotion().finally(() => { this._motionWait = null; });
    return this._motionWait;
  }

  async _startMotion() {
    try {
      const D = window.DeviceOrientationEvent;
      if (!D) return false;
      if (typeof D.requestPermission === "function" && (await D.requestPermission()) !== "granted") return false;
    } catch { return false; }
    // Dragging stays on until the phone really reports which way it points: a device with no
    // sensor (or a browser that keeps it from the page) sends nothing, or one empty reading.
    if (this._onOrient) window.removeEventListener("deviceorientation", this._onOrient);
    const heard = await new Promise((done) => {
      const giveUp = setTimeout(() => done(false), 1200);
      this._onOrient = (e) => { if (e.alpha == null) return; this._orient = e; clearTimeout(giveUp); done(true); };
      window.addEventListener("deviceorientation", this._onOrient);
    });
    if (!heard || !this.look) { window.removeEventListener("deviceorientation", this._onOrient); this._orient = null; return false; }
    this.motion = true;
    this.controls.enabled = false;
    return true;
  }

  _applyOrientation() {
    const { alpha, beta, gamma } = this._orient;
    if (this._alpha0 == null) this._alpha0 = alpha;
    const rad = THREE.MathUtils.degToRad;
    const screenAngle = rad(screen.orientation?.angle ?? window.orientation ?? 0);
    const euler = new THREE.Euler(rad(beta), rad(alpha - this._alpha0) + this.way, -rad(gamma), "YXZ");
    const q = new THREE.Quaternion().setFromEuler(euler);
    q.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -screenAngle));
    this.camera.position.y = this.eye.y;
    this.camera.quaternion.copy(q);
    this._stand();
  }

  // ---- sketch mode: white surfaces with ink outlines (the lifelike picture has its own, real.js) ----
  _sketchify() {
    const meshes = [];
    this.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const m of meshes) {
      if (m.material === this.mat.clash) continue;
      let soft = false;
      for (let o = m; o; o = o.parent) if (o.userData.soft) { soft = true; break; }
      m.material = m.material === this.mat.glass ? this.mat.sketchGlass : this.mat.sketchFill;
      m.castShadow = m.receiveShadow = false;
      const geo = m.geometry;
      let eg;
      if (geo.userData.shared) {
        eg = geo.userData.edges || (geo.userData.edges = new THREE.EdgesGeometry(geo, 40));
        eg.userData.shared = true;
      } else eg = new THREE.EdgesGeometry(geo, soft ? 40 : 25);
      const edges = new THREE.LineSegments(eg, soft ? this.mat.inkSoft : this.mat.ink);
      m.add(edges);
    }
  }

  frame() { this._applyView(true); }

  // ---- camera views ------------------------------------------------------------
  setView(name, { instant = false } = {}) {
    if (!VIEWS[name]) return;
    this.viewName = name;
    if (this.look) return;
    const flat = !!VIEWS[name].flat;
    if (flat !== this.flat) this.setFlat(flat, { reframe: false });
    this._applyView(instant);
  }

  setFlat(on, { reframe = true } = {}) {
    this.flat = on;
    if (this.look) return;
    const from = this.camera;
    const target = this.controls.target.clone();
    const to = on ? this.ortho : this.persp;
    if (to === from) return;
    // keep the same direction; the views fit themselves below
    to.position.copy(from.position);
    to.quaternion.copy(from.quaternion);
    this._useCamera(to);
    this.controls.target.copy(target);
    if (reframe) this._applyView(true, { keepDir: true });
  }

  _useCamera(cam) {
    this.camera = cam;
    this.controls.object = cam;
    if (cam === this.ortho) cam.zoom = 1;
    this._lens();
    this.controls.update();
  }

  // The shape of the part that shows, width over height. Read from the canvas, not from the box around it:
  // while another tab is showing that box has no size, and pictures are still taken.
  _aspect() { const f = this._free(); return f.w / f.h; }

  // Put the camera so the whole room fits. keepDir: fit along the current direction.
  _applyView(instant, { keepDir = false } = {}) {
    const b = this.bounds;
    if (!b) return;
    if (this.look) { this._placeEye(); return; }
    this._fit = { keepDir }; // how to fit it again if the picture changes shape (_resize); _moveTo adds where it put the camera
    this.controls.maxPolarAngle = this._real && !VIEWS[this.viewName].flat ? LOWEST : Math.PI / 2;
    const reach = !b.walk;
    const depth = reach ? 24 : b.D;
    let target, dir;
    if (keepDir) {
      target = this.controls.target.clone();
      dir = this.camera.position.clone().sub(target).normalize();
      if (this._real) return this._whole(dir, instant);
    } else if (this._real && !this.flat && !VIEWS[this.viewName].flat) {
      const fill = this.fitMargin ? 0.96 : FILL, v = VIEWS[this.viewName].dir, o = v ? Lifelike.fit(this.design, new THREE.Vector3(...v).normalize(), 32, this._aspect(), fill) : Lifelike.overview(this.design, this._aspect(), fill);
      this.persp.fov = o.fov;
      this._lens();
      this.controls.maxDistance = Math.max(ORBIT_FAR, o.pos.distanceTo(o.target) + 200);
      return this._moveTo(o.pos, o.target, instant);
    } else if (this.viewName === "overview") {
      // the original three-quarter view
      target = new THREE.Vector3(b.W / 2, 44, depth * 0.3);
      const span = Math.max(b.W, depth, 90);
      const dist = span * 1.3 + 70 + (reach ? 0 : depth * 0.7);
      const pos = new THREE.Vector3(b.W / 2 + span * 0.35, 70, target.z + dist);
      dir = pos.clone().sub(target).normalize();
      if (!this.flat) {
        // That distance goes by the size of the room alone. In an upright picture (a tablet, a narrow
        // window) or for a very wide room it leaves the ends of the closet outside the picture: then
        // stand further back on the same line, as far as it takes to have both ends in.
        const side = new THREE.Vector3(dir.z, 0, -dir.x).normalize(); // across the picture
        const tan = Math.tan(THREE.MathUtils.degToRad(this.persp.fov / 2)) * this._aspect() * 0.94; // 0.94: a little air at the edges
        let far = pos.distanceTo(target);
        for (const x of [0, b.W]) for (const y of [0, H]) for (const z of [0, depth]) {
          const p = new THREE.Vector3(x, y, z).sub(target);
          far = Math.max(far, Math.abs(p.dot(side)) / tan + p.dot(dir));
        }
        this.controls.maxDistance = Math.max(ORBIT_FAR, far + 60); // or the controls would pull the camera back in to their limit
        return this._moveTo(target.clone().addScaledVector(dir, far), target, instant, Math.max(80, dist * 0.18));
      }
    } else {
      const v = VIEWS[this.viewName];
      target = new THREE.Vector3(b.W / 2, this.viewName === "top" ? 0 : b.H / 2, (reach ? b.D : b.D) / 2);
      dir = new THREE.Vector3(...v.dir).normalize();
    }
    // size of the room as seen along dir
    const f = dir.clone().negate();
    const up = Math.abs(f.y) > 0.99 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(f, up).normalize();
    const up2 = new THREE.Vector3().crossVectors(right, f).normalize();
    let w = 0, h = 0, dz = 0;
    for (const x of [-b.t, b.W + b.t]) for (const y of [0, b.H]) for (const z of [-b.t, b.D + (reach ? 10 : 0)]) {
      const p = new THREE.Vector3(x, y, z).sub(target);
      w = Math.max(w, Math.abs(p.dot(right)));
      h = Math.max(h, Math.abs(p.dot(up2)));
      dz = Math.max(dz, Math.abs(p.dot(f)));
    }
    const aspect = this._aspect();
    const margin = this.fitMargin || 1.16; // a little air round it
    if (this.flat) {
      this.halfH = Math.max(h, w / aspect) * margin + 6;
      this.ortho.zoom = 1;
      this._lens();
      return this._moveTo(target.clone().addScaledVector(dir, 2000), target, instant, 0);
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(this.persp.fov / 2));
    const dist = Math.max(h / tan, w / (tan * aspect)) * margin + dz;
    this.controls.maxDistance = Math.max(ORBIT_FAR, dist + 60); // as in the opening view: a very large room is seen from further off
    this._moveTo(target.clone().addScaledVector(dir, dist), target, instant, 0);
  }

  // All of the closet, in the middle of the picture, from the side the camera is on (dir: from the closet to the camera).
  _whole(dir, instant) {
    const o = Lifelike.fit(this.design, dir, this.flat ? 0 : this.persp.fov, this._aspect(), FILL);
    if (this.flat) { this.halfH = o.half; this._lens(); }
    this.controls.maxDistance = Math.max(ORBIT_FAR, o.pos.distanceTo(o.target) * 1.6);
    this._moveTo(o.pos, o.target, instant);
  }
  // Turned by hand, the closet stays whole and in the middle, as on a turntable: it neither swings out of the picture nor
  // under the bars. Once it has been zoomed into or pushed aside it turns about what the customer is looking at.
  _turntable() {
    this._hold();
    const f = this._fit, c = this.camera, t = this.controls.target;
    if (!f?.pos || f.loose || this.tween || !this._real || !this.bounds) return;
    const now = c.position.clone().sub(t), was = f.pos.clone().sub(f.target), far = now.length() / was.length();
    if (t.distanceTo(f.target) > 0.05) { f.loose = true; return; }
    now.normalize();
    if (now.distanceTo(was.normalize()) < 1e-5) return;
    const zoom = c === this.ortho ? c.zoom : 1 / far;
    if (zoom > 1.12) { f.loose = true; return; }
    this._whole(now, true);
    this._fit.keepDir = true;
    if (c !== this.ortho && Math.abs(zoom - 1) > 1e-3) c.position.sub(t).multiplyScalar(far).add(t); // it keeps the size it was given
  }

  // However far the picture is pushed aside, its middle stays in the room: the closet can't get lost.
  _hold() {
    const b = this.bounds, c = this.camera.position, t = this.controls.target, f = this._fit?.target || t;
    if (!b || this.tween || !this._real) return;
    for (const [k, a, z] of [["x", 0, b.W], ["y", 0, b.H], ["z", 0, b.D]]) {
      const to = Math.min(Math.max(t[k], Math.min(a, f[k])), Math.max(z, f[k]));
      c[k] += to - t[k]; t[k] = to;
    }
  }
  // The closet has been zoomed into, made small or pushed aside: there is something for Fit to do.
  get strayed() {
    const f = this._fit, c = this.camera, t = this.controls.target;
    if (!f?.pos || this.look || this.tween) return false;
    if (!this._real) return !this._asFitted();
    const size = c === this.ortho ? c.zoom : f.pos.distanceTo(f.target) / c.position.distanceTo(t);
    return !!f.loose || Math.abs(size - 1) > 0.03 || t.distanceTo(f.target) > 0.05;
  }
  // All of the closet again: the view that was picked, or, turned since, from the side it is seen from.
  fit() {
    const f = this._fit, c = this.camera.position, t = this.controls.target;
    if (this.look || !f?.pos) return;
    const way = c.clone().sub(t).normalize(), turned = f.keepDir || way.distanceTo(f.pos.clone().sub(f.target).normalize()) > 0.01;
    if (turned && !this._real) { const far = c.distanceTo(t); t.copy(f.target); c.copy(t).addScaledVector(way, far); } // the plain picture fits about where it looks
    this._applyView(false, { keepDir: turned });
  }

  _moveTo(pos, target, instant) {
    if (this._fit) { this._fit.pos = pos.clone(); this._fit.target = target.clone(); }
    if (instant || CALM.matches) { // no camera swing for people who asked their device for less motion
      this.tween = null;
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
      return;
    }
    this.tween = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos, t1: target, start: performance.now(), ms: 450 };
  }

  // Is the camera still where the last fit put it (or on its way there)? A click on the floor
  // leaves it there; turning, sliding or zooming the view does not.
  _asFitted() {
    const f = this._fit, c = this.camera, t = this.controls.target;
    if (!f?.pos) return false;
    if (this.tween) return true;
    if (t.distanceTo(f.target) > 0.05) return false;
    // the flat camera's distance means nothing (the controls pull it in to their limit): it is the direction and the zoom that count
    if (c === this.ortho) return c.zoom === 1 && c.position.clone().sub(t).normalize().distanceTo(f.pos.clone().sub(f.target).normalize()) < 0.001;
    return c.position.distanceTo(f.pos) < 0.05;
  }

  _stepTween() {
    const tw = this.tween;
    const k = Math.min(1, (performance.now() - tw.start) / tw.ms);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    // swing around the target instead of cutting through the room
    const r0 = tw.p0.clone().sub(tw.t0), r1 = tw.p1.clone().sub(tw.t1);
    const len = r0.length() + (r1.length() - r0.length()) * e;
    const d = r0.normalize().lerp(r1.normalize(), e);
    if (d.lengthSq() < 1e-6) d.set(0, 1, 0);
    const t = tw.t0.clone().lerp(tw.t1, e);
    this.controls.target.copy(t);
    this.camera.position.copy(t).addScaledVector(d.normalize(), len);
    if (k >= 1) this.tween = null;
  }

  // Look around: where the customer stands and which way they face, so that a picture can be taken
  // from outside and the customer put back there (setLook(true) alone starts again at the starting spot).
  _standing() {
    return { pos: this.camera.position.clone(), q: this.camera.quaternion.clone(), target: this.controls.target.clone(), back: this.back, frameKey: this.frameKey };
  }
  _standAt(s) {
    this.setLook(true);
    this.frameKey = s.frameKey; // the room is the same one, so the next update() must not re-place the camera
    this.back = this.backNow = s.back;
    this.camera.position.copy(s.pos);
    this.camera.quaternion.copy(s.q);
    this.controls.target.copy(s.target);
    this.controls.update();
  }

  // Render one named view to a picture, `size` pixels, without moving the customer's camera.
  renderView(name, size = PICTURE, opts) {
    const life = this.life;
    this.life = this.litBy || life; // the closet standing in the view may have been built for a picture, with a light of its own (_lit)
    try { return this._renderView(name, size, opts); } finally { this.life = life; }
  }
  _renderView(name, size, opts) {
    const stood = this.look ? this._standing() : null;
    const keep = { cam: this.camera, pos: this.camera.position.clone(), q: this.camera.quaternion.clone(), target: this.controls.target.clone(),
      view: this.viewName, flat: this.flat, halfH: this.halfH, zoom: this.ortho.zoom, fit: this._fit, reach: this.controls.maxDistance, low: this.controls.maxPolarAngle, fov: this.persp.fov };
    this.sheet = size;
    if (stood) this.setLook(false, { forPicture: true });
    this.tween = null;
    this.viewName = name;
    this.flat = !!VIEWS[name]?.flat;
    this._useCamera(this.flat ? this.ortho : this.persp);
    this.fitMargin = 1.08; // nothing covers a saved picture
    this._applyView(true);
    this.fitMargin = null;
    this._cutaway();
    const url = this._shoot(this.camera, opts);
    this.sheet = null;
    // restore
    this.viewName = keep.view; this.flat = keep.flat; this.halfH = keep.halfH;
    this._fit = keep.fit; this.controls.maxDistance = keep.reach; this.controls.maxPolarAngle = keep.low; // the fit was for the picture; the customer's camera is as it was
    if (!stood) this.persp.fov = keep.fov;
    this._useCamera(keep.cam);
    this.ortho.zoom = keep.zoom; this.ortho.updateProjectionMatrix();
    this.camera.position.copy(keep.pos); this.camera.quaternion.copy(keep.q);
    this.controls.target.copy(keep.target);
    this.controls.update();
    if (stood) this._standAt(stood);
    return url;
  }

  // A picture of any design, not only the one on screen, from a named view. The customer's
  // camera stays where it is; the caller rebuilds the scene afterwards (update).
  renderDesign(design, name = "overview", opts, size, how) { return this._lit(design, opts, false, () => this._renderDesign(design, name, opts, size, how)); }
  _renderDesign(design, name, opts, size, how) {
    const stood = this.look ? this._standing() : null;
    if (stood) this.setLook(false, { forPicture: true }); // a room built for standing inside has no cut-away walls
    this._holdFrame = true;
    this.update(design, opts);
    const url = this.renderView(name, size, how);
    this._holdFrame = false;
    if (stood) this._standAt(stood);
    return url;
  }
  // The same, as a small picture for a list.
  thumbnail(design, w = 320, h = 240) { return this.renderDesign(design, "overview", undefined, [w, h], { most: 8, type: "image/jpeg" }); }

  // Hide each wall the camera is behind, so the cabinets on it stay visible.
  _cutaway() {
    const b = this.bounds;
    if (!b) return;
    const p = this.camera.position, straight = this._real && this.flatView, across = this.viewName === "front" ? 0 : 1;
    const hiders = this.look || straight || this._downward() ? null : this._hiders(p);
    for (const o of this.cutters) {
      const k = o.userData.side;
      const f = o.userData.frame;
      if (f) {
        // custom room: walls the camera is behind are always left out, like the front of a box room.
        // From above no wall is in the way (over an L, U or T room the Top camera can hang outside it),
        // unless the Top view has been turned by hand to look across the room.
        const behind = (p.x - f.A[0]) * f.n[0] + (p.z - f.A[1]) * f.n[1] < -1 && (this.look || !this._downward());
        // Straight at a wall, the two outermost walls close the picture at its sides. One in between stands before what is looked at.
        const between = straight && Math.abs(f.n[across]) > 0.5 && f.A[across] > 1 && f.A[across] < (across ? b.D : b.W) - 1;
        o.userData.between = between && !behind;
        o.visible = !behind && !between && !hiders?.has(k); // looking around from inside, no wall is behind you; step out and that one goes
        continue;
      }
      const behind = k === "back" ? p.z < -1 : k === "front" ? p.z > b.D + 1 : k === "left" ? p.x < -1 : p.x > b.W + 1;
      // looking around a walk-in: a wall you have backed out through is left out. (A reach-in's
      // front wall stays: you are meant to be standing in the room in front of it.)
      o.visible = !(behind && (this.look ? b.walk : this.cut || straight)); // straight at a wall, the one before it would be all there is to see
    }
    if (this._real) {
      const away = new Set(this.cutters.filter((o) => !o.visible).map((o) => o.userData.side));
      if (!this.look && (p.z > b.D + 1 || (straight && !across))) away.add("front"); // as the lifelike picture cuts it (lifelike.js)
      for (const o of this.posts) { const at = o.userData.obstacle; o.visible = at.wall ? !away.has(at.wall) : !at.beam || this.look; }
    }
    // Straight at a wall (Front, Left wall, Right wall): the cabinets standing on a wall that is left
    // out go with it. Left standing, their plain backs would be all the picture shows of that side.
    // Not from above (no cabinet shows its back there), and not while the camera is still swinging
    // round: the view's name changes at the click, but the camera is still where it was.
    // In the lifelike picture they are cut low with their wall from every side (lifelike.js), like a model sliced open,
    // as long as there is something behind them to see. A closet with cabinets on that side only is seen from behind.
    const gone = new Set(), between = new Set(); // (straight views) the walls left out though you see their face
    // a corner unit goes with either of its two walls, but in a straight view only with one that is behind
    const leaves = (o) => { const at = o.userData.pick; return !!at?.wall && (o.userData.walls ? o.userData.walls.some((k) => gone.has(k) && !between.has(k)) : gone.has(at.wall)); };
    if (!this.look && !this._downward() && (this._real || (!this.tween && VIEWS[this.viewName]?.flat))) {
      for (const o of this.cutters) if (!o.visible) { gone.add(o.userData.side); if (o.userData.between) between.add(o.userData.side); }
      if (this._real && gone.size && !this.flatView && !this.root.children.some((o) => o.userData.pick && !leaves(o))) gone.clear();
    }
    if (this.look && this._real) for (const k of this._through(p)) gone.add(k);
    for (const o of this.root.children) if (o.userData.pick?.wall) o.visible = !leaves(o) || (this.held != null && o.userData.pick.corner && o.userData.pick.wall === this.held);
    for (const o of this.root.children) if (o.userData.of) o.visible = o.userData.of.visible;
    // straight at a wall, the lengths along the walls at its sides are only a point
    const onEnd = (k) => { const f = straight && wallFrame(this.design, k); return !!f && Math.abs(f.n[across]) > 0.5; };
    for (const o of this.dimGroup.children) if (o.userData.wall) o.visible = !gone.has(o.userData.wall) && !onEnd(o.userData.wall);
    this._beside();
  }

  // Where the cabinets stand (`boxes`, on the floor, each up to its `top`), what an inner wall of an L, U or T can hide, seen from
  // another arm of the room (`hideable`), and which walls have nothing standing on them (`bare`).
  _aboutWalls(design) {
    this.boxes = footprints(design);
    const inner = isCustom(design) && design.shape.pts.length > 4, on = new Set(this.boxes.map((b) => b.on || b.wall));
    this.hideable = inner ? [...this.boxes, ...(islandOn(design) ? [{ ...islandBox(design), top: ISLAND_TOP }] : [])] : [];
    this.bare = new Set(inner ? design.shape.ids.filter((k) => !on.has(k)) : []);
  }
  // The empty walls whose face you see from `p` and that together stand before a good part of something in another arm of the
  // room. Once they are left out they stay so until they would hide next to nothing, so that none jumps up and down as the
  // closet is turned.
  _hiders(p) {
    const out = new Set(), off = (f, x, z) => (x - f.A[0]) * f.n[0] + (z - f.A[1]) * f.n[1];
    const walls = this.bare?.size ? this.cutters.map((o) => o.userData.frame).filter((f) => f && this.bare.has(f.k) && off(f, p.x, p.z) > 0) : [];
    const before = (f, x, y, z) => { // is the wall on the way from the eye to this spot?
      const here = off(f, p.x, p.z), there = off(f, x, z);
      if (there > -0.5) return false; // this side of the wall
      const t = here / (here - there), along = (p.x + (x - p.x) * t - f.A[0]) * f.u[0] + (p.z + (z - p.z) * t - f.A[1]) * f.u[1];
      return along >= 0 && along <= f.len && p.y + (y - p.y) * t < this.bounds.H;
    };
    if (walls.length) for (const b of this.hideable) {
      const by = new Set();
      let hid = 0;
      for (const x of [b.x[0], (b.x[0] + b.x[1]) / 2, b.x[1]]) for (const z of [b.z[0], (b.z[0] + b.z[1]) / 2, b.z[1]]) for (const y of [0.2, 0.55, 0.9]) {
        const at = walls.filter((f) => before(f, x, y * (b.up?.top || b.top), z));
        if (at.length) hid++;
        for (const f of at) by.add(f.k);
      }
      if (hid / 27 > ([...by].some((k) => this.hiding?.has(k)) ? 0.12 : 0.3)) for (const k of by) out.add(k);
    }
    return (this.hiding = out);
  }

  // Backing out of the closet you pass through what stands behind you. The walls whose cabinets are left out for that: those
  // whose cabinets the eye at `p` is in, and out of the room those it is behind. Standing close to a wall beside its
  // cabinets, or in another arm of the room, you still see them.
  _through(p) {
    const d = this.design, inside = isCustom(d) ? insideShape(d.shape.pts, p.x, p.z) : p.x > 0 && p.x < this.bounds.W && p.z > 0 && p.z < this.bounds.D, out = [];
    for (const k of activeWalls(d)) {
      const f = wallFrame(d, k), mine = this.boxes.filter((b) => (b.on || b.wall) === k);
      if (!f || !mine.length) continue;
      const off = (p.x - f.A[0]) * f.n[0] + (p.z - f.A[1]) * f.n[1], along = (p.x - f.A[0]) * f.u[0] + (p.z - f.A[1]) * f.u[1];
      if (inside ? mine.some((b) => p.x > b.x[0] - 5 && p.x < b.x[1] + 5 && p.z > b.z[0] - 5 && p.z < b.z[1] + 5) : off < 0 && off > -160 && along > -160 && along < f.len + 160) out.push(k);
    }
    return out;
  }

  // The Top view still looking down (more than about 45 degrees), not turned by hand to look across.
  _downward() {
    if (this.viewName !== "top") return false;
    if (this.tween) return true; // still swinging up to it: no wall pops in and out on the way
    const q = this.camera.quaternion; // which way the camera looks: its -z axis turned by q
    return 2 * (q.w * q.x - q.y * q.z) < -0.7;
  }

  // Sizes and "Overlaps" tags are laid over the picture by the browser, and so are the picture's own
  // buttons along its top and foot: a tag that would land on a button is put just below it instead (just above
  // it, at the foot), and clear of any tag already there, so that they do not pile up on one line. Two that would lie
  // on each other make room: the smaller one moves up, down or aside, and a cabinet's width that finds no place
  // is left out. A tag at the edge of the part that shows is moved in until all of it can be read. The camera
  // stays where it is (a picture moved down for the tags would leave less room for the closet).
  _labelsClear() {
    const layer = this.labels.domElement;
    if (!layer.childElementCount) return;
    const bar = this.container.parentElement?.querySelector(".overlay");
    const keep = bar ? [...bar.querySelectorAll("button, select, .picked")].map((b) => b.getBoundingClientRect()).filter((r) => r.width) : [];
    const box = layer.getBoundingClientRect(), f = this._free(), from = box.left + f.x + 4, to = box.left + f.x + f.w - 4;
    const AT = /translate\(([-\d.e]+)px, ?([-\d.e]+)px\)$/;
    const tags = [], show = (t, on) => { const v = on ? "" : "hidden"; if (t.el.style.visibility !== v) t.el.style.visibility = v; };
    for (const el of layer.children) {
      const m = el.style.display === "none" ? null : AT.exec(el.style.transform);
      if (!m) continue;
      if (el._text !== el.textContent) { el._text = el.textContent; el._w = el.offsetWidth; el._h = el.offsetHeight; } // size kept: no layout each frame
      const off = (0.5 - (el._mid ?? 0.5)) * el._w; // one that does not stand on its middle (_beside)
      const t = { el, off, at: box.left + +m[1], x: box.left + +m[1] + off, y: box.top + +m[2], w: el._w, h: el._h };
      if (t.at < from || t.at > to) { show(t, false); continue; } // what it is about lies beside the picture
      t.x = Math.max(from + t.w / 2, Math.min(to - t.w / 2, t.x)); // it shows, so all of its tag does
      t.was = [t.x, t.y];
      tags.push(t);
    }
    const put = (t) => {
      const mx = t.x - t.off - box.left, my = t.y - box.top;
      if (Math.abs(mx - (t.at - box.left)) > 0.01 || t.y !== t.was[1]) t.el.style.transform = t.el.style.transform.replace(AT, `translate(${mx}px,${my}px)`);
    };
    const hit = (t, r) => t.x + t.w / 2 > r.left && t.x - t.w / 2 < r.right && t.y + t.h / 2 > r.top && t.y - t.h / 2 < r.bottom;
    const rect = (t) => ({ left: t.x - t.w / 2, right: t.x + t.w / 2, top: t.y - t.h / 2, bottom: t.y + t.h / 2 });
    const move = tags.filter((t) => keep.some((r) => hit(t, r))).sort((a, b) => a.y - b.y);
    const stay = new Set(move), strong = (t) => (t.el.classList?.contains("strong") ? 0 : 1);
    for (const t of tags.filter((t) => !stay.has(t)).sort((a, b) => strong(a) - strong(b) || a.y - b.y)) { // the tags that stay are in the way too
      const h = t.h + 2, w = t.w * 0.6 + 8, { x, y } = t, inside = x - t.w / 2 >= from && x + t.w / 2 <= to;
      const must = !strong(t) || t.el.className !== "dim3d "; // only a cabinet's width may be left out: two rows from its place it would seem to be another one's
      const free = [[0, 0], [0, -h], [0, h], [w, 0], [-w, 0], [w, -h], [-w, -h], ...(must ? [[0, -2 * h], [0, 2 * h]] : [])].find(([dx, dy]) => {
        t.x = x + dx; t.y = y + dy;
        return !(inside && (t.x - t.w / 2 < from || t.x + t.w / 2 > to)) && !keep.some((r) => hit(t, r));
      });
      show(t, free || must);
      if (!free && !must) continue;
      if (!free) { t.x = x; t.y = y; }
      keep.push(rect(t));
      put(t);
    }
    for (const t of move) {
      const up = t.y > box.top + box.height / 2 ? -1 : 1; // over the bars at the foot, not under them
      for (let n = 0, r; n < 40 && (r = keep.find((k) => hit(t, k))); n++) t.y = up < 0 ? r.top - 2 - t.h / 2 : r.bottom + 2 + t.h / 2;
      keep.push(rect(t));
      show(t, true);
      put(t);
    }
  }

  // ---- dimensions in 3D -------------------------------------------------------------
  _label(text, pos, cls = "", wall = "") {
    const div = document.createElement("div");
    div.className = `dim3d ${cls}`;
    div.textContent = text;
    const o = new CSS2DObject(div);
    o.position.copy(pos);
    if (wall) o.userData.wall = wall; // goes with the wall's cabinets (_cutaway)
    return o;
  }

  _clearGroup(g) {
    g.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.isCSS2DObject) o.element.remove(); // three.js takes a tag off the page only when it is the tag itself that is removed, not the group it is in
    });
    g.clear();
  }

  _buildDims(design, geo, walls) {
    const g = this.dimGroup;
    this._clearGroup(g);
    if (!this.showDims) return;
    if (isCustom(design)) return this._buildDimsCustom(design, geo, walls);
    const W = design.walls.back.width, RD = roomDepth(design);
    const walk = isWalk(design);
    const byWall = {}; // a wall's own lines go with its cabinets when they are left out (_cutaway)
    // wall k: u along the wall, y up, v out from the wall -> world
    const P = (k, u, y, v) => (k === "back" ? new THREE.Vector3(u, y, v) : k === "left" ? new THREE.Vector3(v, y, u) : new THREE.Vector3(W - v, y, u));
    const chain = (k, marks, y, v, labels, cls) => {
      const on = (byWall[k] ||= []);
      on.push(P(k, marks[0], y, v), P(k, marks[marks.length - 1], y, v));
      for (const u of marks) on.push(P(k, u, y - 1.6, v), P(k, u, y + 1.6, v));
      labels.forEach(([u, text]) => g.add(this._label(text, P(k, u, y + 2.2, v), cls, k)));
    };
    for (const k of walls) {
      const [items, xs] = alongIt(design, geo, k);
      if (!items.length) continue;
      const { marks, labels, deep } = runMarks(items, xs);
      chain(k, marks, H + stackTop(design) + 3, deep + 1.5, labels, "");
    }
    // overall wall lengths along the top of each wall
    const sides = walk ? ["back", "left", "right"] : ["back"];
    for (const k of sides) {
      const len = k === "back" ? W : RD;
      chain(k, [0, len], H + stackTop(design) + 11, 1.5, [[len / 2, `${k === "back" ? "Back" : k === "left" ? "Left" : "Right"} wall ${fmtIn(len)}`]], "strong");
    }
    this._heights(design);
    this._dimLines(byWall);
  }
  // How high the cabinets and the ceiling are: a line that stands beside the closet, wherever that is from here (_beside).
  _heights(design) {
    const g = (this.tallness = new THREE.Group()), ceil = design.ceiling || 96, up = stackTop(design), at = (x, y) => new THREE.Vector3(x, y, 0);
    const pts = [at(0, 0), at(0, ceil), ...(up ? [0, H, H + up, ceil] : [0, H, ceil]).flatMap((y) => [at(-1.6, y), at(1.6, y)])];
    const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), this.mat.dimLine);
    line.renderOrder = 10;
    g.add(line, this._label(`Ceiling ${fmtIn(ceil)}`, at(0, ceil - 3), "strong"), this._label(`Cabinets ${H}"`, at(0, H / 2), ""));
    if (up) g.add(this._label(`With stackers ${H + up}"`, at(0, H + up / 2 - 2), ""));
    this.dimGroup.add(g);
  }
  // Put it at the outer end of the outermost wall that stands, to the right of the closet, or to the left where only there is room for its words.
  _beside() {
    const g = this.tallness, b = this.bounds, c = this.camera;
    if (!g || !g.parent || !b) return;
    c.updateMatrixWorld();
    const m = c.matrixWorld.elements, f = this._free(), v = new THREE.Vector3(), ends = [];
    g.visible = !this.look && Math.abs(m[9]) < 0.94; // from above it would be a dot
    if (!g.visible) return;
    const see = (x, z) => { v.set(x, 0, z).project(c); return ((v.x + 1) / 2) * f.W; };
    for (const o of this.cutters) {
      if (!o.visible || !o.isMesh) continue;
      const w = o.userData.frame || wallFrame(this.design, o.userData.side);
      if (w) for (const u of [0, w.len]) { const x = w.A[0] + w.u[0] * u, z = w.A[1] + w.u[1] * u; ends.push([see(x, z), x, z]); }
    }
    if (!ends.length) { g.visible = false; return; }
    ends.sort((p, q) => p[0] - q[0]);
    const left = ends[0][0] - f.x, right = f.x + f.w - ends.at(-1)[0];
    this.besideLeft = this.besideLeft ? !(right > 120 || right > left + 40) : right < 100 && left > right + 40; // it changes sides only for good reason
    const [, x, z] = this.besideLeft ? ends[0] : ends.at(-1), n = Math.hypot(m[0], m[2]) || 1, out = ((this.besideLeft ? -1 : 1) * (b.t + 5)) / n;
    g.position.set(x + m[0] * out, 0, z + m[2] * out);
    g.rotation.y = Math.atan2(-m[2], m[0]); // its marks run across the picture
    for (const o of g.children) if (o.isCSS2DObject) { o.center.set(this.besideLeft ? 1.08 : -0.08, 0.5); o.element._mid = o.center.x; }
  }
  // The sizes' lines: one shape for each wall's own.
  _dimLines(byWall) {
    for (const [k, on] of Object.entries(byWall)) {
      const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(on), this.mat.dimLine);
      lines.renderOrder = 10;
      lines.userData.wall = k;
      this.dimGroup.add(lines);
    }
  }

  // Custom room: module chains and each wall's length along the top of the walls.
  _buildDimsCustom(design, geo, walls) {
    const g = this.dimGroup;
    const byWall = {};
    const P = (f, t, y, v) => new THREE.Vector3(f.A[0] + f.u[0] * t + f.n[0] * v, y, f.A[1] + f.u[1] * t + f.n[1] * v);
    const chain = (f, marks, y, v, labels, cls) => {
      const on = (byWall[f.k] ||= []);
      on.push(P(f, marks[0], y, v), P(f, marks[marks.length - 1], y, v));
      for (const t of marks) on.push(P(f, t, y - 1.6, v), P(f, t, y + 1.6, v));
      labels.forEach(([t, text]) => g.add(this._label(text, P(f, t, y + 2.2, v), cls, f.k)));
    };
    for (const f of shapeWalls(design)) {
      const [items, xs] = walls.includes(f.k) ? alongIt(design, geo, f.k) : [[]];
      if (items.length) {
        const { marks, labels, deep } = runMarks(items, xs);
        chain(f, marks, H + stackTop(design) + 3, deep + 1.5, labels, "");
      }
      chain(f, [0, f.len], H + stackTop(design) + 11, 1.5, [[f.len / 2, `${WALL_NAMES[f.k]} ${fmtIn(f.len)}`]], "strong");
    }
    this._heights(design);
    this._dimLines(byWall);
  }

  // A floor point well inside a custom room: the middle of its outline box if that is inside,
  // otherwise 30" in from the middle of its longest wall.
  _insidePoint(design) {
    const b = shapeBox(design);
    const c = [b.x0 + b.W / 2, b.z0 + b.D / 2];
    if (insideShape(design.shape.pts, ...c)) return c;
    const f = shapeWalls(design).reduce((a, w) => (w.len > a.len ? w : a));
    return [f.A[0] + f.u[0] * f.len / 2 + f.n[0] * 30, f.A[1] + f.u[1] * f.len / 2 + f.n[1] * 30];
  }

  setDims(on) { this.showDims = on; }
  setCut(on) { this.cut = on; }

  // ---- tape measure ---------------------------------------------------------------------
  setMeasuring(on) {
    this.measuring = on;
    this.pending = null;
    this.renderer.domElement.style.cursor = on ? "crosshair" : "";
    this._drawTape();
  }
  cancelMeasure() { this.pending = null; this._drawTape(); }
  clearMeasures() { this.measures = []; this.pending = null; this._drawTape(); this.onMeasure?.(this.measures); }

  // The surface point under the pointer, snapped to a nearby corner.
  _tapePoint(cx, cy) {
    for (const hit of this._ray(cx, cy).intersectObjects([...this.root.children], true)) {
      const o = hit.object;
      if (!o.isMesh || !shown(o) || o.userData.proxy || o.material === this.mat.glass || o.material === this.mat.sketchGlass) continue;
      const p = hit.point.clone(), on = this._stoodOn(o);
      const pos = o.geometry.getAttribute("position");
      let best = null, bd = SNAP_R;
      if (pos && pos.count < 4000) {
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          const dd = v.distanceTo(p);
          if (dd < bd) { bd = dd; best = v.clone(); }
        }
      }
      if (best) return { p: best, snapped: true, on };
      return { p: new THREE.Vector3(...p.toArray().map((c) => Math.round(c * 8) / 8)), snapped: false, on };
    }
    return null;
  }
  // What a point of the tape is on: the cabinet, with its place, or the room, with its sizes. When that has changed the length no
  // longer says anything (_oldMeasures).
  _stoodOn(o) {
    while (o && !o.userData.pick) o = o.parent;
    if (!o) return `room ${this.roomKey}`;
    const h = o.userData.home;
    return h ? `${o.userData.code}${o.userData.made || ""} ${h.x.toFixed(2)} ${h.z.toFixed(2)} ${h.r.toFixed(3)}` : "";
  }
  _oldMeasures() {
    if (!this.measures.length && !this.pending) return;
    const now = new Set(this.root.children.filter((o) => o.userData.pick).map((o) => this._stoodOn(o))), there = (on) => !on || (on.startsWith("room ") ? on === `room ${this.roomKey}` : now.has(on));
    const left = this.measures.filter((m) => (m.on || []).every(there));
    if (this.pending && !there(this.pendingOn)) this.pending = null;
    if (left.length === this.measures.length) return;
    this.measures = left;
    this._drawTape();
    this.onMeasure?.(this.measures);
  }

  // Shift keeps the line straight along one direction.
  _lock(a, b, on) {
    if (!on || !a) return b;
    const d = b.clone().sub(a);
    const ax = ["x", "y", "z"].reduce((m, k) => (Math.abs(d[k]) > Math.abs(d[m]) ? k : m), "x");
    const out = a.clone();
    out[ax] = b[ax];
    return out;
  }

  _tapeHover(cx, cy, shift) {
    const hit = this._tapePoint(cx, cy);
    this._hover = hit ? { ...hit, p: this._lock(this.pending, hit.p, shift) } : null;
    this._drawTape();
  }

  _tapeClick(cx, cy, shift) {
    const hit = this._tapePoint(cx, cy);
    if (!hit) return;
    const p = this._lock(this.pending, hit.p, shift);
    if (!this.pending) { this.pending = p; this.pendingOn = hit.on; }
    else {
      if (p.distanceTo(this.pending) > 0.05) this.measures.push({ a: this.pending, b: p, on: [this.pendingOn, hit.on] });
      this.pending = null;
      this.onMeasure?.(this.measures);
    }
    this._hover = null;
    this._drawTape();
  }

  _drawTape() {
    if (this.life) this.life.fresh = true;
    const g = this.tapeGroup;
    this._clearGroup(g);
    const dot = (p, r = 0.9) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), this.mat.tapeDot);
      m.position.copy(p);
      m.renderOrder = 11;
      g.add(m);
    };
    const line = (a, b, cls) => {
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), this.mat.tape);
      l.renderOrder = 11;
      g.add(l);
      dot(a); dot(b);
      g.add(this._label(fmtIn(a.distanceTo(b)), a.clone().lerp(b, 0.5), `tape ${cls}`));
    };
    for (const m of this.measures) line(m.a, m.b, "");
    if (!this.measuring) return;
    if (this.pending && this._hover) line(this.pending, this._hover.p, "live");
    else if (this.pending) dot(this.pending);
    else if (this._hover) dot(this._hover.p, this._hover.snapped ? 1.3 : 0.7);
  }

  _light(W, D) {
    const s = Math.max(W, D, 100);
    this.sun.position.set(W * 0.75, 260, D + 220);
    this.sun.target.position.set(W / 2, 30, D / 3);
    const cam = this.sun.shadow.camera;
    cam.left = -s; cam.right = s; cam.top = s; cam.bottom = -s; cam.near = 10; cam.far = 900;
    cam.updateProjectionMatrix();
  }

  _floorMat(id) {
    if (!this.floorMats[id]) {
      const f = ROOM_FLOORS[id];
      const map = f.grain ? woodTexture(false, f.color) : carpetTexture(f.color);
      map.repeat.set(f.grain ? 4 : 8, f.grain ? 4 : 8);
      this.floorMats[id] = new THREE.MeshStandardMaterial({ map, roughness: f.grain ? 0.75 : 1 });
    }
    return this.floorMats[id];
  }

  // The cabinet color: wood colors keep a grain, solid colors are plain. Textures are made once per color.
  // Lay the wood on every cabinet part by where its faces sit in the room, at real size. Parts in
  // oakV (gables, backs, doors, drawer fronts) run their grain up and down; parts in oakH (shelves,
  // tops, bottoms, toe kicks, crown) run it along their length. Stacked doors and drawers share one
  // run of grain, the way matched fronts look.
  _grain() {
    const { oakV, oakH } = this.mat;
    this.root.updateMatrixWorld(true);
    const toRoot = this.root.matrixWorld.clone().invert();
    const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
    const box = new THREE.Box3(), size = new THREE.Vector3();
    this.root.traverse((o) => {
      if (!o.isMesh || (o.material !== oakV && o.material !== oakH)) return;
      if (o.geometry.userData.shared) { // a shape other parts use: give this part its own copy
        o.geometry = o.geometry.clone();
        delete o.geometry.userData.shared;
      }
      const { position: pos, normal: nor } = o.geometry.attributes;
      if (!pos || !nor) return;
      let uv = o.geometry.attributes.uv;
      if (!uv) { uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2); o.geometry.setAttribute("uv", uv); }
      m.multiplyMatrices(toRoot, o.matrixWorld);
      nm.getNormalMatrix(m);
      box.setFromBufferAttribute(pos).applyMatrix4(m).getSize(size);
      const up = o.material === oakV, longX = size.x >= size.z;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m);
        n.fromBufferAttribute(nor, i).applyMatrix3(nm);
        const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        const facesUp = ay >= ax && ay >= az;
        let u, v; // u across the grain, v along it
        if (up && !facesUp) { v = p.y; u = az >= ax ? p.x : p.z; }
        else { v = longX ? p.x : p.z; u = facesUp ? (longX ? p.z : p.x) : p.y; }
        uv.setXY(i, u / GRAIN_ACROSS, v / GRAIN_ALONG);
      }
      uv.needsUpdate = true;
    });
  }

  _finish(design) {
    const f = finishOf(design), id = Object.keys(FINISHES).find((k) => FINISHES[k] === f);
    if (this.finishId === id) return;
    this.finishId = id;
    this.finishTex ||= {};
    // _grain lays the wood on each part with the grain along v, so both materials share one
    // texture: the Slab Oak photo, or a drawn grain for the other wood colors
    const map = !f.grain ? null : id === "oak" ? slabOak() : (this.finishTex[id] ||= woodTexture(true, f.color));
    for (const key of ["oakV", "oakH"]) {
      const m = this.mat[key];
      if (m.map !== map) { m.map = map; m.needsUpdate = true; }
      m.color.set(f.grain ? "#ffffff" : f.color);
      m.roughness = f.grain ? (id === "oak" ? 0.53 : 0.58) : 0.7;
    }
  }

  // Walls are slabs `t` thick that grow outward, so the room keeps its inside size.
  // Their tops follow the ceiling (including a slope), and windows and doors are cut out.
  _room(design, W, roomD) {
    const walk = isWalk(design);
    const room = design.room || { wall: "white", floor: "oak", decor: true };
    this.mat.wall.color.set(ROOM_WALLS[room.wall]?.color || "#f3efe8");
    this.mat.floor = this._floorMat(room.floor in ROOM_FLOORS ? room.floor : "oak");
    const g = new THREE.Group();
    this.cutters = []; this.posts = [];
    const plane = (w, h, mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.receiveShadow = true;
      return m;
    };
    const t = design.wallT || 4.5;
    // The lifelike picture shows the closet cut out of its house: nothing beyond its walls is there to be measured from.
    const alone = this._real && !this.look, floorD = roomD + 140, floorW = W + 160;
    const floor = alone ? plane(W + 2 * t, roomD + t, this.mat.floor) : plane(floorW, floorD, this.mat.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, alone ? (roomD + t) / 2 : floorD / 2);
    g.add(floor);
    const ceil = design.ceiling || 96;
    const openings = (design.openings || []).filter((o) => (walk ? true : o.wall === "back"));

    // wall k: u runs along the wall (back/front: x, left/right: z), from u0 to u1
    const heightAt = (k, u) => {
      const p = { back: [u, 0], front: [u, roomD], left: [0, u], right: [W, u] }[k];
      return ceilingAt(design, p[0], p[1]);
    };
    const wallMesh = (k, u0, u1, top = null) => {
      const us = [u0, u1];
      const sl = design.slope;
      if (sl && top == null) {
        const run = sl.run;
        const breaks = { back: { left: [run], right: [W - run] }, front: { left: [run], right: [W - run] }, left: { back: [run] }, right: { back: [run] } }[k]?.[sl.wall] || [];
        for (const b of breaks) if (b > u0 && b < u1) us.push(b);
      }
      us.sort((a, b) => a - b);
      const h = (u) => (top != null ? top : heightAt(k, Math.min(Math.max(u, k === "back" || k === "front" ? 0 : 0), wallLength(design, k))));
      const shape = new THREE.Shape();
      shape.moveTo(u0, 0);
      shape.lineTo(u1, 0);
      for (const u of [...us].reverse()) shape.lineTo(u, h(u));
      shape.closePath();
      for (const o of openings) {
        if (o.wall !== k || top != null) continue;
        const a = Math.max(o.at, u0 + 0.1), b = Math.min(o.at + o.w, u1 - 0.1);
        const y0 = o.kind === "door" ? 0.01 : o.sill, y1 = Math.min(y0 + o.h, Math.min(h(a), h(b)) - 0.5);
        if (b - a < 1 || y1 - y0 < 1) continue;
        const hole = new THREE.Path();
        hole.moveTo(a, y0); hole.lineTo(b, y0); hole.lineTo(b, y1); hole.lineTo(a, y1); hole.closePath();
        shape.holes.push(hole);
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
      const m = new THREE.Mesh(geo, this.mat.wall);
      m.receiveShadow = true;
      m.castShadow = false;
      if (k === "back") m.position.set(0, 0, -t);
      if (k === "front") m.position.set(0, 0, roomD);
      if (k === "left") { m.rotation.y = -Math.PI / 2; m.position.set(0, 0, 0); }
      if (k === "right") { m.rotation.y = -Math.PI / 2; m.position.set(W + t, 0, 0); }
      m.userData.side = k;
      this.cutters.push(m);
      g.add(m);
      return m;
    };

    if (walk) {
      wallMesh("back", -t, W + t);
      wallMesh("left", 0, roomD);
      wallMesh("right", 0, roomD);
      if (this.look) wallMesh("front", -t, W + t);
    } else {
      // reach-in: the closet's back and short sides, and the bedroom wall with the opening
      wallMesh("back", ...(alone ? [-t, W + t] : [-80, W + 80]));
      wallMesh("left", 0, roomD);
      wallMesh("right", 0, roomD);
      const header = Math.min(ceil, 92);
      const front = new THREE.Group();
      const slab = (sx, sy, x, y) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, t), this.mat.wall);
        m.position.set(x, y, roomD + t / 2);
        m.receiveShadow = true;
        front.add(m);
      };
      if (ceil > header) slab(W + 160, ceil - header, W / 2, header + (ceil - header) / 2);
      for (const x of [-40 - t / 2, W + 40 + t / 2]) slab(80 - t, ceil, x, ceil / 2);
      if (!alone) g.add(front);
    }
    for (const o of openings) this._openingFill(g, design, o, W, roomD, t);
    // Columns and soffits: only the part under the ceiling (obstaclePart, as the clash test), cut where a
    // slope meets the flat ceiling so that the top of each piece can follow the ceiling over it.
    const s = design.slope, line = s ? (s.wall === "right" ? W - s.run : s.run) : null;
    const cut = (r, v) => (v != null && v > r[0] + 0.01 && v < r[1] - 0.01 ? [[r[0], v], [v, r[1]]] : [r]);
    for (const b of design.obstacles || []) {
      const p = obstaclePart(design, b);
      if (!p) continue;
      for (const x of cut(p.x, s && s.wall !== "back" ? line : null)) for (const z of cut(p.z, s?.wall === "back" ? line : null)) {
        const m = this._box(g, this.mat.wall, x, [p.y0, Math.max(...x.flatMap((u) => z.map((v) => ceilingAt(design, u, v))))], z);
        const pos = m.geometry.getAttribute("position");
        for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setY(i, ceilingAt(design, m.position.x + pos.getX(i), m.position.z + pos.getZ(i)) - m.position.y);
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
        this._post(m, design, b);
      }
    }
    if (design.slope) this._slopeCeiling(g, design, W, roomD, walk);
    if (this.look) this._enclose(g, walk, W, roomD, floorW, floorD, ceil, plane, design);
    if (this.decor) this._roomDecor(g, walk ? "walk" : "reach", W, roomD, !islandOn(design), design);
    this.root.add(g);
  }

  // A custom room: one wall slab per side of the outline, growing outward, with windows and
  // doors cut out. At an inside corner the earlier wall runs on over the corner post.
  _roomCustom(design, W, roomD) {
    const room = design.room || { wall: "white", floor: "oak", decor: true };
    this.mat.wall.color.set(ROOM_WALLS[room.wall]?.color || "#f3efe8");
    this.mat.floor = this._floorMat(room.floor in ROOM_FLOORS ? room.floor : "oak");
    const g = new THREE.Group();
    this.cutters = []; this.posts = [];
    const floorW = W + 200, floorD = roomD + 200;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorW, floorD), this.mat.floor);
    floor.receiveShadow = true;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, 0, roomD / 2);
    g.add(floor);
    const t = design.wallT || 4.5;
    const ceil = design.ceiling || 96;
    const ws = shapeWalls(design);
    ws.forEach((f, i) => {
      const next = ws[(i + 1) % ws.length];
      const u0 = insideCornerAt(ws, i) ? 0 : t;                // an outside corner is covered by the wall before
      const u1 = f.len + (insideCornerAt(ws, next.i) ? t : 0);  // an inside corner: run over the corner post
      if (u1 - u0 < 0.05) return;
      const shape = new THREE.Shape();
      shape.moveTo(u0, 0); shape.lineTo(u1, 0); shape.lineTo(u1, ceil); shape.lineTo(u0, ceil); shape.closePath();
      for (const o of design.openings) {
        if (o.wall !== f.k) continue;
        const a = Math.max(o.at, u0 + 0.1), b = Math.min(o.at + o.w, u1 - 0.1);
        const y0 = o.kind === "door" ? 0.01 : o.sill, y1 = Math.min(y0 + o.h, ceil - 0.5);
        if (b - a < 1 || y1 - y0 < 1) continue;
        const hole = new THREE.Path();
        hole.moveTo(a, y0); hole.lineTo(b, y0); hole.lineTo(b, y1); hole.lineTo(a, y1); hole.closePath();
        shape.holes.push(hole);
      }
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }), this.mat.wall);
      m.receiveShadow = true;
      // extruded along local +z, which onFrame turns to the room side; start it t outside the wall line
      onFrame(m, { ...f, A: [f.A[0] - f.n[0] * t, f.A[1] - f.n[1] * t] }, 0);
      m.userData.side = f.k;
      m.userData.frame = f;
      this.cutters.push(m);
      g.add(m);
    });
    for (const o of design.openings) this._openingFill(g, design, o, W, roomD, t);
    for (const b of design.obstacles || []) {
      const y0 = b.kind === "soffit" ? b.bottom : 0;
      if (ceil - y0 > 0.5) this._post(this._box(g, this.mat.wall, [b.x, b.x + b.w], [y0, ceil], [b.z, b.z + b.d]), design, b);
    }
    if (this.look) {
      // ceiling over the outline
      const sh = new THREE.Shape(design.shape.pts.map(([x, z]) => new THREE.Vector2(x, z)));
      const c = new THREE.Mesh(new THREE.ShapeGeometry(sh), this.mat.ceilingBoth || (this.mat.ceilingBoth = this.mat.ceiling.clone()));
      this.mat.ceilingBoth.side = THREE.DoubleSide;
      c.rotation.x = Math.PI / 2;
      c.position.y = ceil;
      g.add(c);
    }
    if (this.decor) {
      // a rug in the middle, if it fits
      const [cx, cz] = this._insidePoint(design);
      const pts = design.shape.pts;
      for (const [w, l] of [[60, 84], [48, 60], [36, 48]]) {
        const rug = { x: [cx - w / 2, cx + w / 2], z: [cz - l / 2, cz + l / 2] };
        const clear = (b) => boxInShape(pts, { x: [b.x[0] - 18, b.x[1] + 18], z: [b.z[0] - 18, b.z[1] + 18] });
        const under = (b) => b.x[0] < rug.x[1] + 3 && b.x[1] > rug.x[0] - 3 && b.z[0] < rug.z[1] + 3 && b.z[1] > rug.z[0] - 3; // it would lie under this cabinet
        if (!clear(rug) || (this._real && (inTheWay(design, cx, cz, w, l) || footprints(design).some(under)))) continue;
        if (this._real) { if (!islandOn(design)) this._note([{ kind: "rug", x: cx, z: cz, w, l }, ...(l < 60 ? [] : [{ kind: "bench", x: cx, z: cz, w: 19, l: Math.min(42, l * 0.6) }])]); break; }
        const d = new THREE.Group();
        d.userData.soft = true;
        decorRug(d, cx, cz, w, l);
        g.add(d);
        break;
      }
    }
    this.root.add(g);
  }

  // A column or a beam belongs to the wall it stands against, and is cut away with it. One on its own: a column stands, and a
  // beam, which would hang in the air over a room without a ceiling, is only drawn as an outline (_cutaway, marks.js).
  _post(m, design, b) {
    let wall = null, most = 0;
    for (const k of isCustom(design) ? shapeWalls(design).map((f) => f.k) : isWalk(design) ? ["back", "left", "right", "front"] : ["back", "left", "right"]) {
      const f = wallFrame(design, k), ends = [[b.x, b.z], [b.x + b.w, b.z], [b.x, b.z + b.d], [b.x + b.w, b.z + b.d]].map(([x, z]) => [x - f.A[0], z - f.A[1]]);
      const off = ends.map(([x, z]) => x * f.n[0] + z * f.n[1]), on = ends.map(([x, z]) => x * f.u[0] + z * f.u[1]);
      const touch = Math.min(...off) < 1 && Math.max(...off) > 0 ? Math.min(f.len, Math.max(...on)) - Math.max(0, Math.min(...on)) : 0;
      if (touch > most + 0.5) { most = touch; wall = k; }
    }
    m.userData.obstacle = { of: (design.obstacles || []).indexOf(b), wall, beam: b.kind === "soffit" };
    this.posts.push(m);
  }

  // Glass in a window opening, a door leaf in a door opening, with trim on the room side.
  _openingFill(g, design, o, W, roomD, t) {
    const grp = new THREE.Group();
    const y0 = o.kind === "door" ? 0 : o.sill, h = o.h;
    const trim = 2.25;
    const box = (m, x, y, z) => this._box(grp, m, x, y, z);
    if (o.kind === "window") {
      const pane = box(this.mat.window, [0, o.w], [y0, y0 + h], [-t / 2 - 0.15, -t / 2 + 0.15]);
      pane.castShadow = false;
      box(this.mat.trim, [0, o.w], [y0 + h / 2 - 0.6, y0 + h / 2 + 0.6], [-t / 2 - 0.5, -t / 2 + 0.5]);
      box(this.mat.trim, [-trim, o.w + trim], [y0 - 1.4, y0], [0, 1.4]); // sill
    } else {
      const leaf = new THREE.Group();
      this._box(leaf, this.mat.doorLeaf, [0, o.w - 0.25], [0.2, h - 0.25], [0, 1.4]);
      this._box(leaf, this.mat.black, [o.w - 3.2, o.w - 2.6], [35, 37], [1.4, 3]);
      leaf.position.set(0.1, 0, o.swing === "out" ? -t : 0);
      leaf.rotation.y = o.swing === "out" ? 0 : 0;
      grp.add(leaf);
    }
    for (const [x0, x1] of [[-trim, 0], [o.w, o.w + trim]]) box(this.mat.trim, [x0, x1], [y0, y0 + h + trim], [0, 0.6]);
    box(this.mat.trim, [-trim, o.w + trim], [y0 + h, y0 + h + trim], [0, 0.6]);
    // grp is built facing +z on the back wall; turn it onto its wall
    if (isCustom(design)) {
      const f = wallFrame(design, o.wall);
      if (!f) return;
      onFrame(grp, f, o.at);
      grp.userData.side = o.wall;
      grp.userData.frame = f;
      this.cutters.push(grp);
      g.add(grp);
      return;
    }
    if (o.wall === "back") grp.position.set(o.at, 0, 0);
    if (o.wall === "front") { grp.rotation.y = Math.PI; grp.position.set(o.at + o.w, 0, roomD); }
    if (o.wall === "left") { grp.rotation.y = Math.PI / 2; grp.position.set(0, 0, o.at + o.w); }
    if (o.wall === "right") { grp.rotation.y = -Math.PI / 2; grp.position.set(W, 0, o.at); }
    if (o.wall === "front" && !this.look) return;
    grp.userData.side = o.wall;
    this.cutters.push(grp);
    g.add(grp);
  }

  // The sloped part of an attic ceiling. It faces down, so it disappears when the view is from above.
  _slopeCeiling(g, design, W, roomD, walk) {
    const s = design.slope, c = design.ceiling || 96;
    const run = Math.min(s.run, s.wall === "back" ? roomD : W);
    const hi = s.knee + ((c - s.knee) * run) / s.run;
    let pts;
    const D = walk ? roomD : roomD;
    if (s.wall === "back") pts = [[0, s.knee, 0], [W, s.knee, 0], [W, hi, run], [0, hi, run]];
    if (s.wall === "left") pts = [[0, s.knee, D], [0, s.knee, 0], [run, hi, 0], [run, hi, D]];
    if (s.wall === "right") pts = [[W, s.knee, 0], [W, s.knee, D], [W - run, hi, D], [W - run, hi, 0]];
    const geo = new THREE.BufferGeometry();
    const v = pts.flat();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    const n = new THREE.Vector3().fromBufferAttribute(geo.getAttribute("normal"), 0);
    if (n.y > 0) { geo.setIndex([0, 2, 1, 0, 3, 2]); geo.computeVertexNormals(); }
    const m = new THREE.Mesh(geo, this.mat.ceiling);
    m.receiveShadow = true;
    g.add(m);
  }

  // In the look-around view, close the room around the viewer (walls behind, ceiling).
  _enclose(g, walk, W, roomD, floorW, floorD, wallH, plane, design) {
    const add = (w, h, rx, ry, x, y, z, mat = this.mat.wall) => {
      const m = plane(w, h, mat);
      m.rotation.set(rx, ry, 0);
      m.position.set(x, y, z);
      g.add(m);
    };
    if (!walk) {
      const x0 = W / 2 - floorW / 2, x1 = W / 2 + floorW / 2, z0 = roomD + 4, z1 = floorD;
      add(floorW, wallH, 0, Math.PI, W / 2, wallH / 2, z1);
      add(z1 - z0, wallH, 0, Math.PI / 2, x0, wallH / 2, (z0 + z1) / 2);
      add(z1 - z0, wallH, 0, -Math.PI / 2, x1, wallH / 2, (z0 + z1) / 2);
      add(floorW, floorD, Math.PI / 2, 0, W / 2, wallH, floorD / 2, this.mat.ceiling);
    } else {
      // flat part of the ceiling (the slope is drawn separately)
      const s = design.slope;
      let [x0, x1, z0, z1] = [0, W, 0, roomD];
      if (s?.wall === "back") z0 = Math.min(roomD, s.run);
      if (s?.wall === "left") x0 = Math.min(W, s.run);
      if (s?.wall === "right") x1 = Math.max(0, W - s.run);
      if (x1 > x0 && z1 > z0) add(x1 - x0, z1 - z0, Math.PI / 2, 0, (x0 + x1) / 2, wallH, (z0 + z1) / 2, this.mat.ceiling);
    }
  }

  // Rug and, in a walk-in, an ottoman.
  _roomDecor(g, layout, W, roomD, ottoman, design) {
    if (this._real) return ottoman && this._furnish(design, layout, W, roomD, ottoman); // an island stands on the bare floor
    const d = new THREE.Group();
    d.userData.soft = true;
    const rug = (cx, cz, w, l) => decorRug(d, cx, cz, w, l);
    if (layout === "reach") {
      rug(W / 2, roomD + 42, Math.min(W, 84), 48);
    } else {
      const clear = W - 2 * 24 - 12;
      const len = roomD - 24 - 18;
      if (clear >= 30 && len >= 30) {
        const cz = 24 + 6 + len / 2;
        rug(W / 2, cz, Math.min(clear, 72), Math.min(len, 96));
        if (ottoman && clear >= 44 && len >= 44) { // an island stands where it would
          decorOttoman(d, W / 2, cz);
        }
      }
    }
    g.add(d);
  }

  // The lifelike room's rug and bench, in the middle of the floor the cabinets leave free.
  _furnish(design, layout, W, roomD, seat) {
    if (layout === "reach") return;
    const deep = (k) => (design.cab[k] ? Math.max(0, ...design.walls[k].modules.map((m) => DEPTHS[m.depth].inches), cornerOn(design, k) ? 15 : 0) + T : 0);
    const x0 = deep("left") + 5, x1 = W - deep("right") - 5, z0 = deep("back") + 6, z1 = roomD - 8, w = Math.min(x1 - x0, 84), l = Math.min(z1 - z0, 96);
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, list = [{ kind: "rug", x, z, w, l }];
    if (w < 30 || l < 28 || inTheWay(design, x, z, w, l)) return;
    if (seat && w >= 44 && l >= 40) list.push(w > l * 1.05 ? { kind: "bench", x, z, w: Math.min(42, w * 0.56), l: 19 } : { kind: "bench", x, z, w: 19, l: Math.min(42, l * 0.6) });
    this._note(list);
  }
  _note(list) {
    const o = new THREE.Group();
    o.userData.furnish = list;
    this.root.add(o);
  }

  // Folded clothes and baskets on open shelves.
  _shelfDecor(g, look, w, d, rnd) {
    if ((look.doors === "solid" && !this._real) || (look.shoe && !this._real)) return;
    const shelves = [...(look.shelves || [])].sort((a, b) => a - b);
    const tops = [TOE + T, ...shelves.map((y) => y + T / 2)];
    const ceilings = [...shelves.map((y) => y - T / 2), H - T];
    const dec = new THREE.Group();
    dec.userData.soft = true;
    const itemD = Math.min(d - 3, 12);
    const z1 = d - 1.2, z0 = z1 - itemD;
    if (this._real) {
      const use = tops.map((top, i) => ({ top, gap: ceilings[i] - top })).filter(({ top, gap }) => gap >= 7 && !(look.drawers && top < TOE + DRAWER_ZONE - 1) && !(look.shoe && top < 74) && !(look.rods || []).some((r) => r > top && r <= top + gap + 1));
      use.forEach(({ top, gap }, i) => this._fill(g, { kind: "shelf", w, z0, z1, top, gap, rank: i, of: use.length, glass: look.doors === "glass", low: top < 12, seed: Math.floor(rnd() * 1e9) }, [T + 0.5, w - T - 0.5], [top, top + Math.min(gap - 1.5, 8)], [z0, z1]));
      return;
    }
    tops.forEach((top, i) => {
      const ceil = ceilings[i];
      const gap = ceil - top;
      if (gap < 7) return;
      if (look.drawers && top < TOE + DRAWER_ZONE + 1) return;
      if ((look.rods || []).some((r) => r > top && r <= ceil + 1)) return;
      const style = gap > 16 && rnd() < 0.45 ? "baskets" : gap > 12 && rnd() < 0.15 ? "bag" : "stacks";
      shelfItems(dec, { w, z0, z1, top, gap, T, rnd, style });
    });
    g.add(dec);
  }

  _box(parent, mat, [x0, x1], [y0, y1], [z0, z1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  _rod(parent, axis, a0, a1, y, c) {
    const len = a1 - a0;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, len, 16), this.mat.chrome);
    if (axis === "x") { m.rotation.z = Math.PI / 2; m.position.set(a0 + len / 2, y, c); }
    else { m.rotation.x = Math.PI / 2; m.position.set(c, y, a0 + len / 2); }
    m.castShadow = true;
    parent.add(m);
  }

  // The lifelike picture brings its own clothes and shoes; here they are only written down. A plain block
  // stands in for them, so that a click on a coat still picks its cabinet.
  _fill(parent, what, x, y, z) {
    (parent.userData.fill ||= []).push(what);
    const m = this._box(parent, this.mat.wall, x, y, z);
    m.userData.proxy = true;
    m.castShadow = false;
  }
  _garments(parent, axis, a0, a1, y, c, span, avail, rnd) {
    if (!this.decor) return;
    if (this._real) {
      const along = [Math.min(a0, a1) + 1, Math.max(a0, a1) - 1], across = [c - span / 2, c + span / 2];
      return this._fill(parent, { kind: "hang", axis, a0: Math.min(a0, a1), a1: Math.max(a0, a1), y, c, span, avail, seed: Math.floor(rnd() * 1e9) }, axis === "x" ? along : across, [y - Math.min(avail - 4, 32), y - 2], axis === "x" ? across : along);
    }
    hangClothes(parent, axis, a0, a1, y, c, span, avail, rnd);
  }

  _module(look, w, d, { hinge, doorsOpen, seed }) {
    const g = new THREE.Group();
    const { oakV, oakH, black, glass } = this.mat;
    if (look.filler) {
      // a flat strip flush with the module fronts, with a short return to the wall
      this._box(g, oakV, [0, w], [0, H], [d - T, d]);
      this._box(g, oakV, [w / 2 - T / 2, w / 2 + T / 2], [0, H], [0, d - T]);
      return g;
    }
    const rnd = mulberry(seed + w * 7);
    this._box(g, oakV, [0, T], [0, H], [0, d]);
    this._box(g, oakV, [w - T, w], [0, H], [0, d]);
    this._box(g, oakH, [T, w - T], [TOE, TOE + T], [T, d]);
    this._box(g, oakH, [T, w - T], [H - T, H], [T, d]);
    this._box(g, oakH, [T, w - T], [0, TOE], [d - T, d]);
    this._box(g, oakV, [T, w - T], [TOE + T, H - T], [0, T]);

    const shelves = look.shelves || [];
    for (const y of shelves) this._box(g, oakH, [T, w - T], [y - T / 2, y + T / 2], [T, d - 0.4]);

    const floorUnder = (y) => Math.max(TOE + T, ...[...shelves, ...(look.rods || []).map((r) => r + 2)].filter((s) => s < y - 1)); // the shelf, or the hooks on the rod, under it
    const rodZ = Math.min(d / 2, 11);
    for (const y of look.rods || []) {
      this._rod(g, "x", T, w - T, y, rodZ);
      const span = Math.min(d - 3, 17);
      this._garments(g, "x", T, w - T, y, Math.max(span / 2 + T, rodZ), span, y - floorUnder(y), rnd);
    }

    if (look.shoe) {
      for (let i = 0; i < 5; i++) {
        const y = 12 + i * 13;
        const tray = new THREE.Group();
        tray.userData.soft = true;
        tray.position.set(w / 2, y, d / 2);
        tray.rotation.x = 0.26;
        this._box(tray, this.mat.shoeShelf, [-(w / 2 - T), w / 2 - T], [-0.25, 0.25], [-(d / 2 - 1), d / 2 - 1]);
        if (this._real) this._box(tray, this.mat.black, [-(w / 2 - T), w / 2 - T], [-0.3, 0.5], [d / 2 - 1.1, d / 2 - 0.8]);
        const inner = w - 2 * T, pairs = Math.floor(inner / 7.4);
        const pitch = inner / Math.max(1, pairs);
        for (let p = 0; p < pairs && this.decor; p++) {
          if (rnd() < 0.1 && !this._real) continue;
          if (this._real) { (tray.userData.fill ||= []).push({ kind: "shoes", x: -inner / 2 + pitch * (p + 0.5), seed: Math.floor(rnd() * 1e9) }); continue; }
          shoePair(tray, -inner / 2 + pitch * (p + 0.5) + (rnd() - 0.5) * 0.6, rnd);
        }
        g.add(tray);
      }
    }

    if (this.decor) this._shelfDecor(g, look, w, d, rnd);

    let doorBottom = TOE;
    if (look.drawers) {
      const fronts = [[TOE, TOE + 11], [TOE + 11, TOE + 22], [TOE + 22, TOE + DRAWER_ZONE]];
      for (const [y0, y1] of fronts) {
        this._box(g, oakV, [0.06, w - 0.06], [y0 + 0.06, y1 - 0.06], [d, d + T]).userData.front = true; // vertical grain, as Artisan makes them
        const L = Math.min(12, w * 0.45), yc = (y0 + y1) / 2;
        this._box(g, black, [w / 2 - L / 2, w / 2 + L / 2], [yc - 0.25, yc + 0.25], [d + T + 0.35, d + T + 0.85]);
        this._box(g, black, [w / 2 - L / 2 + 0.5, w / 2 - L / 2 + 1], [yc - 0.25, yc + 0.25], [d + T, d + T + 0.4]);
        this._box(g, black, [w / 2 + L / 2 - 1, w / 2 + L / 2 - 0.5], [yc - 0.25, yc + 0.25], [d + T, d + T + 0.4]);
      }
      doorBottom = TOE + DRAWER_ZONE;
    }

    if (look.doors) {
      const leaves = doorLeaves(w, look.drawers) === 1 ? [hinge === "R" ? "R" : "L"] : ["L", "R"];
      const lw = w / leaves.length;
      leaves.forEach((side, i) => {
        const sign = side === "L" ? 1 : -1;
        const pivot = new THREE.Group();
        pivot.position.set(side === "L" ? i * lw : (i + 1) * lw, 0, d);
        const span = (a, b) => (sign > 0 ? [a, b] : [-b, -a]);
        const y0 = doorBottom + 0.06, y1 = H - 0.06;
        if (look.doors === "solid") {
          this._box(pivot, oakV, span(0.06, lw - 0.06), [y0, y1], [0, T]).userData.front = true;
        } else {
          const f = 1.2;
          this._box(pivot, black, span(0.06, 0.06 + f), [y0, y1], [0, T]);
          this._box(pivot, black, span(lw - 0.06 - f, lw - 0.06), [y0, y1], [0, T]);
          this._box(pivot, black, span(0.06 + f, lw - 0.06 - f), [y1 - f, y1], [0, T]);
          this._box(pivot, black, span(0.06 + f, lw - 0.06 - f), [y0, y0 + f], [0, T]);
          const pane = this._box(pivot, glass, span(0.06 + f, lw - 0.06 - f), [y0 + f, y1 - f], [T / 2 - 0.1, T / 2 + 0.1]);
          pane.castShadow = false;
        }
        const hx = span(lw - 2.2, lw - 1.7);
        const hy = look.drawers ? [y0 + 3, y0 + 13] : [38, 50];
        this._box(pivot, black, hx, hy, [T + 0.35, T + 0.85]);
        this._box(pivot, black, hx, [hy[0] + 0.5, hy[0] + 1], [T, T + 0.4]);
        this._box(pivot, black, hx, [hy[1] - 1, hy[1] - 0.5], [T, T + 0.4]);
        pivot.userData.swing = -sign;
        pivot.rotation.y = doorsOpen ? -sign * this._wide : 0;
        g.add(pivot);
      });
    }
    return g;
  }

  // A door (or a pair) across x0..x0 + w, y0..y1, its back on the plane z, with its handle near the top or the bottom.
  _doors(g, { x0, w, y0, y1, z, count, open, low }) {
    const lw = w / count;
    for (let i = 0; i < count; i++) {
      const right = count === 2 && i === 1, sign = right ? -1 : 1;
      const pivot = new THREE.Group();
      pivot.position.set(right ? x0 + w : x0, 0, z);
      const span = (a, b) => (right ? [-b, -a] : [a, b]);
      this._box(pivot, this.mat.oakV, span(0.06, lw - 0.06), [y0 + 0.06, y1 - 0.06], [0, T]).userData.front = true;
      const hy = low ? [y0 + 1.8, y0 + 6.8] : [y1 - 8, y1 - 2], hx = span(lw - 2.2, lw - 1.7);
      this._box(pivot, this.mat.black, hx, hy, [T + 0.35, T + 0.85]);
      for (const y of [hy[0] + 0.4, hy[1] - 0.9]) this._box(pivot, this.mat.black, hx, [y, y + 0.5], [T, T + 0.4]);
      pivot.userData.swing = -sign;
      pivot.rotation.y = open ? -sign * this._wide : 0;
      g.add(pivot);
    }
  }

  // A stacker on top of a cabinet (its group `g`), against the wall.
  _stacker(g, w, s, doorsOpen) {
    const { oakV, oakH } = this.mat, y0 = H, y1 = H + s.h;
    this._box(g, oakV, [0, T], [y0, y1], [0, s.d]);
    this._box(g, oakV, [w - T, w], [y0, y1], [0, s.d]);
    this._box(g, oakH, [T, w - T], [y0, y0 + T], [0, s.d]);
    this._box(g, oakH, [T, w - T], [y1 - T, y1], [0, s.d]);
    this._box(g, oakV, [T, w - T], [y0 + T, y1 - T], [0, T]);
    this._doors(g, { x0: 0, w, y0, y1, z: s.d, count: s.doors, open: doorsOpen, low: true });
  }

  // The island, built along +x with its front facing +z, then turned about its middle.
  _island(design, doorsOpen) {
    const { units, two, rot } = design.island, { oakV, oakH, black, counter } = this.mat;
    const L = islandLength(units), D = islandDepth(two), b = islandBox(design);
    const g = new THREE.Group(), body = new THREE.Group();
    body.position.set(-L / 2, 0, -D / 2);
    g.add(body);
    for (const x of [0, L - T]) this._box(body, oakV, [x, x + T], [0, ISLAND_H], [0, D]);
    if (!two) this._box(body, oakH, [T, L - T], [0, ISLAND_H], [0, T]);
    const top = this._box(body, counter, [-1, L + 1], [ISLAND_H, ISLAND_TOP], [-1, D + 1]);
    top.userData.soft = true;
    // one row of cabinets, its back at z = 0 and its boxes 23.75" deep
    const row = (key) => {
      const r = new THREE.Group(), d = two ? D / 2 - T : D - 2 * T;
      let x = T;
      for (const u of key === "back" ? [...units].reverse() : units) {
        const st = islandStyle[u[key]], w = u.w;
        this._box(r, oakV, [x, x + T], [TOE, ISLAND_H], [0, d]);
        this._box(r, oakV, [x + w - T, x + w], [TOE, ISLAND_H], [0, d]);
        this._box(r, oakH, [x + T, x + w - T], [TOE, TOE + T], [0, d]);
        this._box(r, oakH, [x + T, x + w - T], [ISLAND_H - T, ISLAND_H], [0, d]);
        this._box(r, oakV, [x + T, x + w - T], [TOE + T, ISLAND_H - T], [0, T]);
        this._box(r, oakH, [x, x + w], [0, TOE], [d - 3 - T, d - 3]);
        if (st.shelves) this._box(r, oakH, [x + T, x + w - T], [TOE + 12, TOE + 12 + T], [T, d - 1]);
        let y = ISLAND_H;
        for (const h of st.fronts) {
          this._box(r, this._real ? oakV : oakH, [x + 0.06, x + w - 0.06], [y - h + 0.06, y - 0.06], [d, d + T]).userData.front = true;
          const l = Math.min(12, w * 0.45), yc = y - h / 2, mid = x + w / 2;
          this._box(r, black, [mid - l / 2, mid + l / 2], [yc - 0.25, yc + 0.25], [d + T + 0.35, d + T + 0.85]);
          for (const e of [mid - l / 2 + 0.5, mid + l / 2 - 1]) this._box(r, black, [e, e + 0.5], [yc - 0.25, yc + 0.25], [d + T, d + T + 0.4]);
          y -= h;
        }
        if (st.door) this._doors(r, { x0: x, w, y0: TOE, y1: y, z: d, count: islandDoors(w), open: doorsOpen, low: false });
        x += w;
      }
      return r;
    };
    const front = row("front");
    front.position.z = two ? D / 2 : T;
    body.add(front);
    if (two) {
      const back = row("back");
      back.rotation.y = Math.PI;
      back.position.set(L, 0, D / 2);
      body.add(back);
    }
    g.rotation.y = (rot * Math.PI) / 2;
    g.position.set((b.x[0] + b.x[1]) / 2, 0, (b.z[0] + b.z[1]) / 2);
    return g;
  }

  // L-shaped easy-reach corner. Built for the back-left corner; `mirrorAt` mirrors it to x = mirrorAt - x.
  // Crown along a module's front, turning back along any open side. `p` is from crownPlan.
  _crown(g, id, { y = H, w, d, lo, hi, cutLo = 0, cutHi = 0 }) {
    const add = (geo, x, z, ry) => {
      const m = new THREE.Mesh(geo, this.mat.oakH);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    const front = d + T;
    if (w - cutLo - cutHi > 0.5) add(crownGeo(id, w - cutLo - cutHi, lo > 0 && !cutLo ? 1 : 0, hi > 0 && !cutHi ? 1 : 0), cutLo, front, 0);
    // a return runs from where the side opens up to the front, mitered at the front
    const from = (open) => (open >= d - 0.01 ? 0 : d - open + T);
    if (lo > 0) add(crownGeo(id, front - from(lo), 0, 1, "b"), 0, from(lo), -Math.PI / 2);
    if (hi > 0) add(crownGeo(id, front - from(hi), 1, 0, "a"), w, front, Math.PI / 2);
  }

  // Crown across the two open faces of an L corner unit (built for the back-left corner),
  // turning back along either end that has no cabinet beside it. `p` is from crownPlan.
  _cornerCrown(g, id, corner, mirrorAt, p = { a: 0, b: 0 }) {
    const spec = cornerByCode[corner.code];
    const S = spec.size, d = DEPTHS[spec.depth].inches;
    const back = -CROWNS[id].pts.reduce((a, [o]) => Math.min(a, o), 0);
    const len = S - d - T + back, front = d + T;
    const grp = new THREE.Group();
    const add = (geo, x, z, ry) => {
      const m = new THREE.Mesh(geo, this.mat.oakH);
      m.position.set(x, H, z);
      m.rotation.y = ry;
      m.castShadow = m.receiveShadow = true;
      grp.add(m);
    };
    const from = (open) => (open >= d - 0.01 ? 0 : d - open + T);
    add(crownGeo(id, len, 0, p.a > 0 ? 1 : 0), front - back, front, 0);           // along x, facing +z
    add(crownGeo(id, len, p.b > 0 ? 1 : 0, 0, "b"), front, S, Math.PI / 2);       // along z, facing +x
    if (p.a > 0) add(crownGeo(id, front - from(p.a), 1, 0, "a"), S, front, Math.PI / 2); // return on the end at x = S
    if (p.b > 0) add(crownGeo(id, front - from(p.b), 0, 1, "b"), from(p.b), S, 0);       // return on the end at z = S
    if (mirrorAt != null) { grp.scale.x = -1; grp.position.x = mirrorAt; }
    g.add(grp);
  }

  // Folded clothes and bags along both legs of a corner cabinet's shelves.
  _cornerShelves(g, look, S, d, mirrorAt, rnd) {
    const shelves = [...(look.shelves || [])].sort((a, b) => a - b), tops = [TOE + T, ...shelves.map((y) => y + T / 2)], ceilings = [...shelves.map((y) => y - T / 2), H - T];
    const w = S - d + T, along = new THREE.Group(), across = new THREE.Group(); // the leg on the back wall, and the one on the side wall
    along.position.set(mirrorAt == null ? d - T : mirrorAt - S, 0, 0);
    across.position.set(mirrorAt ?? 0, 0, mirrorAt == null ? S : d - T);
    across.rotation.y = mirrorAt == null ? Math.PI / 2 : -Math.PI / 2;
    g.add(along, across);
    const itemD = Math.min(d - 3, 12), z1 = d - 1.2, z0 = z1 - itemD;
    const use = tops.map((top, i) => ({ top, gap: ceilings[i] - top })).filter(({ top, gap }) => gap >= 7 && !(look.rods || []).some((r) => r > top && r <= top + gap + 1));
    for (const leg of [along, across]) use.forEach(({ top, gap }, i) => this._fill(leg, { kind: "shelf", w, z0, z1, top, gap, rank: i, of: use.length, glass: false, low: top < 12, seed: Math.floor(rnd() * 1e9) }, [T + 0.5, w - T - 0.5], [top, top + Math.min(gap - 1.5, 8)], [z0, z1]));
  }
  _corner(corner, mirrorAt, doorsOpen, seed) { // `seed`: which clothes hang and lie in it
    const g = new THREE.Group();
    const spec = cornerByCode[corner.code];
    const S = spec.size, d = DEPTHS[spec.depth].inches;
    const look = cornerInfo(corner).look;
    const { oakV, oakH } = this.mat;
    const mx = (r) => (mirrorAt == null ? r : [mirrorAt - r[1], mirrorAt - r[0]]);
    const box = (m, x, y, z) => this._box(g, m, mx(x), y, z);
    const rnd = mulberry(seed);

    box(oakV, [0, S], [0, H], [0, T]);
    box(oakV, [0, T], [0, H], [T, S]);
    box(oakV, [S - T, S], [0, H], [T, d]);
    box(oakV, [T, d], [0, H], [S - T, S]);
    const slab = (y0, y1, m = oakH) => {
      box(m, [T, S - T], [y0, y1], [T, d]);
      box(m, [T, d], [y0, y1], [d, S - T]);
    };
    slab(TOE, TOE + T);
    slab(H - T, H);
    box(oakH, [d, S - T], [0, TOE], [d - T, d]);
    box(oakH, [d - T, d], [0, TOE], [d, S - T]);
    for (const y of look.shelves || []) slab(y - T / 2, y + T / 2);
    const shelves = look.shelves || [];
    for (const y of look.rods || []) {
      const c = Math.min(d / 2, 11);
      const below = Math.max(TOE + T, ...shelves.filter((s) => s < y - 1));
      const rodX = mx([c, S - T]);
      this._rod(g, "x", rodX[0], rodX[1], y, c);
      this._rod(g, "z", c, S - T, y, mirrorAt == null ? c : mirrorAt - c);
      const span = Math.min(d - 3, 16);
      const gx = mx([d + 1, S - T]);
      this._garments(g, "x", gx[0], gx[1], y, c, span, y - below, rnd);
      this._garments(g, "z", d + 1, S - T, y, mirrorAt == null ? c : mirrorAt - c, span, y - below, rnd);
    }
    if (this._real && this.decor) this._cornerShelves(g, look, S, d, mirrorAt, rnd);
    if (look.doors) { // one on each leg, hinged at the far ends: they meet in the corner, so they open right back to clear each other
      const back = 2.7 / this._wide, way = mirrorAt == null ? 1 : -1, L = S - d, tall = [TOE + 0.06, H - 0.06], span = (a, b) => (way > 0 ? [-b, -a] : [a, b]);
      const leaf = (x, z, swing) => { const p = new THREE.Group(); p.position.set(mx([x, x])[0], 0, z); p.userData.swing = swing * back; p.rotation.y = doorsOpen ? swing * back * this._wide : 0; g.add(p); return p; };
      const a = leaf(S, d, way), b = leaf(d, S, -way);
      this._box(a, oakV, span(0.06, L), tall, [0, T]).userData.front = true;
      this._box(b, oakV, way > 0 ? [0, T] : [-T, 0], tall, [-(L - T), -0.06]).userData.front = true;
      this._box(a, this.mat.black, span(L - 2.2, L - 1.7), [38, 50], [T + 0.35, T + 0.85]);
      for (const y of [38.5, 49]) this._box(a, this.mat.black, span(L - 2.2, L - 1.7), [y, y + 0.5], [T, T + 0.4]);
    }
    return g;
  }

  // A see-through red box and a warning tag over a cabinet that overlaps something, or has an interior Artisan can't make.
  _clashMark(group, word = "Overlaps") {
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group).expandByScalar(0.3);
    if (this._real) {
      this.marks.add("clash", group);
      const tag = this._label(word, new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 4, (box.min.z + box.max.z) / 2), "clash");
      tag.userData.of = group; // it comes and goes with its cabinet (_cutaway)
      this.root.add(tag);
      return;
    }
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), this.mat.clash);
    m.position.copy(c);
    m.renderOrder = 5;
    m.userData.mark = true;
    m.raycast = () => {}; // clicks go to the cabinet underneath
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), this.mat.clashLine);
    edges.raycast = () => {};
    m.add(edges);
    this.root.add(m);
    const tag = this._label(`⚠ ${word}`, new THREE.Vector3(c.x, box.max.y + 4, c.z), "clash");
    this.root.add(tag);
  }

  _outline(group) {
    if (this._real) return this.marks.add("pick", group);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    box.expandByScalar(0.6);
    const helper = new THREE.Box3Helper(box, "#e5322d");
    this.root.add(helper);
  }
}
