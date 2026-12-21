// The features page's 3D showcase: one Artisan closet floating in a warm studio, turning slowly.
// Every few seconds it spins away and comes back as another module set, and the page's colors and
// words change with it. The closets are built by the designer's own 3D view (js/scene.js), so what
// turns here is exactly what the designer sells, in Slab Oak. closets.js loads this file on the side: if three.js
// or WebGL can't start, the photo already in the showcase stays.
import * as THREE from "three";
import { ClosetScene } from "./scene.js";
import { defaultDesign } from "./design.js";
import { TOE } from "./catalog.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const SWAP_MS = 1500;   // the spin from one closet to the next
const HOLD_MS = 5000;   // how long each closet stays

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// A reach-in wall holding exactly these modules (no fillers: the wall is as wide as they are).
function closetOf(modules) {
  const d = defaultDesign();
  d.walls.back = { width: modules.reduce((s, m) => s + m.w, 0), modules: modules.map((m) => ({ depth: "S", hinge: "L", ...m })) };
  d.room = { ...d.room, decor: true };
  return d;
}

// The pictures on the page are Artisan's Slab Oak from the catalog swatch (img/3d/slab-oak.jpg).
// The live closets wear the same wood, so the turning closet matches the pictures beside it.
const slab = new THREE.TextureLoader().load(new URL("../img/3d/slab-oak.jpg", import.meta.url).href);
slab.colorSpace = THREE.SRGBColorSpace;
slab.anisotropy = 8;
slab.wrapS = slab.wrapT = THREE.RepeatWrapping;
function wearSlabOak(s) {
  for (const key of ["oakV", "oakH"]) {
    const m = s.mat[key];
    if (m.map === slab) continue;
    m.map = slab;
    m.color.set("#ffffff");
    m.roughness = 0.53;
    m.needsUpdate = true;
  }
}

// The designer stretches its wood once over each face, which squashes a photo of real grain. Here
// the swatch is laid on at real size instead (28" across, 96" along the grain, as in the GLB
// library), by where each face sits in the closet. Grain runs up and down on gables, backs, doors
// and drawer fronts (the owner asked for vertical grain on drawers), and lengthwise on shelves,
// tops, bottoms and the toe kick. Stacked drawers and doors share one run of grain.
const ACROSS = 28, ALONG = 96;
function slabGrain(s) {
  s.root.updateMatrixWorld(true);
  const toRoot = s.root.matrixWorld.clone().invert();
  const oak = new Set([s.mat.oakV, s.mat.oakH]);
  const uses = new Map();
  s.root.traverse((o) => { if (o.isMesh && oak.has(o.material)) uses.set(o.geometry, (uses.get(o.geometry) || 0) + 1); });
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const box = new THREE.Box3(), size = new THREE.Vector3();
  s.root.traverse((o) => {
    if (!o.isMesh || !oak.has(o.material)) return;
    if (uses.get(o.geometry) > 1) o.geometry = o.geometry.clone(); // never re-grain a shared shape
    const { position: pos, normal: nor } = o.geometry.attributes;
    if (!pos || !nor) return;
    let uv = o.geometry.attributes.uv;
    if (!uv) { uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2); o.geometry.setAttribute("uv", uv); }
    m.multiplyMatrices(toRoot, o.matrixWorld);
    nm.getNormalMatrix(m);
    box.setFromBufferAttribute(pos).applyMatrix4(m).getSize(size);
    const flat = size.y < Math.min(size.x, size.z) || box.max.y <= TOE + 0.01;
    const longX = size.x >= size.z;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm);
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      const facesUp = ay >= ax && ay >= az;
      let u, v; // u across the grain, v along it
      if (flat) {
        v = longX ? p.x : p.z;
        u = facesUp ? (longX ? p.z : p.x) : p.y;
      } else if (facesUp) {
        v = longX ? p.x : p.z;
        u = longX ? p.z : p.x;
      } else {
        v = p.y;
        u = az >= ax ? p.x : p.z;
      }
      uv.setXY(i, u / ACROSS, v / ALONG);
    }
    uv.needsUpdate = true;
  });
}

