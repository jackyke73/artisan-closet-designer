// The 3D half of the "turn it" viewer (spin.js): one closet from the Artisan GLB library on a plain
// ground, turned by dragging, with doors, drawers and hamper that open. The files in models/ are the
// library's own models without the wood picture inside each one (they all share img/3d/slab-oak.jpg)
// and with smaller number types, so a closet is 80 to 460 KB and loads only when it is opened.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { IN, dress } from "./library3d.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FOV = 26;

// host: the box the canvas fills. area(): the part of it that is free for the closet, as fractions
// { x, y, w, h } (the words take the rest).
export function spinner(host, area) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  host.appendChild(canvas);

  // the same light as the pictures on the cards (stills.js)
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight("#fffaf2", "#b8a993", 0.55));
  const sun = new THREE.DirectionalLight("#fff3e0", 2.1);
  sun.position.set(-70, 250, 120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  sun.shadow.radius = 16;
  sun.shadow.blurSamples = 25;
  Object.assign(sun.shadow.camera, { left: -110, right: 110, bottom: -110, top: 110, near: 10, far: 600 });
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 48), new THREE.ShadowMaterial({ opacity: 0.15 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const pivot = new THREE.Group();
  scene.add(pivot);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 3000);

  const wood = new THREE.TextureLoader().loadAsync(new URL("../img/3d/slab-oak.jpg", import.meta.url).href).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false; // the way GLB files expect their pictures
    t.anisotropy = 8;
    return t;
  });

  const loader = new GLTFLoader();
  const cache = new Map();
  const load = (id, seed) => {
    if (!cache.has(id)) {
      const job = Promise.all([loader.loadAsync(new URL(`../models/${id}.glb`, import.meta.url).href), wood]).then(([gltf, tex]) => {
        const g = new THREE.Group();
        gltf.scene.scale.setScalar(IN);
        g.add(gltf.scene);
        g.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          if (o.isMesh && o.material.userData.swatch && !o.material.map) { o.material.map = tex; o.material.needsUpdate = true; }
        });
        dress(g, { open: true, seed });
        g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = true; } });
        // every clip (doors, drawers, hamper), driven by hand from 0 (shut) to 1 (open)
        const mixer = new THREE.AnimationMixer(gltf.scene);
        const clips = gltf.animations.map((clip) => { const a = mixer.clipAction(clip); a.play(); a.paused = true; return { a, clip, drawers: /drawer/i.test(clip.name) }; });
        const both = clips.length > 1;
        const pose = (t) => {
          // doors first, the drawers under them a moment later
          for (const { a, clip, drawers } of clips) a.time = ease(both ? clamp(drawers ? (t - 0.3) / 0.7 : t / 0.7, 0, 1) : t) * (clip.duration - 1e-4);
          mixer.update(0);
        };
        const shut = new THREE.Box3().setFromObject(g);
        pose(1); g.updateMatrixWorld(true);
        const wide = new THREE.Box3().setFromObject(g).union(shut);
        pose(0);
        const c = shut.getCenter(new THREE.Vector3());
        g.position.set(-c.x, -shut.min.y, -c.z);
        const reach = Math.max(...[wide.min.x, wide.max.x].flatMap((x) => [wide.min.z, wide.max.z].map((z) => Math.hypot(x - c.x, z - c.z))));
        // an L-shaped corner is looked at along its diagonal
        return { g, pose, uv: gltf.asset.extras?.uv || 1, tex, tall: shut.max.y - shut.min.y, reach, face: /-er-/.test(id) ? -0.78 : 0.45 };
      });
      job.catch(() => cache.delete(id)); // a failed download can be tried again
      cache.set(id, job);
    }
    return cache.get(id);
  };

  let now = null;                     // the closet on show
  let turn = 0, turnTo = 0, tip = 0.13, tipTo = 0.13, near = 1, nearTo = 1;
  let open = 0, openTo = 0, came = 0, touched = false, running = false, last = 0, dirty = true;

  const place = () => {
    const W = host.clientWidth, H = host.clientHeight;
    if (!W || !H || !now) return;
    if (canvas.width !== Math.floor(W * renderer.getPixelRatio()) || canvas.height !== Math.floor(H * renderer.getPixelRatio())) renderer.setSize(W, H);
    const a = area(), t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const dist = (Math.max((now.tall * 0.58) / (t * a.h), (now.reach * 0.98) / (t * (W / H) * a.w)) + now.reach * 0.5) / near;
    const y = now.tall * 0.49;
    camera.aspect = W / H;
    camera.position.set(0, y + Math.sin(tip) * dist, Math.cos(tip) * dist);
    camera.lookAt(0, y, 0);
    camera.setViewOffset(W, H, (0.5 - (a.x + a.w / 2)) * W, (0.5 - (a.y + a.h / 2)) * H, W, H);
  };

  const tick = (t) => {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (!now) return;
    // it comes in with one slow turn, then sways until somebody takes hold of it
    const age = came ? (t - came) / 1500 : 1;
    const enter = calm || age >= 1 ? 1 : 1 - (1 - age) ** 4;
    const sway = calm || touched || age < 1 ? 0 : Math.sin((t - came - 1500) / 2600) * 0.38;
    const k = 1 - Math.exp(-dt * 10);
    const before = [turn, tip, near, open];
    turn += (turnTo + sway - turn) * (sway ? 1 - Math.exp(-dt * 3) : k);
    tip += (tipTo - tip) * k;
    near += (nearTo - near) * k;
    open = calm ? openTo : clamp(open + Math.sign(openTo - open) * Math.min(Math.abs(openTo - open), dt / 1.5), 0, 1);
    const moved = [turn, tip, near, open].some((v, i) => Math.abs(v - before[i]) > 1e-5);
    if (!moved && enter === 1 && !dirty) return; // nothing changed: rest
    if (open !== before[3] || dirty) now.pose(open);
    pivot.rotation.y = now.face + turn + (1 - enter) * 4.2;
    pivot.scale.setScalar(0.9 + 0.1 * enter);
    place();
    renderer.render(scene, camera);
    dirty = false;
  };
  new ResizeObserver(() => { dirty = true; }).observe(host);

  // ---- turning by hand: drag (it keeps a little of the speed), wheel or two fingers to come closer --
  const fingers = new Map();
  let speed = 0, travel = 0, gap = 0;
  const hold = () => { if (!touched) { turnTo = turn; touched = true; } };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    hold();
    travel = fingers.size > 1 ? 99 : 0;
    speed = 0; gap = 0;
    host.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 2) {
      const [a, b] = [...fingers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (gap) nearTo = clamp((nearTo * d) / gap, 1, 2.4);
      gap = d;
      return;
    }
    travel += Math.abs(dx) + Math.abs(dy);
    turnTo += dx * 0.009;
    tipTo = clamp(tipTo + dy * 0.004, -0.02, 0.75);
    speed = speed * 0.6 + dx * 0.009 * 0.4;
  });
  const drop = (e) => {
    if (!fingers.delete(e.pointerId)) return;
    gap = 0;
    if (fingers.size) return;
    host.classList.remove("dragging");
    if (e.type === "pointerup" && travel < 6) host.dispatchEvent(new CustomEvent("tap")); // a click, not a drag
    else if (!calm) turnTo += clamp(speed * 9, -1.6, 1.6);
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); nearTo = clamp(nearTo * Math.exp(-e.deltaY * 0.0012), 1, 2.4); }, { passive: false });

  return {
    // Bring a closet in. Resolves once it is on screen.
    async show(id, seed, still = () => true) {
      const next = await load(id, seed);
      if (!still()) return false; // another closet was asked for meanwhile
      pivot.clear();
      pivot.add(next.g);
      next.tex.repeat.setScalar(next.uv);
      now = next;
      turn = turnTo = 0; tip = tipTo = 0.13; near = nearTo = 1; open = openTo = 0;
      touched = false; came = performance.now(); dirty = true;
      return true;
    },
    warm: (id, seed) => { load(id, seed).catch(() => {}); },
    hide() { pivot.clear(); now = null; renderer.clear(); },
    open(on) { openTo = on ? 1 : 0; },
    nudge(by) { hold(); turnTo += by; },
    run(on) {
      if (on === running) return;
      running = on;
      if (on) { last = performance.now(); dirty = true; requestAnimationFrame(tick); }
    },
  };
}
