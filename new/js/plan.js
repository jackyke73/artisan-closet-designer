// Floor plan (top view) as SVG, with closet codes and dimensions.
// Plan coordinates match the 3D view: x runs along the back wall, y (the 3D z)
// comes out from the back wall into the room.
import { DEPTHS, HEIGHT, doorLeaves } from "./catalog.js";
import { fitText, openWords } from "./units.js";
import { activeWalls, wallGeometry, moduleInfo, cornerInfo, cornersOn, cornersAlong, cornerPoint, cornerSpots, roomDepth, isWalk, WALL_NAMES, clashSet, isCustom, shapeWalls, shapeBox, insideCornerAt, cabinetTop, picked } from "./design.js";
import { obstaclePart, islandOn, islandBox, islandGaps } from "./design.js";
import { stackerOf, islandStyle, islandDoors, islandLength, islandDepth, WALKWAY } from "./kitchen.js";

let WALL = 4.5;     // drawn wall thickness, set from the design

const n = (v) => +v.toFixed(2);

function dimH(x0, x1, y, label, cls = "", mid = (x0 + x1) / 2) {
  return `<g class="dim ${cls}"><line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>` +
    `<line x1="${x0}" x2="${x0}" y1="${y - 2.5}" y2="${y + 2.5}"/><line x1="${x1}" x2="${x1}" y1="${y - 2.5}" y2="${y + 2.5}"/>` +
    `<text x="${mid}" y="${y - 1.6}">${label}</text></g>`;
}
function dimV(y0, y1, x, label, cls = "", ym = (y0 + y1) / 2) {
  return `<g class="dim ${cls}"><line x1="${x}" x2="${x}" y1="${y0}" y2="${y1}"/>` +
    `<line x1="${x - 2.5}" x2="${x + 2.5}" y1="${y0}" y2="${y0}"/><line x1="${x - 2.5}" x2="${x + 2.5}" y1="${y1}" y2="${y1}"/>` +
    `<text x="${x - 1.6}" y="${ym}" transform="rotate(-90 ${x - 1.6} ${ym})">${label}</text></g>`;
}