// A studio around the designer's 3D view: the room goes, the closet stands on a soft shadow in
// front of a plain color, and the camera stays in front of it.
function studio(stage) {
  const s = new ClosetScene(stage);
  s.controls.enabled = false; // the page turns the closet itself; the camera stays put
  s.renderer.domElement.style.touchAction = "pan-y"; // a sideways swipe turns it, an up-down swipe scrolls
  s.renderer.shadowMap.type = THREE.VSMShadowMap;
  s.scene.remove(s.root);
  const pivot = new THREE.Group();
  pivot.add(s.root);
  s.scene.add(pivot);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(220, 64), new THREE.ShadowMaterial({ opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  s.scene.add(ground);
  let size = new THREE.Vector3();

  // Build a closet and keep only its cabinets (the room is everything not marked as a cabinet).
  // Returns the cabinets left to right, so a page can show them one at a time.
  const build = (design, look) => {
    s.update(design, look);
    wearSlabOak(s);
    const cabinets = [];
    for (const o of [...s.root.children]) {
      if (!o.userData.pick) { s.root.remove(o); continue; }
      cabinets[o.userData.pick.index] = o;
    }
    s.root.traverse((o) => { delete o.userData.pick; if (o.isMesh) o.castShadow = true; });
    slabGrain(s);
    // measured standing still: not turned, not shrunk, not moved by the last closet's centring
    pivot.updateMatrix();
    const held = pivot.matrix.clone();
    pivot.position.set(0, 0, 0); pivot.rotation.set(0, 0, 0); pivot.scale.setScalar(1); s.root.position.set(0, 0, 0);
    pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(s.root);
    held.decompose(pivot.position, pivot.quaternion, pivot.scale);
    const c = box.getCenter(new THREE.Vector3());
    size = box.getSize(new THREE.Vector3());
    s.root.position.set(-c.x, -box.min.y, -c.z);
    // studio light from the upper left, its shadow falling back and to the right
    s.sun.position.set(-120, 240, 200);
    s.sun.target.position.set(0, 30, 0);
    const cam = s.sun.shadow.camera;
    cam.left = cam.bottom = -200; cam.right = cam.top = 200; cam.near = 10; cam.far = 800;
    cam.updateProjectionMatrix();
    fit();
    return cabinets.filter(Boolean);
  };

  // framed so the whole closet fits at any turn, with room above and below
  let margin = 1.18;
  let frame = { tall: 96, lookY: 44, room: 1.22 }; // how much height to show, where to aim, and the air around it
  const fit = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    const cam = s.camera;
    const wide = Math.max(size.x, 60) * 1.05;
    const vfov = THREE.MathUtils.degToRad(cam.fov);
    const byH = (frame.tall * 0.5 * frame.room) / Math.tan(vfov / 2);
    const byW = (wide * 0.5 * margin) / (Math.tan(vfov / 2) * (w / h));
    const dist = Math.max(byH, byW);
    const look = new THREE.Vector3(0, frame.lookY, 0);
    cam.position.set(0, frame.lookY + dist * 0.1, dist);
    s.controls.target.copy(look);
    cam.lookAt(look);
  };
  new ResizeObserver(fit).observe(stage);

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; stage.style.visibility = visible ? "" : "hidden"; }, { rootMargin: "100px 0px" }).observe(stage);
  stage.classList.add("live");
  return { s, pivot, build, fit, setMargin: (m) => { margin = m; }, setFrame: (f) => { frame = { ...frame, ...f }; fit(); }, get visible() { return visible; } };
}

