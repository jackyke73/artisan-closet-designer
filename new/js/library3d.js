// What the Artisan GLB library (one model per catalog code) needs before it can be shown: finding
// parts by their catalog names, and the designer's own clothes and shoes (js/decor.js) placed on its
// shelves, rails and shoe tiers. Used for the Slab Oak page's pictures (stills.js), the finished
// room (roomshot.js) and the closets that turn (spin3d.js).
import * as THREE from "three";
import { hangClothes, shelfItems, shoePair } from "./decor.js";
import { T } from "./catalog.js";

export const IN = 39.3701; // the library is in metres; the designer and its props are in inches

// The drawer boxes are birch: the library draws them with the oak's picture and a tint. This one goes with the swatch in
// the color of Artisan's picture of the boards (img/slab/swatch.jpg).
const BIRCH = [1.3, 1.36, 1.3];
// One material of a model in the page's colors: `wood` is the swatch as a texture. The ends of the dovetails are the same
// birch cut across, a little darker.
export function tone(m, wood) {
  if (m.name === "Dovetail marking") m.color.setRGB(0.5, 0.35, 0.21);
  if (!wood) return;
  m.map = wood; m.needsUpdate = true;
  if (m.name === "Birch") m.color.setRGB(...BIRCH);
}

// GLTFLoader renames parts as it loads them: "Left gable" becomes "Left_gable", and a second
// "Hanging rail" becomes "Hanging_rail_1". Look them up the same way.
export const named = (g, ...names) => {
  const want = names.map((n) => new RegExp(`^${THREE.PropertyBinding.sanitizeNodeName(n)}(_\\d+)?$`));
  const out = [];
  g.traverse((o) => { if (want.some((re) => re.test(o.name))) out.push(o); });
  return out;
};
export const boxOf = (o) => new THREE.Box3().setFromObject(o);

// The designer's props, placed on the GLB's own shelves, rails and shoe tiers. The finished room brings
// its own finer `props`, and a `plan`: for each run of shelves, what goes on each one from the bottom up.
export function dress(g, { open, seed, props = { hangClothes, shelfItems, shoePair }, plan }) {
  // a fixed random sequence per picture, so a re-render gives the same closet
  let n = 7;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) % 2147483647;
  const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 4; i++) rnd();
  const solid = named(g, "Leaf").length && !named(g, "Tempered glass").length;
  if (solid && !open) return; // nothing shows behind a closed solid door
  const gables = named(g, "Left gable", "Right gable").map(boxOf);
  const corner = named(g, "L-shaped case").length > 0;
  const dec = new THREE.Group();
  g.add(dec);
  const surfaces = named(g, "Bottom", "L-shaped bottom", "Fixed shelf", "Adjustable shelf", "Fixed corner shelf", "Adjustable corner shelf").map(boxOf);
  const ceilings = [...surfaces.map((b) => b.min.y), ...named(g, "Top", "L-shaped top").map((b) => boxOf(b).min.y)];
  const rails = named(g, "Hanging rail", "Return rail").map((o) => ({ o, b: boxOf(o) }));
  const stack = named(g, "Drawer stack", "Laundry insert").map(boxOf)[0];
  const floorUnder = (y) => Math.max(...surfaces.map((b) => b.max.y).filter((t) => t < y - 1));

  // clothes on every rail
  for (const { b } of rails) {
    const alongX = b.max.x - b.min.x >= b.max.z - b.min.z;
    const y = (b.min.y + b.max.y) / 2;
    const depth = corner ? 15 : gables[0].max.z - gables[0].min.z;
    const span = Math.min(depth - 3, 17);
    if (alongX) {
      props.hangClothes(dec, "x", b.min.x, b.max.x, y, Math.max((b.min.z + b.max.z) / 2, span / 2 + T), span, y - floorUnder(y), rnd);
    } else {
      // in a corner the clothes on the back rail fill the shared square, so the return arm's
      // clothes start past it
      props.hangClothes(dec, "z", Math.max(b.min.z, depth + 1), b.max.z, y, (b.min.x + b.max.x) / 2, span, y - floorUnder(y), rnd);
    }
  }

  // folded things, baskets and bags on open shelves (not on shoe tiers). A shelf run is a frame
  // with its back at z = 0 and the room to fill from x = T to x = w - T.
  const runs = [];
  if (corner) {
    // The library's corners sit with the corner at the origin: one arm runs along +x, the
    // other along +z, each a case depth deep. Fill the part of each arm past the shared square.
    const bb = boxOf(g), arm = 15 - 0.8, end = bb.max.x - 0.8;
    const along = new THREE.Group();
    along.position.set(arm + 0.8 - T, 0, 0.8);
    const back = new THREE.Group();
    back.position.set(0.8, 0, bb.max.z - 0.8 + T);
    back.rotation.y = Math.PI / 2;
    runs.push({ frame: along, w: end - arm - 0.8 + 2 * T, d: arm }, { frame: back, w: bb.max.z - 0.8 - arm - 0.8 + 2 * T, d: arm });
  } else if (gables.length === 2) {
    const x0 = Math.min(gables[0].min.x, gables[1].min.x), x1 = Math.max(gables[0].max.x, gables[1].max.x);
    const frame = new THREE.Group();
    frame.position.set(x0, 0, gables[0].min.z);
    runs.push({ frame, w: x1 - x0, d: gables[0].max.z - gables[0].min.z });
  }
  const shoes = named(g, "Angled shoe rack 1").length > 0;
  const tops = surfaces.map((b) => b.max.y).sort((a, b) => a - b);
  for (const [r, { frame, w, d }] of (shoes ? [] : runs).entries()) {
    dec.add(frame);
    let shelf = 0;
    for (const top of tops) {
      const ceil = Math.min(...ceilings.filter((c) => c > top + 0.5));
      const gap = ceil - top;
      if (!(gap >= 7 && gap < 60)) continue;
      if (stack && top < stack.max.y + (plan ? -1.5 : 1)) continue; // a plan also fills the shelf right above the drawers
      if (rails.some(({ b }) => b.min.y > top && b.max.y <= ceil + 1)) continue;
      const style = gap > 16 && rnd() < 0.45 ? "baskets" : gap > 12 && rnd() < 0.15 ? "bag" : "stacks";
      const itemD = Math.min(d - 3, 12), z1 = d - 1.2;
      // a stack is sometimes left out at random; a picture reads better with every shelf in use
      const had = frame.children.length, wish = plan?.[r]?.[shelf++];
      for (let tries = 0; tries < 4 && frame.children.length === had; tries++) {
        props.shelfItems(frame, { w, z0: z1 - itemD, z1, top, gap, T, rnd, style: tries ? "stacks" : style, plan: wish });
      }
    }
  }

  // shoes on each sloped tier, following its slope
  for (const shelf of named(g, "Sloped shelf")) {
    shelf.geometry.computeBoundingBox();
    const lb = shelf.geometry.boundingBox;
    const tray = new THREE.Group();
    shelf.add(tray);
    tray.position.set((lb.min.x + lb.max.x) / 2, lb.max.y - 0.25 / IN, (lb.min.z + lb.max.z) / 2);
    tray.scale.setScalar(1 / IN / shelf.scale.x);
    const inner = (lb.max.x - lb.min.x) * IN * shelf.scale.x - 1;
    const pairs = Math.floor(inner / 7.4), pitch = inner / Math.max(1, pairs);
    for (let p = 0; p < pairs; p++) if (rnd() > 0.1) props.shoePair(tray, -inner / 2 + pitch * (p + 0.5), rnd);
  }
}