// A column or soffit from above: only the part that is there, as the clash test and the 3D view (obstaclePart).
function obstacleSvg(design, b) {
  const p = obstaclePart(design, b);
  if (!p) return [];
  const [x0, x1] = p.x, [z0, z1] = p.z;
  return [`<rect x="${n(x0)}" y="${n(z0)}" width="${n(x1 - x0)}" height="${n(z1 - z0)}" class="${b.kind === "column" ? "column" : "soffit"}"/>`,
    `<text x="${n((x0 + x1) / 2)}" y="${n((z0 + z1) / 2 + 1)}" class="note">${b.kind === "column" ? "Column" : `Soffit ${b.bottom}"`}</text>`];
}

// One module in its own coordinates: x along the wall (0..w), y out from the wall (0..d).
function moduleShape(m, info, selected, upright = "") {
  const d = DEPTHS[m.depth].inches;
  const w = m.w;
  const look = info.look;
  if (look.filler) return `<rect x="0" y="${d - 0.75}" width="${w}" height="0.75" class="box filler${selected ? " sel" : ""}"/>` +
    `<rect x="0" y="0" width="${w}" height="${d}" class="fillzone"/>`;
  const s = [`<rect x="0" y="0" width="${w}" height="${d}" class="box${selected ? " sel" : ""}"/>`];
  if (look.rods?.length) s.push(`<line x1="1" x2="${w - 1}" y1="${Math.min(d / 2, 11)}" y2="${Math.min(d / 2, 11)}" class="rod"/>`);
  if (look.doors) {
    const leaves = doorLeaves(w, look.drawers) === 1 ? [m.hinge === "R" ? "R" : "L"] : ["L", "R"];
    const lw = w / leaves.length;
    leaves.forEach((side, i) => {
      const hx = side === "L" ? i * lw : (i + 1) * lw;
      const fx = side === "L" ? hx + lw : hx - lw;
      const sweep = side === "L" ? 1 : 0;
      s.push(`<path d="M${hx} ${d} L${hx} ${d + lw} A${lw} ${lw} 0 0 ${sweep} ${fx} ${d}" class="swing"/>`);
    });
  }
  if (look.drawers) s.push(`<line x1="0.6" x2="${w - 0.6}" y1="${d - 1.6}" y2="${d - 1.6}" class="thin"/>`);
  const up = stackerOf(m);
  if (up && up.d < d - 2) s.push(`<line x1="0" x2="${w}" y1="${up.d}" y2="${up.d}" class="stackline"/>`); // a stacker set back from the front
  // upright: a transform that keeps the labels readable on walls drawn upside down
  const size = `${w}" × ${d}"`;
  s.push(`<g${upright}><text x="${w / 2}" y="${d / 2 - 0.6}" class="code"${fitText(info.code, w - 1, 2.8)}>${info.code}</text>`);
  s.push(`<text x="${w / 2}" y="${d / 2 + 3.6}" class="size"${fitText(size, w - 1, 2.4)}>${size}</text>${up ? `<text x="${w / 2}" y="${d / 2 - 4}" class="size"${fitText(`+ ${up.code} on top`, w - 1, 2.4)}>+ ${up.code} on top</text>` : ""}</g>`);
  return s.join("");
}

// The island from above, with its cabinets' codes and the room to walk on each side of it.
function islandPlan(design, selected, clash) {
  if (!islandOn(design)) return "";
  const il = design.island, b = islandBox(design), L = islandLength(il.units), D = islandDepth(il.two);
  const cx = (b.x[0] + b.x[1]) / 2, cz = (b.z[0] + b.z[1]) / 2;
  // a floor point of the island from its own along (0..L) and out (0..D, the front at D); the 3D view turns it the same way
  const cos = [1, 0, -1, 0][il.rot], sin = [0, 1, 0, -1][il.rot];
  const P = (a, o) => [n(cx + (a - L / 2) * cos + (o - D / 2) * sin), n(cz - (a - L / 2) * sin + (o - D / 2) * cos)];
  const quad = (a0, a1, o0, o1, cls) => `<polygon points="${[P(a0, o0), P(a1, o0), P(a1, o1), P(a0, o1)].map((p) => p.join(",")).join(" ")}" class="${cls}"/>`;
  const out = [quad(0, L, 0, D, `box${selected?.island ? " sel" : ""}`)], half = D / 2;
  if (il.two) out.push(quad(0, L, half, half, "thin"));
  for (const [key, o0, o1] of il.two ? [["front", half, D], ["back", half, 0]] : [["front", 0.75, D]]) {
    let a = 0.75;
    for (const u of il.units) {
      const st = islandStyle[u[key]], dir = Math.sign(o1 - o0);
      out.push(quad(a, a + u.w, o0, o1, "thin"), quad(a + 0.5, a + u.w - 0.5, o1 - dir * 0.75, o1 - dir * 0.75, "thin"));
      if (st.door) for (let i = 0, k = islandDoors(u.w); i < k; i++) {
        const lw = u.w / k, h = k === 2 && i ? a + u.w : a + i * lw, f = h === a + u.w ? h - lw : h + lw; // hinge, and the door's free edge when shut
        const [hx, hy] = P(h, o1), [ox, oy] = P(h, o1 + dir * lw), [fx, fy] = P(f, o1);
        const turn = (ox - hx) * (fy - hy) - (oy - hy) * (fx - hx) > 0 ? 1 : 0;
        out.push(`<path d="M${hx} ${hy} L${ox} ${oy} A${n(lw)} ${n(lw)} 0 0 ${turn} ${fx} ${fy}" class="swing"/>`);
      }
      const [tx, ty] = P(a + u.w / 2, (o0 + o1) / 2), room = il.rot % 2 ? Math.abs(o1 - o0) - 2 : u.w - 1, code = st.code(u.w);
      out.push(`<text x="${tx}" y="${n(ty + 0.4)}" class="code"${fitText(code, room, 2.8)}>${code}</text>`);
      a += u.w;
    }
  }
  return `<g class="isl${clash.has("island") ? " clash" : ""}" data-island="1">${out.join("")}</g>`;
}
function islandWalk(design) {
  if (!islandOn(design)) return [];
  const b = islandBox(design), g = islandGaps(design), mx = (b.x[0] + b.x[1]) / 2, mz = (b.z[0] + b.z[1]) / 2, out = [];
  const tight = (v) => `clear${v < WALKWAY ? " tight" : ""}`;
  if (g.left) out.push(dimH(b.x[0] - g.left, b.x[0], mz, `${n(g.left)}"`, tight(g.left)));
  if (g.right) out.push(dimH(b.x[1], b.x[1] + g.right, mz, `${n(g.right)}"`, tight(g.right)));
  if (g.back) out.push(dimV(b.z[0] - g.back, b.z[0], mx, `${n(g.back)}"`, tight(g.back)));
  if (g.front) out.push(dimV(b.z[1], b.z[1] + g.front, mx, `${n(g.front)}"`, tight(g.front)));
  return out;
}

// One cabinet on the plan, drawn with transform t. While cabinets are dragged (`drag`), the spot
// they would land on shows as an outline (red when they can't go there) and the cabinets
// themselves float under the pointer (ghosts, drawn last). `_id` marks a cabinet during a drag so
// the app can slide it smoothly from where it was drawn before.
function cabinet(m, k, i, t, { selected, clash, drag, flip = "" }) {
  const spot = drag?.landing?.wall === k && drag.landing.indices.includes(i);
  const inner = spot
    ? `<g class="spot${drag.ok ? "" : " bad"}" transform="${t}"><rect x="0" y="0" width="${m.w}" height="${DEPTHS[m.depth].inches}"/></g>`
    : `<g class="mod${clash.has(`${k}:${i}`) ? " clash" : ""}${picked(selected, k, i) && selected.indices?.length > 1 ? " grp" : ""}" data-wall="${k}" data-index="${i}" transform="${t}">${moduleShape(m, moduleInfo(m), picked(selected, k, i), flip)}</g>`;
  return m._id ? `<g class="mv" data-id="${m._id}">${inner}</g>` : inner;
}
function ghosts(drag, tf) {
  if (!drag?.ghost || !drag.mods?.length) return "";
  return `<g class="ghost${drag.ok ? "" : " bad"}">${drag.mods.map((m, j) => `<g transform="${tf(drag.ghost.wall, drag.ghost.xs[j], m)}">${moduleShape(m, moduleInfo(m), true)}</g>`).join("")}</g>`;
}

// The corner units, each an L in its corner. The code is written along the leg that runs across the plan.
function cornerUnits(design, selected, clash) {
  const spots = cornerSpots(design);
  return cornersOn(design).map((u) => {
    const { size: S, d } = u, pts = [[0, 0], [S, 0], [S, d], [d, d], [d, S], [0, S]].map(([x, z]) => cornerPoint(u, x, z).map(n).join(",")).join(" ");
    const [tx, ty] = Math.abs(u.a[0]) > 0.5 ? cornerPoint(u, S / 2, d / 2) : cornerPoint(u, d / 2, S / 2);
    const sel = selected?.corner && selected.wall === u.key, movable = spots.some((k) => k !== u.key);
    return `<g class="cnr${movable ? " movable" : ""}" data-corner="${u.key}"><polygon points="${pts}" class="box corner${clash.has(`corner:${u.key}`) ? " clash" : ""}${sel ? " sel" : ""}"/>` +
      `<text x="${+tx.toFixed(3)}" y="${+(ty + 1).toFixed(3)}" class="code">${cornerInfo(u).code}</text></g>`;
  });
}

// A wall drawn as solid pieces with gaps for its windows and doors.
// Returns svg for wall k between u0 and u1 (in the wall's own direction).
function wallWithOpenings(design, k, u0, u1, W, RD) {
  const ops = design.openings.filter((o) => o.wall === k && (isWalk(design) || k === "back")).sort((a, b) => a.at - b.at);
  const out = [];
  const rect = (a, b) => {
    if (b - a < 0.01) return;
    if (k === "back") out.push(`<rect x="${a}" y="${-WALL}" width="${b - a}" height="${WALL}" class="wall"/>`);
    if (k === "front") out.push(`<rect x="${a}" y="${RD}" width="${b - a}" height="${WALL}" class="wall"/>`);
    if (k === "left") out.push(`<rect x="${-WALL}" y="${a}" width="${WALL}" height="${b - a}" class="wall"/>`);
    if (k === "right") out.push(`<rect x="${W}" y="${a}" width="${WALL}" height="${b - a}" class="wall"/>`);
  };
  let u = u0;
  const side = k === "left" || k === "right";
  for (const o of ops) {
    rect(u, Math.max(u, o.at));
    u = Math.max(u, o.at + o.w);
    // position along the wall -> plan coordinates
    const P = (along, off) => (k === "back" ? [along, -off] : k === "front" ? [along, RD + off] : k === "left" ? [-off, along] : [W + off, along]);
    if (o.kind === "window") {
      const [x0, y0] = P(o.at, WALL / 2), [x1, y1] = P(o.at + o.w, WALL / 2);
      const [a0, b0] = P(o.at, 0), [a1, b1] = P(o.at + o.w, WALL);
      out.push(`<rect x="${Math.min(a0, a1)}" y="${Math.min(b0, b1)}" width="${Math.abs(a1 - a0)}" height="${Math.abs(b1 - b0)}" class="winbox"/>`);
      out.push(`<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" class="glass"/>`);
      const [tx, ty] = P(o.at + o.w / 2, k === "back" ? WALL + 4 : k === "front" ? WALL + 7 : WALL + 3.2);
      out.push(`<text x="${tx}" y="${ty}" class="note"${side ? ` transform="rotate(-90 ${tx} ${ty})"` : ""}>Window ${o.w}"${o.sill >= HEIGHT ? "" : `, sill ${o.sill}"`}</text>`);
    } else {
      // swing arc into the room (or out), hinged at the start of the opening
      const inward = o.swing !== "out";
      const r = o.w;
      const sgn = inward ? 1 : -1;
      const face = inward ? 0 : WALL;
      const [hx, hy] = P(o.at, face), [ex, ey] = P(o.at + o.w, face), [lx, ly] = P(o.at, face - sgn * r);
      const sweep = (k === "back" || k === "right") === inward ? 1 : 0;
      out.push(`<line x1="${hx}" y1="${hy}" x2="${lx}" y2="${ly}" class="doorleaf"/>`);
      out.push(`<path d="M${lx} ${ly} A${r} ${r} 0 0 ${sweep} ${ex} ${ey}" class="swing"/>`);
      const [tx, ty] = P(o.at + o.w / 2, k === "front" ? WALL + 7 : k === "back" ? WALL + 4 : WALL + 3.2);
      out.push(`<text x="${tx}" y="${ty}" class="note"${side ? ` transform="rotate(-90 ${tx} ${ty})"` : ""}>${k === "front" ? "Entry " : ""}door ${o.w}"</text>`);
    }
  }
  rect(u, u1);
  return out.join("");
}

// Walking room left between the cabinet runs of a walk-in, for the plan.
function clearances(design, W, RD) {
  if (!isWalk(design)) return [];
  const units = cornersOn(design);
  const runDepth = (k) => {
    if (!activeWalls(design).includes(k)) return 0;
    const ds = design.walls[k].modules.filter((m) => m.style !== "filler").map((m) => DEPTHS[m.depth].inches);
    const c = units.find((u) => u.key === k)?.d || 0;
    return Math.max(0, c, ...ds);
  };
  const L = runDepth("left"), R = runDepth("right"), B = runDepth("back");
  const out = [];
  const tight = (v) => (v < 30 ? " tight" : "");
  if (L || R) {
    const z = B + (RD - B) * 0.55;
    const v = W - L - R;
    out.push(dimH(L, W - R, z, `Walkway ${n(v)}"${v < 30 ? " · tight" : ""}`, `clear${tight(v)}`));
  }
  if (B) {
    const v = RD - B;
    out.push(dimV(B, RD, Math.max(L + 8, W - R - 8), `Clear ${n(v)}"${v < 30 ? " · tight" : ""}`, `clear${tight(v)}`, B + v * (L || R ? 0.25 : 0.5))); // clear of the walkway's line
  }
  return out;
}

// A dimension line from a to b (floor points), with the label turned to read along it.
// `slide`: how far along the line the text is from its middle; `on`: the piece of line that goes on to a text past its end.
function dimAt(a, b, label, cls = "", slide = 0, on = null) {
  const [x0, y0] = a, [x1, y1] = b;
  const len = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = -(y1 - y0) / len * 2.5, ny = (x1 - x0) / len * 2.5;
  let ang = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
  if (ang > 90.5 || ang <= -89.5) ang += 180;
  const mx = (x0 + x1) / 2 + ((x1 - x0) / len) * slide, my = (y0 + y1) / 2 + ((y1 - y0) / len) * slide;
  const off = 1.6;
  // text sits on the side the line was offset to (above it when read)
  const r = (ang * Math.PI) / 180;
  const tx = mx + Math.sin(r) * off, ty = my - Math.cos(r) * off;
  return `<g class="dim ${cls}"><line x1="${n(x0)}" y1="${n(y0)}" x2="${n(x1)}" y2="${n(y1)}"/>` +
    `<line x1="${n(x0 - nx)}" y1="${n(y0 - ny)}" x2="${n(x0 + nx)}" y2="${n(y0 + ny)}"/><line x1="${n(x1 - nx)}" y1="${n(y1 - ny)}" x2="${n(x1 + nx)}" y2="${n(y1 + ny)}"/>` +
    (on ? `<line x1="${n(on[0][0])}" y1="${n(on[0][1])}" x2="${n(on[1][0])}" y2="${n(on[1][1])}"/>` : "") +
    (label ? `<text x="${n(tx)}" y="${n(ty)}" transform="rotate(${n(ang)} ${n(tx)} ${n(ty)})">${label}</text>` : "") + `</g>`;
}

// In a notch (a room with an outside corner) the sizes of two walls are drawn in the same space, and a door that swings out
// takes some of it too. There each text looks for a place along its line that is clear of the walls, the doors, the other
// texts and the lines that cross it: the walls' lengths first, if need be past the end of their line, which is then drawn on
// to them. An open stretch with no such place goes without. `solid`: the boxes no text may cover, as [left, top, right,
// bottom]; `frame`: the drawing's own edges.
function placeTexts(dims, solid, frame) {
  const hit = (p, q, gap) => p[0] < q[2] + gap && q[0] < p[2] + gap && p[1] < q[3] + gap && q[1] < p[3] + gap;
  const lines = dims.map(({ a, b }) => {
    const [x0, x1, y0, y1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])], [tx, ty] = y1 - y0 > x1 - x0 ? [2.5, 0] : [0, 2.5];
    return [[x0, y0, x1, y1], [x0 - tx, y0 - ty, x0 + tx, y0 + ty], [x1 - tx, y1 - ty, x1 + tx, y1 + ty]]; // with its two end marks
  });
  const taken = [];
  const strong = (d) => d.cls.includes("strong");
  const place = (d) => {
    const len = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]) || 1, u = [(d.b[0] - d.a[0]) / len, (d.b[1] - d.a[1]) / len], size = strong(d) ? 3.4 : 3, half = d.label.length * size * 0.27;
    const at = (s) => {
      const x = (d.a[0] + d.b[0]) / 2 + u[0] * s, y = (d.a[1] + d.b[1]) / 2 + u[1] * s;
      return Math.abs(u[0]) > 0.5 ? [x - half, y - 1.6 - size * 0.75, x + half, y - 1.6] : [x + 1.6, y - half, x + 1.6 + size * 0.75, y + half];
    };
    const cost = (s) => {
      const t = at(s);
      let c = Math.abs(s) * 0.2 + Math.max(0, Math.abs(s) + half - len / 2) * 0.3;
      for (const q of taken) if (hit(t, q, 1)) c += 100;
      for (const q of solid) if (hit(t, q, 0.5)) c += 100;
      if (t[0] < frame[0] || t[1] < frame[1] || t[2] > frame[2] || t[3] > frame[3]) c += 100;
      lines.forEach((l, j) => { if (dims[j].k !== d.k) for (const q of l) if (hit(t, q, 0.5)) c += 40; });
      return c;
    };
    const far = strong(d) ? len / 2 + half + 30 : Math.max(0, len / 2 - half - 0.5);
    let best = 0, least = cost(0);
    for (let s = 1; s <= far && least > s * 0.2; s++) for (const q of [s, -s]) { const c = cost(q); if (c < least) [best, least] = [q, c]; }
    if (least >= 40 && d.cls === "muted") d.label = "";
    else taken.push(at(best));
    d.slide = best;
    const over = Math.abs(best) + half - len / 2;
    if (strong(d) && over > 0.5) { const [p, w] = best > 0 ? [d.b, u] : [d.a, [-u[0], -u[1]]]; d.on = [p, [p[0] + w[0] * over, p[1] + w[1] * over]]; }
  };
  for (const first of [true, false]) for (const d of dims) if (strong(d) === first) place(d);
}

