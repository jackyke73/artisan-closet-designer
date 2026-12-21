// Live 3D on the landing page: the designer's own 3D view (js/scene.js) showing the same closets the
// page draws, so what turns here is exactly what the designer builds. The scroll turns the camera;
// with a mouse the reader can also drag to turn it. landing.js loads this file on the side: if
// three.js or WebGL can't start, the pictures already on the page stay where they are.
import * as THREE from "three";
import { ClosetScene } from "./scene.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const mouse = matchMedia("(pointer: fine)").matches;
const UP = new THREE.Vector3(0, 1, 0);

// The designer lets you click and drag cabinets. Here a press anywhere should turn the view,
// so the cabinets are built without the marks that make them pickable.
function unpick(scene) {
  scene.root.traverse((o) => { if (o.userData.pick) delete o.userData.pick; });
}

class LiveView {
  constructor(figure, host, design, look) {
    this.figure = figure;
    this.host = host;
    this.design = design;
    this.look = { ...look };
    this.byHand = false;
    const s = (this.scene = new ClosetScene(host));
    s.fitMargin = 1.12; // no tool bars over this picture, so the closet can fill more of it
    s.controls.enableZoom = false; // the wheel scrolls the page
    s.controls.enablePan = false;
    if (mouse) s.controls.addEventListener("start", () => { this.byHand = true; });
    else {
      // on a phone a swipe over the picture scrolls the page; the scroll turns the closet
      s.controls.enabled = false;
      s.renderer.domElement.style.touchAction = "pan-y";
    }
    this._build();
    // the picture changed shape: fit the closet again, then keep turning from there
    new ResizeObserver(() => this._fit()).observe(host);
    // off screen: nothing to draw (the designer's loop skips a view with no width)
    new IntersectionObserver(([e]) => { host.style.display = e.isIntersecting ? "" : "none"; }, { rootMargin: "200px 0px" }).observe(figure);
    figure.classList.add("live");
  }

  _build() {
    this.scene.update(this.design, this.look);
    unpick(this.scene);
    this._fit();
  }

  _fit() {
    if (!this.host.clientWidth) return;
    const s = this.scene;
    s.setView("overview", { instant: true });
    this.target = s.controls.target.clone();
    this.offset = s.camera.position.clone().sub(this.target);
    this.angle = null; // place the camera again on the next turn
  }

  // Change what is built (sketch lines, doors open). The old picture fades out over the new one.
  set(look) {
    if (Object.keys(look).every((k) => this.look[k] === look[k])) return;
    Object.assign(this.look, look);
    if (!this.host.clientWidth || calm) { this._build(); return; }
    const was = new Image();
    was.className = "live-was";
    was.alt = "";
    was.src = this.scene.renderer.domElement.toDataURL("image/jpeg", 0.85);
    this.host.appendChild(was);
    this._build();
    requestAnimationFrame(() => requestAnimationFrame(() => was.classList.add("gone")));
    setTimeout(() => was.remove(), 700);
  }

  // Put the camera at `angle` radians around the closet (0: the designer's opening view), `pull` times as far.
  turn(angle, pull = 1) {
    if (!this.offset) return;
    const out = this.byHand && this._onScreen(); // the reader has the view; it goes back to the scroll once off screen
    if (!out && this.byHand) { this.byHand = false; this.angle = null; }
    if (out || (this.angle === angle && this.pull === pull)) return;
    this.angle = angle; this.pull = pull;
    const s = this.scene;
    s.tween = null;
    s.camera.position.copy(this.target).add(this.offset.clone().applyAxisAngle(UP, angle).multiplyScalar(pull));
    s.controls.target.copy(this.target);
  }

  _onScreen() {
    const r = this.figure.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight;
  }
}

// One view per picture: { figure, host, design, look }. A view that fails to start is left out.
export function mount(specs) {
  const out = {};
  for (const [name, sp] of Object.entries(specs)) {
    if (!sp?.design || !sp.host) continue;
    try { out[name] = new LiveView(sp.figure, sp.host, sp.design, sp.look || {}); }
    catch (e) { console.warn(`3D view "${name}" could not start; the picture stays.`, e); }
  }
  return out;
}