// Turn by hand: a drag sideways turns the closet; it settles back when let go.
function handTurn(stage, canvas, onDrop) {
  const t = { hand: 0, drag: null };
  canvas.addEventListener("pointerdown", (e) => {
    t.drag = { x: e.clientX, hand: t.hand, id: e.pointerId };
    canvas.setPointerCapture(e.pointerId);
    stage.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (t.drag?.id === e.pointerId) t.hand = Math.max(-1.1, Math.min(1.1, t.drag.hand + (e.clientX - t.drag.x) * 0.008));
  });
  const drop = (e) => {
    if (t.drag?.id !== e.pointerId) return;
    t.drag = null;
    stage.classList.remove("dragging");
    onDrop?.();
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  t.settle = () => { if (!t.drag) t.hand *= 0.985; };
  return t;
}

export function mount({ stage, slides, onSlide }) {
  const designs = slides.map((s) => closetOf(s.modules));
  const st = studio(stage);
  const { s, pivot } = st;
  const bg = new THREE.Color(slides[0].bg);
  const bgTo = new THREE.Color(slides[0].bg);

  // It floats: lifted off the floor, tipped a little, turning about its middle, with its shadow
  // on the floor below.
  const LIFT = 20, MID = 45;
  st.setFrame({ tall: 96 + LIFT + 8, lookY: (96 + LIFT) / 2 + 4, room: 1.24 });
  s.sun.shadow.radius = 14;
  s.sun.shadow.blurSamples = 20;
  const build = (k) => {
    st.build(designs[k], { doorsOpen: !!slides[k].open });
    s.root.position.y -= MID; // turn and tip about the middle, not the toe kick
    s.sun.position.set(-40, 320, 110); // nearly overhead, so the shadow lands under it
    s.sun.target.position.set(0, 0, 0);
  };

  let i = 0;
  build(0);

  // turning: a slow sway by itself, a drag to turn it by hand, and a spin between closets
  let base = -0.35, spin = 0, swapAt = 0, swapping = false, next = 0;
  let paused = calm, shownAt = performance.now();
  const turn = handTurn(stage, s.renderer.domElement, () => { shownAt = performance.now(); }); // a full stay after letting go

  const go = (to) => {
    if (swapping || to === i) return;
    next = (to + slides.length) % slides.length;
    if (calm) { i = next; build(i); bgTo.set(slides[i].bg); bg.copy(bgTo); onSlide(i); shownAt = performance.now(); return; }
    swapping = true;
    swapAt = performance.now();
    onSlide(next);
    bgTo.set(slides[next].bg);
  };

  const t0 = performance.now();
  const tick = (now) => {
    requestAnimationFrame(tick);
    if (!st.visible) return;
    if (swapping) {
      // half a turn out and half a turn in: the new closet is built while the old one is edge-on
      const p = Math.min(1, (now - swapAt) / SWAP_MS);
      const e = ease(p);
      if (e >= 0.5 && i !== next) { i = next; build(i); }
      spin = e < 0.5 ? e * Math.PI : (e - 1) * Math.PI;
      pivot.scale.setScalar(1 - Math.sin(p * Math.PI) * 0.12);
      if (p >= 1) { swapping = false; spin = 0; pivot.scale.setScalar(1); shownAt = now; }
    } else if (!paused && !turn.drag && now - shownAt > HOLD_MS) go(i + 1);
    turn.settle(); // a hand turn slowly settles back
    const sway = calm ? 0 : Math.sin((now - t0) / 2600) * 0.32;
    pivot.rotation.y = base + sway + turn.hand + spin;
    const t = (now - t0) / 1000;
    pivot.position.y = MID + LIFT + (calm ? 0 : Math.sin(t * 1.1) * 2.2); // a slow bob
    pivot.rotation.z = -0.1 + (calm ? 0 : Math.sin(t * 0.7) * 0.015);
    pivot.rotation.x = 0.04;
    bg.lerp(bgTo, 0.06);
    s.scene.background.copy(bg);
  };
  // the designer sets its own background on every build; the showcase paints over it each frame
  requestAnimationFrame(tick);

  return {
    go,
    next: () => go(i + 1),
    prev: () => go(i - 1),
    pause: (on) => { paused = on; shownAt = performance.now(); },
    get index() { return swapping ? next : i; },
    get progress() { return swapping || paused || turn.drag ? 0 : Math.min(1, (performance.now() - shownAt) / HOLD_MS); },
  };
}

// The scroll scene: a whole wall builds itself as the page scrolls. Each cabinet drops into place
// in turn, the wall turns from one side to the other, and near the end its doors open.
// `progress()` is the scroll position through the pinned section, 0 to 1.
export function mountBuild({ stage, design, progress }) {
  const st = studio(stage);
  const { s, pivot } = st;
  st.setMargin(1.28);
  s.scene.background.set("#f4f1e9"); // the page's ivory behind this scene
  const bgColor = s.scene.background.clone();
  let open = false;
  let cabinets = st.build(design, { doorsOpen: open });
  const turn = handTurn(stage, s.renderer.domElement);
  const n = cabinets.length;

  const tick = () => {
    requestAnimationFrame(tick);
    if (!st.visible) return;
    const p = calm ? 1 : Math.max(0, Math.min(1, progress()));
    const wantOpen = p > 0.8;
    if (wantOpen !== open) { open = wantOpen; cabinets = st.build(design, { doorsOpen: open }); }
    // cabinets drop in one after another between 5% and 62% of the scroll
    cabinets.forEach((g, k) => {
      const t = Math.max(0, Math.min(1, (p - 0.05 - (k / n) * 0.45) / 0.12));
      g.visible = t > 0;
      const e = 1 - (1 - t) ** 3;
      g.position.y = (1 - e) * 70;
      g.scale.setScalar(0.94 + 0.06 * e);
    });
    turn.settle();
    pivot.rotation.y = (calm ? 0 : 0.3 - p * 0.55) + turn.hand;
    s.scene.background.copy(bgColor); // the designer paints its own background on every build
  };
  requestAnimationFrame(tick);
}