// Floor plan of a custom room: the outline's walls (which can be dragged to resize the room),
// windows and doors, cabinets on any wall, and every wall's length.
function customPlan(design, selected, { grid = false, drag = null, paper = false } = {}) {
  WALL = design.wallT || 4.5;
  const ws = shapeWalls(design);
  const tf = (k, s) => { const f = ws.find((w) => w.k === k); return `matrix(${f.u[0]} ${f.u[1]} ${f.n[0]} ${f.n[1]} ${n(f.A[0] + f.u[0] * s)} ${n(f.A[1] + f.u[1] * s)})`; };
  const geo = wallGeometry(design);
  const box = shapeBox(design);
  const clash = clashSet(design);
  const out = [], over = [], dims = [], units = cornersOn(design);
  const P = (f, t, off) => [f.A[0] + f.u[0] * t - f.n[0] * off, f.A[1] + f.u[1] * t - f.n[1] * off]; // off: out of the room
  const quad = (f, t0, t1, o0, o1) => [P(f, t0, o0), P(f, t1, o0), P(f, t1, o1), P(f, t0, o1)].map((p) => p.map(n).join(",")).join(" ");
  ws.forEach((f, i) => {
    const next = ws[(i + 1) % ws.length];
    const t0 = insideCornerAt(ws, i) ? 0 : 0, t1 = f.len + (insideCornerAt(ws, next.i) ? WALL : 0);
    const ops = design.openings.filter((o) => o.wall === f.k).sort((a, b) => a.at - b.at);
    // the wall as solid pieces around its openings, plus an invisible wider strip to grab
    let u = t0;
    const pieces = [];
    for (const o of ops) { if (o.at > u) pieces.push([u, o.at]); u = Math.max(u, o.at + o.w); }
    if (t1 > u) pieces.push([u, t1]);
    out.push(`<g class="cwall ${Math.abs(f.u[0]) > 0.5 ? "h" : "v"}" data-edge="${i}">${pieces.map(([a, b]) => `<polygon points="${quad(f, a, b, 0, WALL)}" class="wall"/>`).join("")}` +
      `<polygon points="${quad(f, 0, f.len, -3, WALL + 3)}" class="grab"/></g>`);
    for (const o of ops) {
      if (o.kind === "window") {
        out.push(`<polygon points="${quad(f, o.at, o.at + o.w, 0, WALL)}" class="winbox"/>`);
        const [a, b] = [P(f, o.at, WALL / 2), P(f, o.at + o.w, WALL / 2)];
        out.push(`<line x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}" class="glass"/>`);
      } else {
        const inward = o.swing !== "out";
        const face = inward ? 0 : WALL, r = o.w;
        const H0 = P(f, o.at, face), E = P(f, o.at + o.w, face), L = P(f, o.at, face + (inward ? -r : r));
        const cross = (L[0] - H0[0]) * (E[1] - H0[1]) - (L[1] - H0[1]) * (E[0] - H0[0]);
        out.push(`<line x1="${n(H0[0])}" y1="${n(H0[1])}" x2="${n(L[0])}" y2="${n(L[1])}" class="doorleaf"/>`);
        out.push(`<path d="M${n(L[0])} ${n(L[1])} A${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${n(E[0])} ${n(E[1])}" class="swing"/>`);
      }
      const [tx, ty] = P(f, o.at + o.w / 2, -5);
      let ang = (Math.atan2(f.u[1], f.u[0]) * 180) / Math.PI;
      if (ang > 90.5 || ang <= -89.5) ang += 180;
      over.push(`<text x="${n(tx)}" y="${n(ty)}" class="note" transform="rotate(${n(ang)} ${n(tx)} ${n(ty)})">${o.kind === "window" ? "Window" : "Door"} ${o.w}"</text>`);
    }
    // cabinets
    const xs = geo[f.k]?.xs || [];
    const upright = f.u[0] < -0.5 || f.u[1] > 0.5;
    const cabs = design.cab[f.k] ? design.walls[f.k].modules : [];
    cabs.forEach((m, j) => {
      const d = DEPTHS[m.depth].inches;
      const flip = upright ? ` transform="rotate(180 ${m.w / 2} ${d / 2})"` : "";
      out.push(cabinet(m, f.k, j, tf(f.k, xs[j]), { selected, clash, drag, flip }));
    });
    // dimensions outside the wall: what the corner units take of it and module widths, then the wall's length
    let off = WALL + 7;
    const ends = cornersAlong(design, f.k, units);
    if (cabs.length || ends.length) {
      const size = (at, len, label, cls = "") => dims.push({ k: f.k, a: P(f, at, off), b: P(f, at + len, off), label, cls });
      for (const u of ends) size(u.at, u.size, `${u.size}"`);
      for (let j = 0; j < cabs.length; j++) size(xs[j], cabs[j].w, `${cabs[j].w}"`);
      for (const [a, len] of geo[f.k].opens) size(a, len, openWords(len), "muted");
      off += 9;
    }
    dims.push({ k: f.k, a: P(f, 0, off), b: P(f, f.len, off), label: `${WALL_NAMES[f.k]} · ${n(f.len)}"`, cls: "strong wlen" });
    // wall name inside the room, clear of the wall's windows and doors; with no clear spot it is left out
    // (the name is also on the wall's length outside)
    const tName = [0.5, 0.25, 0.75, 0.15, 0.85].map((q) => f.len * q).find((t) => !ops.some((o) => t > o.at - 10 && t < o.at + o.w + 10) && !ends.some((u) => t > u.at - 10 && t < u.at + u.size + 10));
    if (tName != null && !cabs.length && f.len >= 30) {
      const [lx, ly] = P(f, tName, Math.abs(f.u[1]) > 0.5 ? -9 : -6); // clear of a wall it runs up against
      over.push(`<text x="${n(lx)}" y="${n(ly)}" class="note wname">${WALL_NAMES[f.k]}</text>`);
    }
  });
  for (const b of design.obstacles) over.push(...obstacleSvg(design, b));
  out.push(...cornerUnits(design, selected, clash), islandPlan(design, selected, clash), ...islandWalk(design));
  // an out-swinging door reaches its own width beyond the wall: the frame grows to show the whole swing
  const pad = WALL + Math.max(30, ...design.openings.filter((o) => o.kind === "door" && o.swing === "out").map((o) => o.w + 2));
  const x0 = box.x0 - pad, y0 = box.z0 - pad, x1 = box.x0 + box.W + pad, y1 = box.z0 + box.D + pad;
  const area = (f, t0, t1, o0, o1) => { const [p, q] = [P(f, t0, o0), P(f, t1, o1)]; return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };
  const swings = ws.flatMap((f) => design.openings.filter((o) => o.wall === f.k && o.kind === "door" && o.swing === "out").map((o) => area(f, o.at, o.at + o.w, WALL, WALL + o.w)));
  if (swings.length || ws.some((f, i) => !insideCornerAt(ws, i))) placeTexts(dims, [...ws.map((f) => area(f, 0, f.len, -30, WALL)), ...swings], [x0, y0, x1, y1]); // the walls with the room right behind them
  const poly = design.shape.pts.map((p) => p.join(",")).join(" ");
  let gridLines = "";
  if (grid) {
    const g = [];
    for (let x = 12; x < box.W; x += 12) g.push(`<line x1="${x}" x2="${x}" y1="0" y2="${box.D}" class="${x % 48 ? "" : "major"}"/>`);
    for (let y = 12; y < box.D; y += 12) g.push(`<line x1="0" x2="${box.W}" y1="${y}" y2="${y}" class="${y % 48 ? "" : "major"}"/>`);
    gridLines = `<clipPath id="roomclip"><polygon points="${poly}"/></clipPath><g class="grid" clip-path="url(#roomclip)">${g.join("")}</g>`;
  }
  return `<figure class="elev plan custom" data-key="plan"><figcaption>Floor plan · custom room${grid ? " · grid 1 ft" : ""}${paper ? "" : " · drag a wall to move it"}</figcaption>
  <svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" preserveAspectRatio="xMidYMid meet">
    <polygon points="${poly}" class="floorarea"/>
    ${gridLines}
    ${out.join("")}
    ${over.join("")}
    ${dims.map((d) => dimAt(d.a, d.b, d.label, d.cls, d.slide, d.on)).join("")}
    ${ghosts(drag, tf)}
  </svg></figure>`;
}

// `paper`: for a sheet to print, where there is nothing to drag.
export function planHtml(design, selected, { grid = false, clear = true, drag = null, paper = false } = {}) {
  if (isCustom(design)) return customPlan(design, selected, { grid, drag, paper });
  WALL = design.wallT || 4.5;
  const walls = activeWalls(design);
  const geo = wallGeometry(design);
  const W = design.walls.back.width;
  const walk = isWalk(design);
  const reach = !walk;
  const RD = roomDepth(design);
  const out = [];
  const clash = clashSet(design);

  // walls, with gaps for windows and doors
  out.push(wallWithOpenings(design, "back", -WALL, W + WALL, W, RD));
  out.push(wallWithOpenings(design, "left", 0, RD, W, RD));
  out.push(wallWithOpenings(design, "right", 0, RD, W, RD));
  if (reach) {
    out.push(`<rect x="${-WALL - 30}" y="${RD}" width="${WALL + 30}" height="${WALL}" class="wall"/>`);
    out.push(`<rect x="${W}" y="${RD}" width="${WALL + 30}" height="${WALL}" class="wall"/>`);
    out.push(`<line x1="0" x2="${W}" y1="${RD + WALL / 2}" y2="${RD + WALL / 2}" class="opening"/>`);
    out.push(`<text x="${W / 2}" y="${RD + WALL + 7}" class="note">Closet opening</text>`);
  } else {
    out.push(wallWithOpenings(design, "front", -WALL, W + WALL, W, RD));
  }

  // sloped ceiling: shade where it is under the cabinet height
  const sl = design.slope;
  const top = cabinetTop(design);
  if (sl && sl.knee < top && design.ceiling > sl.knee) {
    const low = Math.min(sl.run, (sl.run * (top - sl.knee)) / (design.ceiling - sl.knee));
    const zone = sl.wall === "back" ? [0, 0, W, low] : sl.wall === "left" ? [0, 0, low, RD] : [W - low, 0, low, RD];
    out.push(`<rect x="${zone[0]}" y="${zone[1]}" width="${zone[2]}" height="${zone[3]}" class="lowceil"/>`);
    const [tx, ty] = sl.wall === "back" ? [W / 2, low - 2] : [zone[0] + zone[2] / 2, RD / 2];
    out.push(`<text x="${tx}" y="${ty}" class="note low" ${sl.wall === "back" ? "" : `transform="rotate(-90 ${tx} ${ty})"`}>Ceiling under ${top}"</text>`);
  }
  // columns and soffits (drawn over the cabinets, see below)
  const over = [];
  for (const b of design.obstacles) over.push(...obstacleSvg(design, b));

  out.push(...cornerUnits(design, selected, clash));

  // modules on each wall, placed with the same transforms as the 3D view
  const tf = (k, s, m) => (k === "back" ? `translate(${n(s)} 0)` : k === "left" ? `matrix(0 -1 1 0 0 ${n(s + m.w)})` : `matrix(0 1 -1 0 ${W} ${n(s)})`);
  for (const k of walls) {
    const g = geo[k];
    design.walls[k].modules.forEach((m, i) => {
      const s = g.xs[i];
      out.push(cabinet(m, k, i, tf(k, s, m), { selected, clash, drag }));
      if (k === "back") out.push(dimH(s, s + m.w, -WALL - 8, `${m.w}"`));
      if (k === "left") out.push(dimV(s, s + m.w, -WALL - 8, `${m.w}"`));
      if (k === "right") out.push(dimV(s, s + m.w, W + WALL + 12, `${m.w}"`));
    });
    for (const u of cornersAlong(design, k)) { // what a corner unit takes of the wall
      if (k === "back") out.push(dimH(u.at, u.at + u.size, -WALL - 8, `${u.size}"`));
      if (k === "left") out.push(dimV(u.at, u.at + u.size, -WALL - 8, `${u.size}"`));
      if (k === "right") out.push(dimV(u.at, u.at + u.size, W + WALL + 12, `${u.size}"`));
    }
    for (const [a, len] of g.opens) {
      if (k === "back") out.push(dimH(a, a + len, -WALL - 8, openWords(len), "muted"));
      if (k === "left") out.push(dimV(a, a + len, -WALL - 8, openWords(len), "muted"));
      if (k === "right") out.push(dimV(a, a + len, W + WALL + 12, openWords(len), "muted"));
    }
  }

  out.push(...over);
  out.push(islandPlan(design, selected, clash));
  if (clear) out.push(...(islandOn(design) ? islandWalk(design) : clearances(design, W, RD)));
  // overall dimensions
  const beside = (k, len) => { // where a wall's length is written: in the middle, or beside a door there that swings out over it
    const door = design.openings.find((o) => o.wall === k && o.kind === "door" && o.swing === "out" && o.at < len / 2 + 14 && o.at + o.w > len / 2 - 14);
    return !door ? len / 2 : door.at > len - door.at - door.w ? door.at / 2 : (door.at + door.w + len) / 2;
  };
  out.push(dimH(0, W, -WALL - 20, `Back wall ${n(W)}"`, "strong", beside("back", W)));
  if (!reach) {
    out.push(dimV(0, RD, -WALL - 20, `Room depth ${n(RD)}"`, "strong", beside("left", RD)));
  }

  // an out-swinging door reaches its own width beyond the wall: the frame grows to show the whole swing
  const swingOut = (k) => Math.max(0, ...design.openings.filter((o) => o.wall === k && o.kind === "door" && o.swing === "out" && (walk || k === "back")).map((o) => o.w + 2));
  const x0 = -WALL - Math.max(34, swingOut("left")), y0 = -WALL - Math.max(30, swingOut("back"));
  const x1 = W + WALL + Math.max(reach ? 40 : 34, swingOut("right")), y1 = RD + WALL + Math.max(16, swingOut("front"));
  let gridLines = "";
  if (grid) {
    const g = [];
    for (let x = 12; x < W; x += 12) g.push(`<line x1="${x}" x2="${x}" y1="0" y2="${RD}" class="${x % 48 ? "" : "major"}"/>`);
    for (let y = 12; y < RD; y += 12) g.push(`<line x1="0" x2="${W}" y1="${y}" y2="${y}" class="${y % 48 ? "" : "major"}"/>`);
    gridLines = `<g class="grid">${g.join("")}</g>`;
  }
  return `<figure class="elev plan" data-key="plan"><figcaption>Floor plan · ${WALL_NAMES.back.toLowerCase()} at top${grid ? " · grid 1 ft" : ""}</figcaption>
  <svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" preserveAspectRatio="xMidYMid meet">
    <rect x="${-WALL}" y="0" width="${W + 2 * WALL}" height="${RD}" class="floorarea"/>
    ${gridLines}
    ${out.join("")}
    ${ghosts(drag, tf)}
  </svg></figure>`;
}
