// The lifelike picture of the closet: soft daylight that comes over the walls, bounces off the wood and
// gathers in the corners, worked out on the graphics card in well under a second and then kept, so the
// closet can be turned freely without the light changing.
//
// How: everything is a board (a box, its edges a little rounded) or a thing (a coat, a shoe, a folded
// shirt). Every face of every board owns a patch of one big picture, the light map, and so does every
// corner point of every thing. The room is then seen from a few hundred spots light comes from: pieces of
// sky, places the sun hits, lamps. Whatever such a spot sees gets its light. The sum is the light map.
// Only the sun itself is left out of it and drawn live, so its shadows stay crisp.
//
// scene.js builds the closet and hands it over with begin(), board(), thing() and end(). All sizes are inches.
import * as THREE from "three";

export const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export function seeded(a) {
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// "#rrggbb" as light: red, green and blue that can be added and multiplied
const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

// What a board is made of. The number says how the shader paints it.
export const SKIN = { woodUp: 1, woodLong: 2, wall: 3, trim: 4, metal: 5, steel: 6, plain: 7, gloss: 8, planks: 9, carpet: 10, paper: 11, dark: 12, rug: 13, glow: 14, outdoors: 15, cloth: 20 };
// A column's or a beam's skin: a wall's, and which of its four sides stand against a wall (left, right, back, front).
export const postSkin = (left, right, back, front) => SKIN.wall + (1 + left + 2 * right + 4 * back + 8 * front) / 40;
// Fabrics, in the order they lie in the cloth picture (things.js draws it).
export const CLOTH = { plain: 0, poplin: 1, stripe: 2, knit: 3, wool: 4, twill: 5, linen: 6, terry: 7, leather: 8, wicker: 9 };

const PAPER = [0.9545, 0.9425, 0.9115]; // the page's own color, sRGB
const STRIDE = 24, UNITS = 128; export const OPEN = 1.42; // how far a door swings, radians: a little short of square, so that it clears the wall beside it and the open door next to it
export const CELLS = 40; // rectangles a room's floor can be made of
const LAMPS = 16; // spots of light looked at in one go

// ---- shaders --------------------------------------------------------------------------------------------------
const HEAD = "precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow; precision highp sampler2DArray;";
const TURN = `
  uniform sampler2D units; uniform mat4 view;
  vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  vec2 spin(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c + v.y * s, v.y * c - v.x * s); }`;
// Where a point of a board is. a0: middle, unit; a1: half sizes, edge radius; a2: how it is turned; a3: its patch
// of the light map (x, y, how many spots each way), grain shift; a4: what it swings on, or its sloped top; a5: color, skin.
const BOARD = `${TURN}
  in vec3 position, normal; in vec4 a0, a1, a2, a3, a4, a5;
  uniform float square;
  vec3 local, onPatch, rest, restN, here, hereN; bool gone;
  void place() {
    int u = int(a0.w + 0.5);
    vec4 s0 = texelFetch(units, ivec2(u, 0), 0), s1 = texelFetch(units, ivec2(u, 1), 0);
    vec3 h = a1.xyz; float r = square > 0.5 ? 0.0 : min(a1.w, min(h.x, min(h.y, h.z)));
    local = position * (h - r) + normal * r;
    here = a0.xyz + turn(a2, local); hereN = turn(a2, normal);
    gone = s1.x <= 0.0 || a0.y - h.y >= s1.w;
    if (a4.w > 1.5 && position.y > 0.0) here.y = mix(a4.x, a4.y, position.x * 0.5 + 0.5); // under a sloped ceiling
    if (here.y > s1.w) here.y = s1.w; // a wall cut low
    if (a4.w > 1.5 || s1.w < 9000.0) local.y = here.y - a0.y;
    // Its light is laid out from its foot to its top, wherever that is: under a slope that is not the height of the whole board.
    onPatch = local;
    if (a4.w > 1.5) { float low = a0.y - h.y, top = mix(a4.x, a4.y, position.x * 0.5 + 0.5); onPatch.y = ((here.y - low) / max(0.01, top - low) * 2.0 - 1.0) * h.y; }
    rest = here; restN = hereN;
    if (a4.w > 0.5 && a4.w < 1.5) { float t = a4.z * s1.z * ${OPEN.toFixed(3)}; here.xz = a4.xy + spin(here.xz - a4.xy, t); hereN.xz = spin(hereN.xz, t); }
    here.xz = spin(here.xz, s0.w); hereN.xz = spin(hereN.xz, s0.w); here += s0.xyz;
  }
  vec3 spots() { float n = a3.z; float x = mod(n, 128.0); n = floor(n / 128.0); return vec3(x, mod(n, 128.0), floor(n / 128.0)); }`;
// A thing: b0: where, unit; b1: size, its first spot in the light map; b2: how it is turned; b3: color, cloth; b4: second color, roughness.
const THING = `${TURN}
  in vec3 position, normal; in vec4 more, b0, b1, b2, b3, b4;
  vec3 here, hereN; bool gone;
  void place() {
    int u = int(b0.w + 0.5);
    vec4 s0 = texelFetch(units, ivec2(u, 0), 0), s1 = texelFetch(units, ivec2(u, 1), 0);
    here = b0.xyz + turn(b2, position * b1.xyz); hereN = normalize(turn(b2, normal / b1.xyz));
    gone = s1.x <= 0.0 || fract(b1.w * 0.000618034) >= s1.y; // the clothes come in one after the other
    here.xz = spin(here.xz, s0.w); hereN.xz = spin(hereN.xz, s0.w); here += s0.xyz;
  }`;

// Shared by everything that is looked at: the sun, reflections, and turning light into a picture.
const SEEN = `${HEAD}
  uniform sampler2D light, sunMap, wood; uniform sampler2DArray cloth; uniform samplerCube around;
  uniform mat4 sunView; uniform vec3 eye, sunWay, sunColor, fill, balance; uniform vec2 atlas; uniform vec4 sunFit; uniform float exposure, still, plainOut, woodDepth; uniform vec3 woodMean;
  out vec4 color;
  float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  float grainy(vec2 p) { return fract(52.9829189 * fract(dot(p + still * 5.588238, vec2(0.06711056, 0.00583715)))); }
  // The sun is not a point: its shadows are sharp where things touch and soften with distance.
  float sunlit(vec3 p, vec3 n) {
    vec3 q = (sunView * vec4(p + n * 0.12 - sunWay * 0.12, 1.0)).xyz;
    if (any(greaterThan(abs(q - 0.5), vec3(0.5)))) return 1.0;
    float a = grainy(gl_FragCoord.xy) * 6.2831853, c = cos(a), s = sin(a), sum = 0.0, count = 0.0;
    mat2 m = mat2(c, s, -s, c);
    for (int i = 0; i < 6; i++) { float t = (float(i) + 0.5) / 6.0, w = float(i) * 2.399963; float z = texture(sunMap, q.xy + m * (vec2(cos(w), sin(w)) * sqrt(t)) * sunFit.x).r; if (z < q.z) { sum += z; count += 1.0; } }
    if (count < 0.5) return 1.0;
    float wide = clamp((q.z - sum / count) * sunFit.y, sunFit.z, sunFit.x), open = 0.0;
    for (int i = 0; i < 12; i++) { float t = (float(i) + 0.5) / 12.0, w = float(i) * 2.399963 + 1.7; open += step(q.z, texture(sunMap, q.xy + m * (vec2(cos(w), sin(w)) * sqrt(t)) * wide).r); }
    return open / 12.0;
  }
  // Exposure, a soft shoulder that keeps the wood's own color (Khronos neutral), and sRGB.
  vec3 neutral(vec3 c) { float s = 0.76, d = 0.15; float x = min(c.r, min(c.g, c.b)); float o = x < 0.036 ? x - 13.9 * x * x : 0.018; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float q = 1.0 - s; float np = 1.0 - q * q / (p + q - s); c *= np / p; float g = 1.0 - 1.0 / (d * (p - np) + 1.0); return mix(c, vec3(np), g); }
  vec3 coded(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void show(vec3 c) {
    if (plainOut > 1.5) { color = vec4(min(c, vec3(20.0)), 1.0); return; } // light, not a picture: for the reflections
    c = neutral(c * balance * exposure);
    color = vec4(plainOut > 0.5 ? c : coded(c) + (grainy(gl_FragCoord.yx) - 0.5) / 255.0, 1.0);
  }
  // Light that falls on a surface, and the room mirrored in it. The mirror is dimmed where little light gets.
  vec3 lit(vec3 p, vec3 n, vec3 paint, vec3 soft, float rough, float metal) {
    vec3 v = normalize(eye - p); if (dot(n, v) < 0.0) n = normalize(n - 1.02 * dot(n, v) * v);
    float d = dot(n, -sunWay), sun = d > 0.0 ? sunlit(p, n) * d : 0.0;
    vec3 all = soft + fill + sunColor * sun, c = paint * (1.0 - metal) * all;
    float nv = clamp(dot(n, v), 0.0, 1.0), a = rough * rough; vec3 f0 = mix(vec3(0.04), paint, metal), f = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
    c += textureLod(around, reflect(-v, n), rough * 6.0).rgb * f * min(1.0, lum(all) * 1.6);
    if (sun > 0.0) { vec3 h = normalize(v - sunWay); float nh = max(dot(n, h), 0.0), e = nh * nh * (a * a - 1.0) + 1.0; c += sunColor * sun * f * min(a * a / (4.0 * e * e * max(0.1, d * nv)), 6.0) * 0.25; }
    return c;
  }`;

const boardVs = `${HEAD}${BOARD}
  out vec3 vLocal, vAt, vRest, vRestN, vHere, vN, vLn; flat out vec4 fHalf, fPatch, fPaint; flat out vec3 fSpots; flat out float fSlope;
  void main() {
    place(); fSlope = a4.w > 1.5 ? 1.0 : 0.0; vLocal = local; vAt = onPatch; vRest = rest; vRestN = restN; vHere = here; vN = hereN; vLn = normal; fHalf = a1; fPatch = a3; fPaint = a5; fSpots = spots();
    gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : view * vec4(here, 1.0);
  }`;
// The light on a board: each face has its patch; on a rounded edge the two faces are mixed.
const PATCH = `
  vec3 fromPatch(vec3 l, vec3 n, vec3 h, vec3 s, vec2 at, bool flatOnly) {
    vec3 t = clamp((l / h * 0.5 + 0.5) * s, vec3(0.5), s - 0.5), w = n * n; vec3 c = vec3(0.0);
    if (flatOnly) return texture(light, (at + t.xz) * atlas).rgb;
    if (w.z > 0.002) c += w.z * texture(light, (at + vec2(t.x + (n.z < 0.0 ? s.x : 0.0), t.y)) * atlas).rgb;
    if (w.x > 0.002) c += w.x * texture(light, (at + vec2(2.0 * s.x + t.z + (n.x < 0.0 ? s.z : 0.0), t.y)) * atlas).rgb;
    if (w.y > 0.002) c += w.y * texture(light, (at + vec2(t.x + (n.y < 0.0 ? s.x : 0.0), s.y + t.z)) * atlas).rgb;
    return c / max(0.002, dot(w, vec3(1.0)));
  }`;
// The paper the room stands on, darkened softly round the room's outline (cells: its floor as rectangles) and a little
// more on the side away from the light. How far a spot is from the room, and how much light is left there.
const PAGE = `
  flat in float fSlope;
  uniform vec4 cells[${CELLS}]; uniform int cellCount; uniform float openTop; uniform vec3 paperOpen, sliced;
  vec2 onPaper(vec2 p, vec3 soft) {
    float d = 1e5, e = 1e5; vec2 q = p - sunWay.xz * 26.0;
    for (int i = 0; i < cellCount; i++) { vec4 c = cells[i]; d = min(d, length(max(max(c.xy - p, p - c.zw), 0.0))); e = min(e, length(max(max(c.xy - q, q - c.zw), 0.0))); }
    float touch = exp(-d / 3.0) * 0.12 + exp(-d / 13.0) * 0.07, dim = clamp(lum(soft) / lum(paperOpen), 0.0, 1.0);
    return vec2(d, (1.0 - touch) * mix(1.0, dim, 0.15 * exp(-d / 30.0)) * (1.0 - 0.07 * exp(-e / 13.0)));
  }
  // Where a wall or the floor is cut through it is drawn dark, as on a plan: the tops of the walls, and looked at
  // straight (sliced: the way to the eye) the ends of the walls beside the one you look at, with a line for the floor and
  // one along the ceiling. A column or a beam is cut through only where it runs on into the wall that is left out (postSkin).
  // l, n: the way this face points, on its board and in the room; under: inches below the board's top; y: above the floor
  // (a low piece of wall, under a window, has no ceiling along its top; one under a slope has, however low it gets).
  bool cutFace(float skin, vec3 l, vec3 n, float under, float y) {
    bool flatOn = dot(sliced, sliced) > 0.5; int ends = int(floor((skin - 3.0) * 40.0 + 0.5)) - 1;
    bool end = ends < 0 ? abs(l.x) > 0.9 : (l.x < -0.9 && (ends & 1) > 0) || (l.x > 0.9 && (ends & 2) > 0) || (l.z < -0.9 && (ends & 4) > 0) || (l.z > 0.9 && (ends & 8) > 0);
    return openTop > 0.5 && (skin > 2.5 && skin < 3.5 ? l.y > 0.9 || (end && dot(n, sliced) > 0.9) || (flatOn && under < 0.6 && (y > 58.0 || fSlope > 0.5)) : skin > 8.5 && skin < 10.5 && l.y < 0.5 && flatOn);
  }`;
const boardFs = `${SEEN}${PATCH}${PAGE}
  in vec3 vLocal, vAt, vRest, vRestN, vHere, vN, vLn; flat in vec4 fHalf, fPatch, fPaint; flat in vec3 fSpots;
  uniform vec4 gaps[8]; uniform vec2 gapOf[8]; uniform int gapCount;
  uniform sampler2D rugTex, viewTex; uniform vec4 rugAt; uniform vec4 glowing;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  // Every wood is Artisan's own Slab Oak photo, one repeat 28" across the grain and 96" along it, tinted to its color.
  vec3 grain(vec2 at, vec3 tint) { return tint * pow(texture(wood, at / vec2(28.0, 96.0)).rgb / woodMean, vec3(woodDepth)); }
  void main() {
    float skin = abs(fPaint.w), rough = 0.9, metal = 0.0; vec3 paint = fPaint.rgb, n = normalize(vN), a = abs(vRestN), ln = normalize(vLn);
    bool only = (skin > 8.5 && skin < 11.5) || (skin > 12.5 && skin < 13.5);
    vec3 soft = fromPatch(vAt, ln, fHalf.xyz, fSpots, fPatch.xy, only);
    // where a row of cabinets is cut away for the eye, the wall and the floor behind it never saw any light: they are shown as light as a shady spot
    if (skin < 10.5) for (int i = 0; i < gapCount; i++) { vec4 g = gaps[i]; if (all(greaterThan(vRest.xz, g.xy)) && all(lessThan(vRest.xz, g.zw)) && vRest.y < gapOf[i].x) soft = max(soft, paperOpen * vec3(1.05, 1.0, 0.92) * gapOf[i].y); }
    if (cutFace(skin, ln, n, fHalf.y - vAt.y, vRest.y)) { color = vec4(plainOut > 0.5 ? vec3(0.0105, 0.0095, 0.0085) : vec3(0.107, 0.1, 0.093), 1.0); return; }
    if (skin < 2.5) { // wood: up and down on what stands, along the length on what lies
      bool faceUp = a.y >= a.x && a.y >= a.z, longX = fHalf.x >= fHalf.z; float shift = fPatch.w;
      vec2 at;
      if (skin < 1.5 && !faceUp) at = vec2(a.z >= a.x ? vRest.x : vRest.z, vRest.y);
      else { vec3 l = vLocal; float along = fHalf.x >= fHalf.z ? l.x : l.z; at = vec2(faceUp ? (longX ? l.z : l.x) : l.y, along + 48.0); }
      paint = grain(at + (shift < 0.0 ? vec2(11.0, (-shift - 1.0) * 1000.0) : vec2(shift * 28.0, shift * 61.0)), paint); rough = 0.5; // below zero: a run of boards, so many inches along
    } else if (skin < 3.5) rough = 0.92; // painted wall
    else if (skin < 4.5) rough = 0.45;
    else if (skin < 5.5) { rough = 0.34; metal = 0.6; }
    else if (skin < 6.5) { rough = 0.3; metal = 1.0; }
    else if (skin < 7.5) rough = 0.85;
    else if (skin < 8.5) rough = 0.18;
    else if (skin < 9.5) { // floor boards, laid front to back, each its own piece of oak
      float k = floor(vRest.x / 7.5), o = hash(k + 3.0) * 70.0, j = floor((vRest.z + o) / 74.0), id = hash(k * 13.7 + j * 5.3);
      vec2 in2 = vec2(vRest.x - k * 7.5, vRest.z + o - j * 74.0);
      paint = grain(vec2(in2.x + id * 21.0, in2.y + id * 57.0), paint) * (0.86 + 0.28 * hash(id * 91.0)) * mix(vec3(1.0), vec3(1.04, 1.0, 0.95), hash(id * 37.0));
      vec2 e = min(in2, vec2(7.5, 74.0) - in2), w = fwidth(vRest.xz); float gap = min(smoothstep(0.0, 0.05 + w.x, e.x), smoothstep(0.0, 0.05 + w.y, e.y));
      paint *= mix(mix(1.0, 0.45, clamp(0.12 / max(w.x, w.y), 0.0, 1.0)), 1.0, gap); rough = 0.42;
      if (ln.y < 0.5) paint = fPaint.rgb * 0.7;
    } else if (skin < 10.5) { paint *= 0.72 + 0.36 * texture(cloth, vec3(vRest.xz / 3.0, 7.0)).r; rough = 1.0; }
    else if (skin < 11.5) { // the paper: exactly the page's color, darkened only by shadow
      vec2 o = onPaper(vRest.xz, soft); float k = mix(o.y, 1.0, smoothstep(160.0, 260.0, o.x));
      vec3 page = vec3(${PAPER.join(", ")}) * mix(vec3(1.0), vec3(1.0, 0.985, 0.965), 1.0 - k) * k;
      if (plainOut > 1.5) { color = vec4(vec3(0.62, 0.6, 0.56) * k, 1.0); return; }
      color = vec4(plainOut > 0.5 ? mix(page / 12.92, pow((page + 0.055) / 1.055, vec3(2.4)), step(0.04045, page)) : page + (grainy(gl_FragCoord.yx) - 0.5) / 255.0, 1.0); return;
    } else if (skin < 12.5) rough = 0.95;
    else if (skin < 13.5) { paint = texture(rugTex, (vRest.xz - rugAt.xy) / rugAt.zw).rgb * (0.8 + 0.28 * texture(cloth, vec3(vRest.xz / 2.0, 7.0)).r); rough = 1.0; }
    else if (skin < 14.5) { show(paint * glowing.x + paint * soft); return; }
    else if (skin < 15.5) { vec3 w = normalize(vHere - eye); vec2 side = a.z > a.x ? w.xy / max(0.05, abs(w.z)) : w.zy / max(0.05, abs(w.x)); show(texture(viewTex, vec2(0.5, 0.42) + side * 0.45).rgb * glowing.y); return; }
    else { vec2 at = a.y > 0.7 ? vRest.xz : a.z > a.x ? vRest.xy : vRest.zy; paint *= texture(cloth, vec3(at / 4.0, skin - 20.0)).r; }
    show(lit(vHere, n, paint, soft, rough, metal));
  }`;
// Smoked glass: a little darker than nothing, and the room in it.
const glassFs = `${SEEN}
  in vec3 vLocal, vAt, vRest, vRestN, vHere, vN, vLn; flat in vec4 fHalf, fPatch, fPaint; flat in vec3 fSpots;
  void main() {
    vec3 n = normalize(vN), v = normalize(eye - vHere); if (dot(n, v) < 0.0) n = -n;
    float f = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0); vec3 back = textureLod(around, reflect(-v, n), 0.6).rgb * f * 1.3, c = neutral((back + fPaint.rgb * 0.02) * exposure);
    float hide = clamp(0.13 + f * 0.6, 0.0, 0.8);
    color = vec4(plainOut > 0.5 ? c : coded(c), hide);
  }`;
const thingVs = `${HEAD}${THING}
  uniform sampler2D light; uniform float wide;
  out vec3 vHere, vN, vSoft, vPaint; out vec4 vMore; flat out float fRough, fCloth, fMetal;
  void main() {
    place(); int i = int(b1.w + 0.5) + gl_VertexID, w = int(wide);
    vSoft = texelFetch(light, ivec2(i % w, i / w), 0).rgb; vHere = here; vN = hereN; vMore = more; fRough = b4.w; fCloth = b3.w; fMetal = 0.0;
    float part = more.z; // 0 the thing itself, 1 its shadow line, 2 second color, 3 lining, 4 wood, 5 steel, 6 dark
    vPaint = part < 0.5 ? b3.rgb : part < 1.5 ? b3.rgb * 0.3 : part < 2.5 ? b4.rgb : part < 3.5 ? mix(b3.rgb, vec3(0.75, 0.7, 0.62), 0.5) : part < 4.5 ? vec3(0.17, 0.095, 0.05) : part < 5.5 ? vec3(0.62, 0.62, 0.62) : vec3(0.018);
    if (part > 1.5) fRough = part > 4.5 ? 0.3 : 0.5; if (part > 1.5 && part != 3.0) fCloth = 0.0;
    vPaint *= more.w;
    if (part > 4.5 && part < 5.5) fMetal = 1.0;
    gl_Position = gone ? vec4(2.0, 2.0, 2.0, 1.0) : view * vec4(here, 1.0);
  }`;
const thingFs = `${SEEN}
  in vec3 vHere, vN, vSoft, vPaint; in vec4 vMore; flat in float fRough, fCloth, fMetal;
  uniform float clothSize[10];
  void main() {
    vec3 n = normalize(vN), paint = vPaint; int k = int(fCloth + 0.5);
    if (k > 0) paint *= texture(cloth, vec3(vMore.xy / clothSize[k], float(k))).r;
    vec3 c = lit(vHere, n, paint, vSoft, fRough, fMetal);
    if (k > 0 && k < 8) { float edge = 1.0 - abs(dot(n, normalize(eye - vHere))); c += paint * vSoft * edge * edge * edge * 0.35; } // the nap of cloth catches light at its edges
    show(c);
  }`;
const castVs = (kind) => `${HEAD}${kind === "board" ? BOARD : THING}
  void main() { place(); gl_Position = gone ${kind === "board" ? "|| a5.w < 0.0" : ""} ? vec4(2.0, 2.0, 2.0, 1.0) : view * vec4(here, 1.0); }`;
const castFs = `${HEAD} out vec4 c; void main() { c = vec4(1.0); }`;

// Where each spot of the light map lies in the room, and which way it faces.
const fillBoardVs = `${HEAD}${BOARD}
  uniform vec2 atlas; out vec3 p, n; flat out float g;
  void main() {
    place(); vec3 s = spots(), t = (position * 0.5 + 0.5) * s; vec2 at = a3.xy; float skin = abs(a5.w); bool only = (skin > 8.5 && skin < 11.5) || (skin > 12.5 && skin < 13.5);
    if (only) at += t.xz; else if (abs(normal.z) > 0.5) at += vec2(t.x + (normal.z < 0.0 ? s.x : 0.0), t.y); else if (abs(normal.x) > 0.5) at += vec2(2.0 * s.x + t.z + (normal.x < 0.0 ? s.z : 0.0), t.y); else at += vec2(t.x + (normal.y < 0.0 ? s.x : 0.0), s.y + t.z);
    p = here; n = hereN; g = 1.0; gl_Position = (only && normal.y < 0.5) || a3.z < 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at * atlas * 2.0 - 1.0, 0.0, 1.0);
  }`;
const fillThingVs = `${HEAD}${THING}
  uniform vec2 atlas; uniform float wide; out vec3 p, n; flat out float g;
  void main() { place(); int i = int(b1.w + 0.5) + gl_VertexID, w = int(wide); p = here; n = hereN; g = 2.0; gl_PointSize = 1.0; gl_Position = vec4((vec2(i % w, i / w) + 0.5) * atlas * 2.0 - 1.0, 0.0, 1.0); }`;
const fillFs = `${HEAD} in vec3 p, n; flat in float g; layout(location = 0) out vec4 where; layout(location = 1) out vec4 way; void main() { where = vec4(p, g); way = vec4(normalize(n), 1.0); }`;
// Light kept from before a change: each board and thing that is still there takes its light along.
const carryBoardVs = fillBoardVs.replace("out vec3 p, n;", "in vec4 old; out vec2 from; out vec3 p, n;").replace("p = here;", "from = old.xy + at - a3.xy; if (old.x < 0.0) from = vec2(-1.0); p = here;");
const carryThingVs = fillThingVs.replace("out vec3 p, n;", "in vec4 old; uniform float wasWide; out vec2 from; out vec3 p, n;").replace("p = here;", "int o = int(old.x + 0.5) + gl_VertexID, ow = int(wasWide); from = old.x < 0.0 ? vec2(-1.0) : vec2(o % ow, o / ow) + 0.5; p = here;");
const carryFs = `${HEAD} uniform sampler2D was; uniform vec3 guess; in vec2 from; in vec3 p, n; flat in float g; out vec4 c; void main() { c = from.x < 0.0 ? vec4(guess, 0.0) : vec4(texelFetch(was, ivec2(from), 0).rgb, 1.0); }`;

// The same closet drawn with a pen (Sketch): white, the light on it a grey wash, and a line wherever one thing ends or a
// board turns a corner. First every point of the picture says which way it faces, what it belongs to and how light it is.
// What it belongs to: 0 the paper, 1 a cut wall's top (all ink), 2 to 9 what is laid in one run, from 10 a board, from 1000 a thing.
const TOLD = `
  vec2 faces(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); return n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); }
  // how light white clay would be here
  float clay(vec3 p, vec3 n, vec3 soft) { if (dot(n, eye - p) < 0.0) n = -n; float d = dot(n, -sunWay), sun = d > 0.0 ? sunlit(p, n) * d : 0.0; return coded(neutral(vec3(lum((soft + fill + sunColor * sun) * balance) * 0.84 * exposure))).r; }`;
const numbered = (vs, more = "") => vs.replace("out vec3 v", "flat out float fNo; out vec3 v").replace("place();", `place(); fNo = float(gl_InstanceID);${more}`);
const penBoardVs = numbered(boardVs).replace("square > 0.5", "a1.w < 0.2"); // sharp corners make clean lines; rods stay round
const penBoardFs = `${SEEN}${PATCH}${TOLD}${PAGE}
  in vec3 vLocal, vAt, vRest, vRestN, vHere, vN, vLn; flat in vec4 fHalf, fPatch, fPaint; flat in vec3 fSpots; flat in float fNo;
  uniform vec4 gaps[8]; uniform vec2 gapOf[8]; uniform int gapCount; uniform vec4 rugAt; uniform sampler2D rugTex;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    float skin = abs(fPaint.w), what = 10.0 + mod(fNo * 7.0, 990.0); vec3 n = normalize(vN), ln = normalize(vLn);
    bool only = (skin > 8.5 && skin < 11.5) || (skin > 12.5 && skin < 13.5);
    vec3 soft = fromPatch(vAt, ln, fHalf.xyz, fSpots, fPatch.xy, only);
    if (skin < 10.5) for (int i = 0; i < gapCount; i++) { vec4 g = gaps[i]; if (all(greaterThan(vRest.xz, g.xy)) && all(lessThan(vRest.xz, g.zw)) && vRest.y < gapOf[i].x) soft = max(soft, paperOpen * vec3(1.05, 1.0, 0.92) * gapOf[i].y); }
    if (skin > 10.5 && skin < 11.5) { // the paper
      vec2 o = onPaper(vRest.xz, soft); color = vec4(faces(n), 0.0, mix(o.y, 1.0, smoothstep(160.0, 260.0, o.x))); return;
    }
    if (skin > 13.5 && skin < 15.5) { color = vec4(faces(n), 6.0, 1.0); return; } // a lamp, and what is outside the window
    if (cutFace(skin, ln, n, fHalf.y - vAt.y, vRest.y)) { color = vec4(faces(n), 1.0, 0.0); return; }
    if (skin > 2.5 && skin < 3.5) what = 2.0;
    float light = clay(vHere, n, soft);
    if (skin < 2.5 && fPatch.w < 0.0) what = 3.0; // the crown runs on from cabinet to cabinet
    else if (skin > 4.5 && skin < 5.5) light = light * 0.25 - 0.25; else if (skin > 5.5 && skin < 6.5) light *= 0.75; else if (skin > 11.5 && skin < 12.5) light *= 0.4;
    else if (skin > 8.5 && skin < 9.5) { // the floor's boards, just hinted at
      what = 4.0;
      float k = floor(vRest.x / 7.5), o = hash(k + 3.0) * 70.0, z = mod(vRest.z + o, 74.0), x = vRest.x - k * 7.5; vec2 e = min(vec2(x, z), vec2(7.5, 74.0) - vec2(x, z)), w = fwidth(vRest.xz);
      light *= 1.0 - 0.16 * (1.0 - min(smoothstep(0.0, 0.06 + w.x * 1.2, e.x), smoothstep(0.0, 0.06 + w.y * 1.2, e.y))) * clamp(0.5 / max(w.x, w.y), 0.0, 1.0);
    } else if (skin > 9.5 && skin < 10.5) what = 4.0;
    else if (skin > 12.5 && skin < 13.5) { what = 5.0; light *= mix(1.0, lum(texture(rugTex, (vRest.xz - rugAt.xy) / rugAt.zw).rgb), 0.35); }
    color = vec4(faces(n), what, light);
  }`;
const penThingVs = numbered(thingVs);
const penThingFs = `${SEEN}${TOLD}
  in vec3 vHere, vN, vSoft, vPaint; flat in float fNo;
  void main() { vec3 n = normalize(vN); color = vec4(faces(n), 1000.0 + mod(fNo * 13.0, 990.0), clay(vHere, n, vSoft) * mix(1.0, sqrt(lum(vPaint)), 0.4)); }`;
// Then the lines are put in: each point is compared with the ones beside and above it.
const penFs = `${HEAD}
  uniform sampler2D seen, deep, tint; uniform mat4 back; uniform vec3 eye; uniform vec2 size, inch; uniform float pen, code, ink, high; uniform int fine;
  out vec4 c;
  const vec3 INK = vec3(0.125, 0.115, 0.105), WHITE = vec3(0.995, 0.991, 0.982), PAPER = vec3(${PAPER.join(", ")});
  vec3 coded(vec3 v) { return mix(v * 12.92, 1.055 * pow(max(v, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v)); }
  vec3 plain(vec3 v) { return mix(v / 12.92, pow((v + 0.055) / 1.055, vec3(2.4)), step(0.04045, v)); }
  vec3 spot(ivec2 p) { vec4 q = back * vec4((vec2(p) + 0.5) / size * 2.0 - 1.0, texelFetch(deep, p, 0).r * 2.0 - 1.0, 1.0); return q.xyz / q.w; }
  vec3 way(vec2 e) { vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return normalize(n); }
  vec3 drawn(ivec2 p) {
    ivec2 end = ivec2(size) - 1; vec4 a = texelFetch(seen, p, 0); vec3 A = spot(p), nA = way(a.xy);
    float step1 = inch.x + inch.y * length(A - eye), line = 0.0; // how many inches of the room one point of the picture is
    for (int i = 1; i <= int(pen + 0.5); i++) for (int k = 0; k < 2; k++) {
      ivec2 q = min(p + (k == 0 ? ivec2(i, 0) : ivec2(0, i)), end); vec4 b = texelFetch(seen, q, 0); vec3 d = spot(q) - A, nB = way(b.xy);
      float s = step1 * float(i), off = max(abs(dot(nA, d)), abs(dot(nB, d))), jump = smoothstep(0.25 + s * 1.5, 0.7 + s * 2.5, off), turn = 1.0 - dot(nA, nB), l;
      bool other = abs(a.z - b.z) > 0.5, things = a.z > 999.5 && b.z > 999.5, one = a.z > 999.5 || b.z > 999.5;
      if (max(a.z, b.z) < 0.5) continue; // the paper has no end
      if (things) l = max(jump * (other ? 0.75 : 0.5), smoothstep(0.35, 1.1, turn) * 0.3) * mix(1.0, 0.45, smoothstep(0.12, 0.5, step1)); // folds and piles would run together in the distance
      else l = max(max(jump * (one ? 0.85 : 1.0), one ? 0.0 : smoothstep(0.12, 0.5, turn) * 0.8), other ? (one ? 0.35 : 0.5) : 0.0);
      line = max(line, l);
    }
    vec3 on = a.z < 0.5 ? PAPER * mix(1.0, a.w, 0.75) : a.z < 1.5 ? INK : WHITE * mix(1.0, a.w, 0.62), v = mix(on, INK, line);
    return ink < 1.0 ? mix(coded(texelFetch(tint, p / fine, 0).rgb), v, smoothstep(-14.0, 14.0, A.y - mix(high + 34.0, -34.0, ink))) : v; // turning into the real thing from the floor up
  }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy) * fine; vec3 v = vec3(0.0);
    for (int y = 0; y < fine; y++) for (int x = 0; x < fine; x++) v += drawn(p + ivec2(x, y));
    v /= float(fine * fine); c = vec4(code > 0.5 ? plain(v) : v, 1.0);
  }`;

const FULL = `${HEAD} in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const lampFs = `${HEAD}
  uniform sampler2D where, way; uniform sampler2DShadow depths; uniform mat4 lampView[${LAMPS}]; uniform vec4 lampAt[${LAMPS}], lampWay[${LAMPS}], lampColor[${LAMPS}]; uniform int count;
  out vec4 c;
  void main() {
    ivec2 t = ivec2(gl_FragCoord.xy); vec4 g = texelFetch(where, t, 0); if (g.w < 0.5) discard;
    vec3 n = texelFetch(way, t, 0).xyz, sum = vec3(0.0);
    for (int i = 0; i < count; i++) {
      vec3 l; float k = 1.0; bool far = lampAt[i].w < 0.0;
      if (far) l = -lampWay[i].xyz; else { vec3 v = lampAt[i].xyz - g.xyz; float d2 = dot(v, v); l = v / sqrt(d2); k = max(dot(-l, lampWay[i].xyz), 0.0) / (d2 + lampAt[i].w); }
      float d = dot(n, l); if (g.w > 1.5) d = max(d, (d + 0.25) / 1.25 * 0.9); // cloth lets a little light round its folds
      if (d <= 0.0 || k <= 0.0) continue;
      vec4 q = lampView[i] * vec4(g.xyz + n * 0.42 + l * 0.22, 1.0); if (q.w <= 0.0) continue; q.xyz /= q.w;
      if (any(greaterThan(abs(q.xy - 0.5), vec2(0.498)))) { if (far) sum += lampColor[i].rgb * d; continue; }
      vec2 at = (vec2(float(i % 4), float(i / 4)) + q.xy) / 4.0;
      sum += lampColor[i].rgb * (d * k * texture(depths, vec3(at, q.z)));
    }
    c = vec4(sum, 1.0);
  }`;
// No light at all reaches where two things touch: the side of a cabinet against its neighbor, the wall and the floor
// behind one. That only shows when one of them is cut away for the eye or lifted, and then it is as light as a shady spot (bare).
const settleFs = `${HEAD}
  uniform sampler2D day, warm, before; uniform vec4 k; uniform vec3 bare; uniform float mixed; out vec4 c;
  void main() {
    ivec2 t = ivec2(gl_FragCoord.xy); vec3 a = texelFetch(day, t, 0).rgb * k.x * k.y + texelFetch(warm, t, 0).rgb * k.z * k.w, b = texelFetch(before, t, 0).rgb, v = mix(b, a, mixed);
    c = vec4(v + bare * (1.0 - smoothstep(0.002, 0.02, v.r + v.g + v.b)) * smoothstep(0.6, 1.0, mixed), 1.0);
  }`;
const addFs = `${HEAD} uniform sampler2D a; uniform vec2 size; uniform float k, code; out vec4 c;
  vec3 coded(vec3 v) { return mix(v * 12.92, 1.055 * pow(max(v, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v)); }
  void main() { vec3 v = (size.x > 0.0 ? textureLod(a, gl_FragCoord.xy / size, 0.0) : texelFetch(a, ivec2(gl_FragCoord.xy), 0)).rgb * k; float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); c = vec4(code > 0.5 ? coded(v) + (n - 0.5) / 255.0 : v, 1.0); }`;

// ---- shapes -----------------------------------------------------------------------------------------------------
// A box that can have its edges rounded by any radius without stretching: every corner point knows which
// corner it belongs to (position) and which way it leans out of it (normal).
function boxShape(k) {
  const pos = [], nor = [], idx = [], line = [];
  if (k) { for (let i = 0; i <= k; i++) line.push([-1, (-Math.PI / 4) * (1 - i / k)]); for (let i = 0; i <= k; i++) line.push([1, (Math.PI / 4) * (i / k)]); } else line.push([-1, 0], [1, 0]);
  for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, at = pos.length / 3, m = line.length;
    for (const [sv, v] of line) for (const [su, u] of line) {
      const p = [0, 0, 0], d = [0, 0, 0];
      p[a] = s; p[b] = su; p[c] = sv; d[a] = s; d[b] = Math.tan(u); d[c] = Math.tan(v);
      const l = Math.hypot(...d);
      pos.push(...p); nor.push(...d.map((x) => x / l));
    }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const q = at + j * m + i; s > 0 ? idx.push(q, q + 1, q + m, q + 1, q + m + 1, q + m) : idx.push(q, q + m, q + 1, q + 1, q + m, q + m + 1); }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), index: new Uint16Array(idx) };
}

// Instances of one shape: rows of STRIDE numbers in a buffer that grows when it has to.
class Rows {
  constructor(shape, names) {
    this.shape = shape; this.names = names; this.data = new Float32Array(STRIDE * 64); this.old = new Float32Array(4 * 64); this.n = 0; this.geos = [];
    this.attrs = { position: new THREE.BufferAttribute(shape.position, 3), normal: new THREE.BufferAttribute(shape.normal, 3) };
    if (shape.more) this.attrs.more = new THREE.BufferAttribute(shape.more, 4);
    this._buffers();
  }
  _buffers() {
    this.rows = new THREE.InstancedInterleavedBuffer(this.data, STRIDE); this.rows.setUsage(THREE.DynamicDrawUsage);
    this.was = new THREE.InstancedBufferAttribute(this.old, 4); this.was.setUsage(THREE.DynamicDrawUsage);
    for (const g of this.geos) this._wire(g);
  }
  _wire(g) { g.dispose(); this.names.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.rows, 4, i * 4))); g.setAttribute("old", this.was); }
  // the same rows drawn as another shape (or as bare points, without an index)
  as({ shape = this.shape, attrs = this.attrs, index = true } = {}) {
    const g = new THREE.InstancedBufferGeometry();
    for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
    if (index) g.setIndex(new THREE.BufferAttribute(shape.index, 1));
    this._wire(g); this.geos.push(g);
    return g;
  }
  row() {
    if ((this.n + 1) * STRIDE > this.data.length) { const d = new Float32Array(this.data.length * 2), o = new Float32Array(this.old.length * 2); d.set(this.data); o.set(this.old); this.data = d; this.old = o; this._grown = true; }
    return this.n++ * STRIDE;
  }
  done() {
    if (this._grown) { this._grown = false; this._buffers(); }
    this.rows.needsUpdate = true; this.was.needsUpdate = true;
    for (const g of this.geos) g.instanceCount = this.n;
  }
}

// ---- the picture ------------------------------------------------------------------------------------------------
export class Real {
  // `fine`: 2 for a computer, 1 for a phone.
  constructor(renderer, { fine = 2 } = {}) {
    const nums = (n, make) => Array.from({ length: n }, make);
    this.gl = renderer;
    this.fine = fine;
    const float = renderer.extensions.has("EXT_color_buffer_float");
    if (!float && !renderer.extensions.has("EXT_color_buffer_half_float")) throw new Error("no light map on this device");
    this.exact = float ? THREE.FloatType : THREE.HalfFloatType;
    this.spot = fine > 1 ? 1.25 : 1.7; // inches of a board to one spot of the light map
    this.tile = fine > 1 ? 512 : 320;
    this.wide = 1024;
    this.tall = 0;
    this.stage = new THREE.Scene(); this.casts = new THREE.Scene(); this.fills = new THREE.Scene(); this.carry = new THREE.Scene(); this.sunCasts = new THREE.Scene();
    for (const s of [this.stage, this.casts, this.fills, this.carry, this.sunCasts]) s.matrixWorldAutoUpdate = false;
    this.still = 0; this.rounds = { day: 0, warm: 0 }; this.level = { day: 1, warm: 0 };
    this.ink = 0; this.high = 96; // 1: drawn with a pen, between 0 and 1: on its way there; and how high the room is
    this.nobody = new THREE.PerspectiveCamera(); // three.js wants a camera; the shaders carry their own
    this.nobody.matrixWorldAutoUpdate = false;

    // the state of each unit (a cabinet, a wall): where it has been moved to, how far its door is open, where it is cut off.
    // `now` is what is drawn; `lit` is how the light sees it (a wall that is only cut away for the eye still throws its shadow).
    const state = () => { const t = new THREE.DataTexture(new Float32Array(UNITS * 2 * 4), UNITS, 2, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
    this.now = state(); this.lit = state();
    this.sunny = state(); // for the sun's own shadows, which follow what moves
    this.laid = state(); // where the light map's spots lie: all of a wall, also of one that lets the light by
    this.u = { // shared by everything that is looked at
      units: { value: this.now }, view: { value: new THREE.Matrix4() }, square: { value: 0 }, light: { value: null }, sunMap: { value: null }, wood: { value: null }, cloth: { value: null }, around: { value: null },
      sunView: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sunWay: { value: new THREE.Vector3(0, -1, 0) }, sunColor: { value: new THREE.Vector3() }, atlas: { value: new THREE.Vector2() },
      sunFit: { value: new THREE.Vector4() }, exposure: { value: 1.2 }, fill: { value: new THREE.Vector3() }, balance: { value: new THREE.Vector3(1, 1, 1) }, still: { value: 0 }, plainOut: { value: 0 }, woodDepth: { value: 1 }, woodMean: { value: new THREE.Vector3(0.45, 0.3907, 0.3157) }, wide: { value: this.wide },
      cells: { value: nums(CELLS, () => new THREE.Vector4()) }, cellCount: { value: 0 }, openTop: { value: 1 }, sliced: { value: new THREE.Vector3() }, paperOpen: { value: new THREE.Vector3(1, 1, 1) }, rugTex: { value: null }, viewTex: { value: null }, rugAt: { value: new THREE.Vector4(0, 0, 1, 1) }, glowing: { value: new THREE.Vector4(1, 1, 0, 0) },
      clothSize: { value: [1, 3, 3, 2, 5, 2, 4, 2, 3, 4] },
      gaps: { value: nums(8, () => new THREE.Vector4()) }, gapOf: { value: nums(8, () => new THREE.Vector2()) }, gapCount: { value: 0 }, // cabinets cut away (lifelike.js): their place on the floor, how high, how light it is there
    };
    const raw = (vertexShader, fragmentShader, uniforms, more) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...more });
    this.raw = raw;
    const lampU = (this.lampU = { units: { value: this.lit }, view: { value: new THREE.Matrix4() }, square: { value: 1 } });
    const sunU = (this.sunU = { units: { value: this.sunny }, view: { value: new THREE.Matrix4() }, square: { value: 1 } });
    const fillU = (this.fillU = { units: { value: this.laid }, view: lampU.view, square: { value: 1 }, atlas: this.u.atlas, wide: this.u.wide, was: { value: null }, wasWide: this.u.wide, guess: { value: new THREE.Vector3(0.2, 0.19, 0.17) } });
    const deep = { colorWrite: false, side: THREE.DoubleSide };
    this.mats = {
      board: raw(boardVs, boardFs, this.u), glass: raw(boardVs, glassFs, this.u, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), thing: raw(thingVs, thingFs, this.u, { side: THREE.DoubleSide }),
      castBoard: raw(castVs("board"), castFs, lampU, deep), castThing: raw(castVs("thing"), castFs, lampU, deep),
      sunBoard: raw(castVs("board"), castFs, sunU, deep), sunThing: raw(castVs("thing"), castFs, sunU, deep),
      fillBoard: raw(fillBoardVs, fillFs, fillU, { depthTest: false, depthWrite: false, side: THREE.DoubleSide }), fillThing: raw(fillThingVs, fillFs, fillU, { depthTest: false, depthWrite: false }),
      carryBoard: raw(carryBoardVs, carryFs, fillU, { depthTest: false, depthWrite: false, side: THREE.DoubleSide }), carryThing: raw(carryThingVs, carryFs, fillU, { depthTest: false, depthWrite: false }),
    };
    const names = ["a0", "a1", "a2", "a3", "a4", "a5"], cube = boxShape(0), cubeAttrs = { position: new THREE.BufferAttribute(cube.position, 3), normal: new THREE.BufferAttribute(cube.normal, 3) };
    const mesh = (scene, geo, mat, order = 0) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = order; scene.add(m); return m; };
    this._mesh = mesh;
    this.sets = {};
    for (const [name, k] of [["flat", fine > 1 ? 2 : 1], ["round", 4]]) {
      const rows = (this.sets[name] = new Rows(boxShape(k), names)), plain = rows.as({ shape: cube, attrs: cubeAttrs });
      mesh(this.stage, rows.as(), this.mats.board);
      mesh(this.casts, plain, this.mats.castBoard); mesh(this.sunCasts, plain, this.mats.sunBoard); mesh(this.fills, plain, this.mats.fillBoard); mesh(this.carry, plain, this.mats.carryBoard);
    }
    this.sets.glass = new Rows(boxShape(0), names);
    mesh(this.stage, this.sets.glass.as(), this.mats.glass, 5);
    this.kinds = new Map(); // things, by kind

    // the pictures the light is worked out in
    const depth = (w, h, compare) => { const t = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); t.format = THREE.DepthFormat; if (compare) { t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; } else t.minFilter = t.magFilter = THREE.NearestFilter; return t; };
    const shade = (w, h, compare) => new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, type: THREE.UnsignedByteType, depthTexture: depth(w, h, compare), depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.depths = shade(this.tile * 4, this.tile * 4, true);
    this.sunRt = shade(fine > 1 ? 3072 : 1536, fine > 1 ? 3072 : 1536, false);
    this.u.sunMap.value = this.sunRt.depthTexture;
    this.lamps = { where: { value: null }, way: { value: null }, depths: { value: this.depths.depthTexture }, lampView: { value: nums(LAMPS, () => new THREE.Matrix4()) }, lampAt: { value: nums(LAMPS, () => new THREE.Vector4()) }, lampWay: { value: nums(LAMPS, () => new THREE.Vector4()) }, lampColor: { value: nums(LAMPS, () => new THREE.Vector4()) }, count: { value: 0 } };
    this.settleU = { day: { value: null }, warm: { value: null }, before: { value: null }, k: { value: new THREE.Vector4() }, bare: { value: new THREE.Vector3() }, mixed: { value: 1 } };
    this.addU = { a: { value: null }, size: { value: new THREE.Vector2() }, k: { value: 1 }, code: { value: 0 } };
    const flat = { depthTest: false, depthWrite: false }, sum = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
    this.full = {
      lamp: raw(FULL, lampFs, this.lamps, { ...flat, ...sum, transparent: true }), settle: raw(FULL, settleFs, this.settleU, flat),
      add: raw(FULL, addFs, this.addU, { ...flat, ...sum, transparent: true }), show: raw(FULL, addFs, this.addU, flat),
    };
    this.sheet = new THREE.Scene(); this.sheet.matrixWorldAutoUpdate = false;
    const tri = new THREE.BufferGeometry(); tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.page = mesh(this.sheet, tri, this.full.settle);
    this._around();
  }

  // Before the first light is in, metal and glass mirror a plain bright room.
  _around() {
    const face = (top, bottom) => { const d = new Uint8Array(4 * 4 * 4); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const t = y / 3; for (let c = 0; c < 3; c++) d[(y * 4 + x) * 4 + c] = top[c] + (bottom[c] - top[c]) * t; d[(y * 4 + x) * 4 + 3] = 255; } return new THREE.DataTexture(d, 4, 4); };
    const side = [face([235, 232, 226], [120, 105, 90])], up = face([255, 252, 246], [255, 252, 246]), down = face([110, 90, 72], [110, 90, 72]);
    const c = new THREE.CubeTexture([side[0], side[0], up, down, side[0], side[0]]); c.generateMipmaps = true; c.minFilter = THREE.LinearMipmapLinearFilter; c.magFilter = THREE.LinearFilter; c.needsUpdate = true;
    this.plainAround = c; this.u.around.value = c;
    this.mirror = new THREE.WebGLCubeRenderTarget(this.fine > 1 ? 128 : 64, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  }

  // A new kind of thing: its shape for the eye and a simple one for the light.
  kind(name, make) {
    let k = this.kinds.get(name);
    if (!k) {
      const { shape, rough } = make(), names = ["b0", "b1", "b2", "b3", "b4", "b5"], rows = new Rows(shape, names);
      const r = rough || shape, attrs = { position: new THREE.BufferAttribute(r.position, 3), normal: new THREE.BufferAttribute(r.normal, 3), more: new THREE.BufferAttribute(r.more || new Float32Array((r.position.length / 3) * 4), 4) };
      k = { rows, count: shape.position.length / 3, tris: shape.index.length / 3 };
      this._mesh(this.stage, rows.as(), this.mats.thing);
      if (this.pens) this._mesh(this.pens, rows.geos[0], this.mats.penThing);
      this._mesh(this.casts, rows.as({ shape: r, attrs }), this.mats.castThing); this._mesh(this.sunCasts, rows.as(), this.mats.sunThing);
      for (const [scene, mat] of [[this.fills, this.mats.fillThing], [this.carry, this.mats.carryThing]]) { const p = new THREE.Points(rows.as({ index: false }), mat); p.frustumCulled = false; p.matrixAutoUpdate = false; scene.add(p); }
      this.kinds.set(name, k);
    }
    return k;
  }

  // ---- taking over a closet -----------------------------------------------------------------------------------
  begin() {
    this.units = [];
    this.kept = this.keys || new Map(); this.keys = new Map(); // which patch each board had, to take its light along
    for (const s of Object.values(this.sets)) s.n = 0;
    for (const k of this.kinds.values()) k.rows.n = 0;
    this.solid = []; this.strips = []; this.windows = []; this.blocks = [];
    for (const t of [this.now, this.lit, this.sunny]) t.image.data.fill(0);
  }
  // A cabinet, a wall, a rug: something that moves, hides or is cut as one. Returns its number.
  unit(key) {
    const i = Math.min(this.units.push(key) - 1, UNITS - 1);
    for (const t of [this.now, this.lit, this.sunny]) { const d = t.image.data; d[(UNITS + i) * 4] = 1; d[(UNITS + i) * 4 + 1] = 1; d[(UNITS + i) * 4 + 3] = 1e4; }
    return i;
  }
  // c: its middle, h: half its sizes, q: how it is turned (a quaternion), r: how round its edges are.
  // swing: [x, z, way] of a door's hinge; tops: [a, b], the heights of its two ends under a slope.
  // set: "flat" for boards, "round" for rods and handles, "glass". casts: false for what is too small to matter.
  board({ unit, key = "", c, h, q = [0, 0, 0, 1], r = 0.05, skin, color = [1, 1, 1], shift = 0, swing = null, tops = null, set = "flat", casts = true, spot = this.spot, albedo = color, most = 127 }) {
    const s = this.sets[set], o = s.row(), d = s.data;
    d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = unit;
    d[o + 4] = Math.max(h[0], 0.01); d[o + 5] = Math.max(h[1], 0.01); d[o + 6] = Math.max(h[2], 0.01); d[o + 7] = r;
    d.set(q, o + 8);
    d[o + 15] = shift;
    if (swing) { d[o + 16] = swing[0]; d[o + 17] = swing[1]; d[o + 18] = swing[2]; d[o + 19] = 1; } else if (tops) { d[o + 16] = tops[0]; d[o + 17] = tops[1]; d[o + 18] = 0; d[o + 19] = 2; } else d.fill(0, o + 16, o + 20);
    d.set(color, o + 20); d[o + 23] = casts ? skin : -skin;
    d[o + 12] = d[o + 13] = d[o + 14] = 0;
    if (set === "glass") return;
    const n = h.map((v) => clamp(Math.round((2 * v) / spot), 1, most)), only = (skin > 8 && skin < 12) || skin === SKIN.rug;
    this.blocks.push({ s, i: s.n - 1, w: only ? n[0] : 2 * n[0] + 2 * n[2], t: only ? n[2] : n[1] + n[2], n: n[0] + 128 * n[1] + 16384 * n[2], key: `${this.units[unit]}/${key}/${n}` });
    if (casts && skin !== SKIN.paper) this.solid.push({ c, h, q: Math.abs(q[3]) > 0.9999 ? null : q, color: albedo, unit, swing });
  }
  thing(name, { unit, key = "", p, s = [1, 1, 1], q = [0, 0, 0, 1], color, cloth = 0, second = [0.02, 0.02, 0.02], rough = 0.92 }) {
    const k = this.kinds.get(name), o = k.rows.row(), d = k.rows.data;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = unit; d[o + 4] = s[0]; d[o + 5] = s[1]; d[o + 6] = s[2]; d[o + 7] = 0;
    d.set(q, o + 8); d.set(color, o + 12); d[o + 15] = cloth; d.set(second, o + 16); d[o + 19] = rough; d.fill(0, o + 20, o + 24);
    this.blocks.push({ s: k.rows, i: k.rows.n - 1, points: k.count, key: `${this.units[unit]}/${key}/${name}` });
  }
  // Something the bounced light should run into without looking at every fold of it.
  bulk(c, h, color, unit, q = null) { this.solid.push({ c, h, q, color, unit }); }

  // Everything is in. cells: the room's outline, walls included, as rectangles [x0, z0, x1, z1]. light: see model.js.
  end({ cells, open = true, light }) {
    // lay the patches out in rows, tall ones first; the things' points follow, in one long line
    const patches = this.blocks.filter((b) => !b.points).sort((a, b) => b.t - a.t), W = this.wide;
    let x = 0, y = 0, row = 0;
    const seen = new Map(), name = (b) => { const n = (seen.get(b.key) || 0) + 1; seen.set(b.key, n); return n > 1 ? `${b.key}#${n}` : b.key; };
    for (const b of patches) {
      if (x + b.w > W) { x = 0; y += row; row = 0; }
      row = Math.max(row, b.t); b.x = x; b.y = y; x += b.w;
    }
    let next = (y + row) * W;
    for (const b of this.blocks) if (b.points) { b.x = next; next += b.points; }
    const tall = Math.max(256, Math.ceil(next / W / 64) * 64);
    for (const b of this.blocks) {
      const key = name(b), was = this.kept.get(key), d = b.s.data, o = b.i * STRIDE;
      if (b.points) d[o + 7] = b.x; else { d[o + 12] = b.x; d[o + 13] = b.y; d[o + 14] = b.n; }
      b.s.old.set(was ? [was[0], was[1], 0, 0] : [-1, -1, 0, 0], b.i * 4);
      this.keys.set(key, [b.x, b.points ? 0 : b.y]);
    }
    for (const s of Object.values(this.sets)) s.done();
    for (const k of this.kinds.values()) k.rows.done();
    this.used = next;
    this.recipe = light;
    this.openTop = open;
    this.u.openTop.value = open ? 1 : 0;
    cells.slice(0, CELLS).forEach((c, i) => this.u.cells.value[i].set(...c)); this.u.cellCount.value = Math.min(CELLS, cells.length);
    this._size(tall);
    this._start();
  }

  _size(tall) {
    const W = this.wide, make = (type, count = 1, filter = THREE.NearestFilter) => new THREE.WebGLRenderTarget(W, this.tall, { type, count, depthBuffer: false, minFilter: filter, magFilter: filter });
    this.grown = tall > this.tall;
    if (!this.grown) return;
    this.wasLight = this.light; // still needed for the light that is taken along
    for (const k of ["map", "day", "warm", "before"]) this[k]?.dispose();
    this.tall = tall;
    this.map = make(this.exact, 2); this.map.textures[1].type = THREE.HalfFloatType;
    for (const k of ["day", "warm", "before", "light"]) this[k] = make(THREE.HalfFloatType, 1, k === "light" ? THREE.LinearFilter : THREE.NearestFilter);
    this.u.atlas.value.set(1 / W, 1 / tall);
  }

  // Start the light over: for a new closet, or after a door has opened. What was there stays in the picture
  // until the new light is good enough to take over.
  _start() {
    const gl = this.gl, was = gl.autoClear, target = gl.getRenderTarget();
    gl.autoClear = false;
    const clear = (rt) => { gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.clear(true, true, false); };
    const laid = this.laid.image.data; laid.set(this.lit.image.data);
    for (let i = 0; i < this.units.length; i++) { laid[(UNITS + i) * 4] = 1; laid[(UNITS + i) * 4 + 3] = 1e4; }
    for (const t of [this.lit, this.now, this.sunny, this.laid]) t.needsUpdate = true;
    // the light so far, moved to where each board's patch is now
    const old = this.wasLight || this.light;
    this.fillU.was.value = old?.texture || null; this.fillU.guess.value.set(...(this.recipe.guess || [0.2, 0.19, 0.17]));
    clear(this.before); gl.render(this.carry, this.nobody);
    this.blend = this.begun ? 0 : 1;
    clear(this.map); gl.render(this.fills, this.nobody);
    clear(this.day); clear(this.warm);
    if (this.wasLight) { this.wasLight.dispose(); this.wasLight = null; }
    gl.setRenderTarget(target); gl.autoClear = was;
    this.rounds.day = this.rounds.warm = 0; this.begun = true; this.mirrored = 0; this.sunOld = true; this.still = 0;
    this.paperOpen = [0, 0, 0];
    this._sun();
    this._settle();
  }

  // ---- light ---------------------------------------------------------------------------------------------------
  // The first solid thing along a line: what it hits, which way that faces and what color it is.
  _hit(o, d, skipUnit = -1) {
    let best = 1e9, bn = null, bc = null;
    for (const s of this.solid) {
      if (s.unit === skipUnit) continue;
      const cut = this.lit.image.data[(UNITS + s.unit) * 4 + 3];
      let c1 = s.c[1], h1 = s.h[1];
      if (c1 + h1 > cut) { const lo = c1 - h1; if (lo >= cut) continue; h1 = (cut - lo) / 2; c1 = lo + h1; }
      let px = o[0] - s.c[0], py = o[1] - c1, pz = o[2] - s.c[2], dx = d[0], dy = d[1], dz = d[2];
      if (s.q) { [px, py, pz] = back(s.q, px, py, pz); [dx, dy, dz] = back(s.q, dx, dy, dz); }
      let t0 = 0.01, t1 = best, axis = -1;
      const hx = s.h[0], hz = s.h[2];
      let i = 1 / dx, a = (-hx - px) * i, b = (hx - px) * i; if (a > b) { const t = a; a = b; b = t; } if (a > t0) { t0 = a; axis = 0; } if (b < t1) t1 = b; if (t0 > t1) continue;
      i = 1 / dy; a = (-h1 - py) * i; b = (h1 - py) * i; if (a > b) { const t = a; a = b; b = t; } if (a > t0) { t0 = a; axis = 1; } if (b < t1) t1 = b; if (t0 > t1) continue;
      i = 1 / dz; a = (-hz - pz) * i; b = (hz - pz) * i; if (a > b) { const t = a; a = b; b = t; } if (a > t0) { t0 = a; axis = 2; } if (b < t1) t1 = b; if (t0 > t1 || axis < 0) continue;
      best = t0; bc = s.color;
      const n = [0, 0, 0]; n[axis] = [dx, dy, dz][axis] > 0 ? -1 : 1;
      bn = s.q ? forth(s.q, ...n) : n;
    }
    return bn && { p: [o[0] + d[0] * best + bn[0] * 0.5, o[1] + d[1] * best + bn[1] * 0.5, o[2] + d[2] * best + bn[2] * 0.5], n: bn, color: bc };
  }
  // Light that hits something shines on from there with what was not soaked up.
  _bounce(from, d, flux, size = 14) {
    const h = this._hit(from, d);
    return h && { at: h.p, way: h.n, color: [flux[0] * h.color[0], flux[1] * h.color[1], flux[2] * h.color[2]], size };
  }
  // a direction off a matte surface facing n
  _off(n, u, v) {
    const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x = unitOf(cross(a, n)), y = cross(n, x), r = Math.sqrt(u), p = 2 * Math.PI * v, c = r * Math.cos(p), s = r * Math.sin(p), k = Math.sqrt(1 - u);
    return unitOf([x[0] * c + y[0] * s + n[0] * k, x[1] * c + y[1] * s + n[1] * k, x[2] * c + y[2] * s + n[2] * k]);
  }

  // One round of daylight, up to LAMPS spots of it: the sky, and where the sun and the sky's light go next.
  _dayRound(i) {
    const L = this.recipe, out = [], N = 7, mid = L.middle, sun = L.sunWay;
    if (L.inside) return this._insideRound(i);
    const sky = L.sky, low = 0.12, dome = 2 * Math.PI * (1 - low), above = (q, a, b) => { const up = low + (1 - low) * halton(q, a), az = 2 * Math.PI * halton(q, b), r = Math.sqrt(1 - up * up); return [Math.sin(az) * r, up, Math.cos(az) * r]; };
    const lean = (d) => 0.55 + 0.6 * Math.max(0, -(d[0] * sun[0] + d[2] * sun[2])) + 0.3 * d[1]; // brighter toward the sun and overhead
    for (let k = 0; k < N; k++) { const d = above(i * N + k + 1, 2, 3), c = (dome * lean(d)) / N / Math.PI; out.push({ far: true, way: [-d[0], -d[1], -d[2]], color: sky.map((s) => s * c) }); }
    const rays = (way, q, a, b) => { // a line of light going `way` that crosses the room, and how wide the beam is that it stands for
      const x = unitOf(cross([0, 1, 0.01], way)), y = cross(way, x), [bx, by, bz] = L.box, e = [0, 0, 0, 0];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const u = x[0] * bx * sx + x[1] * by * sy + x[2] * bz * sz, v = y[0] * bx * sx + y[1] * by * sy + y[2] * bz * sz; e[0] = Math.max(e[0], u); e[1] = Math.max(e[1], v); }
      const u = (2 * halton(q, a) - 1) * e[0], v = (2 * halton(q, b) - 1) * e[1];
      return { from: mid.map((m, j) => m + x[j] * u + y[j] * v - way[j] * 400), area: 4 * e[0] * e[1] };
    };
    for (let k = 0; k < 3; k++) { // the sun, twice off what it hits
      const q = i * 3 + k + 1, { from, area } = rays(sun, q, 2, 3), h1 = this._bounce(from, sun, L.sun.map((s) => (s * Math.PI * area) / 3), 20);
      if (!h1) continue;
      out.push(h1);
      const h2 = this._bounce(h1.at, this._off(h1.way, halton(q, 5), halton(q, 7)), h1.color, 22);
      if (h2) out.push(h2);
    }
    for (let k = 0; k < 2; k++) { // and the sky, once
      const q = i * 2 + k + 1, d = above(q, 5, 7), way = d.map((v) => -v), { from, area } = rays(way, q, 2, 3), h = this._bounce(from, way, sky.map((s) => (s * dome * lean(d) * area) / 2), 22);
      if (h) out.push(h);
    }
    return out;
  }
  // Inside: the ceiling light, a dome that shines down and all round, and what comes in at the windows.
  _insideRound(i) {
    const L = this.recipe, out = [], add = (l, k) => l && out.push({ ...l, color: l.color.map((c) => c * k) }), N = L.windows.length ? 3 : 6, W = L.windows.length ? 3 : 0;
    for (let k = 0; k < N; k++) {
      const q = i * N + k + 1, [x0, z0, x1, z1, y = L.lampY + 3] = L.lampAt[(k + i) % L.lampAt.length], a = 2 * Math.PI * halton(q, 3), lean = k % 3 ? 1.15 : 0, way = unitOf([Math.cos(a) * lean, -1, Math.sin(a) * lean]);
      const at = [x0 + (x1 - x0) * halton(q, 2), y - 3, z0 + (z1 - z0) * halton(q, 5)];
      add({ at, way, color: L.lamp, size: 14 }, 1 / N);
      const b = this._bounce(at, this._off(way, halton(q, 7), halton(q, 11)), L.lamp, 18);
      add(b, 1 / N);
      if (k < 2) add(b && this._bounce(b.at, this._off(b.way, halton(q, 5), halton(q, 13)), b.color, 22), 0.5);
    }
    for (let k = 0; k < W; k++) {
      const q = i * W + k + 1, w = L.windows[(i + k) % L.windows.length], u = halton(q, 2), v = halton(q, 5), at = w.at.map((c, j) => c + w.u[j] * u + (j === 1 ? w.h * v : 0) + w.n[j] * 0.8), n = L.windows.length;
      const flux = L.sky.map((s) => s * w.area * n);
      add({ at, way: w.n, color: flux, size: 8 }, 1 / W);
      add(this._bounce(at, this._off(w.n, halton(q, 7), halton(q, 3)), flux, 18), 1 / W);
      if (w.sun) add(this._bounce(at, L.sunWay, L.sun.map((s) => s * Math.PI * w.area * n * Math.abs(L.sunWay[0] * w.n[0] + L.sunWay[2] * w.n[2])), 16), 1 / W);
    }
    return out.slice(0, LAMPS);
  }
  // Lamps and the light strips in the cabinets.
  _warmRound(i) {
    const L = this.recipe, out = [], total = this.strips.reduce((s, k) => s + k.y1 - k.y0, 0);
    if (total) for (let k = 0; k < 8; k++) {
      const q = i * 8 + k + 1; let u = halton(q, 2) * total, S = this.strips[0];
      for (const t of this.strips) { S = t; if (u < t.y1 - t.y0) break; u -= t.y1 - t.y0; }
      const at = [S.x, S.y0 + Math.min(u, S.y1 - S.y0), S.z], c = L.led.map((v) => (v * total) / 8), l = { at, way: S.n, color: c, size: 5 };
      out.push(l);
      if (k < 5) { const b = this._bounce(at, this._off(S.n, halton(q, 5), halton(q, 7)), c.map((v) => v * 1.6), 14); if (b) out.push(b); }
    }
    return out.slice(0, LAMPS);
  }

  // Look at the room from each spot of a round and hand the light to what is seen.
  _round(kind) {
    const i = this.rounds[kind], list = kind === "day" ? this._dayRound(i) : this._warmRound(i), gl = this.gl, U = this.lamps, L = this.recipe;
    this.rounds[kind]++;
    if (!list.length) return;
    const T = this.tile, rt = this.depths, half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    rt.scissorTest = false; rt.viewport.set(0, 0, T * 4, T * 4); gl.setRenderTarget(rt); gl.clear(false, true, false);
    rt.scissorTest = true;
    list.forEach((l, k) => {
      const v = this.lampU.view.value;
      if (l.far) v.copy(this._from(L.middle, l.way, L.reach + 8)); else v.copy(this._cone(l.at, l.way));
      U.lampView.value[k].multiplyMatrices(half, v);
      U.lampAt.value[k].set(...(l.far ? [0, 0, 0, -1] : [...l.at, l.size * l.size])); U.lampWay.value[k].set(...l.way, 0);
      const c = l.far ? 1 : 1 / (Math.PI * Math.PI); U.lampColor.value[k].set(l.color[0] * c, l.color[1] * c, l.color[2] * c, 0);
      const x = (k % 4) * T, y = Math.floor(k / 4) * T;
      rt.viewport.set(x, y, T, T); rt.scissor.set(x, y, T, T);
      gl.setRenderTarget(rt); gl.render(this.casts, this.nobody);
      if (l.far && kind === "day") for (let j = 0; j < 3; j++) this.paperOpen[j] += l.color[j] * Math.max(0, -l.way[1]);
    });
    rt.scissorTest = false;
    U.count.value = list.length; U.where.value = this.map.textures[0]; U.way.value = this.map.textures[1];
    this.page.material = this.full.lamp; gl.setRenderTarget(this[kind]); gl.render(this.sheet, this.nobody);
  }
  // looking along `way` with everything in view, without perspective
  _from(mid, way, R) {
    const m = new THREE.Matrix4(), up = Math.abs(way[1]) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), e = new THREE.Vector3(...mid).addScaledVector(new THREE.Vector3(...way), -400);
    m.lookAt(e, new THREE.Vector3(...mid), up).setPosition(e).invert();
    return new THREE.Matrix4().makeOrthographic(-R, R, R, -R, 400 - R * 2, 400 + R * 2).multiply(m);
  }
  // looking out of a surface, nearly all the way round
  _cone(at, way) {
    const m = new THREE.Matrix4(), up = Math.abs(way[1]) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), e = new THREE.Vector3(...at), n = 0.6, t = n * 3.2;
    m.lookAt(e, e.clone().add(new THREE.Vector3(...way)), up).setPosition(e).invert();
    return new THREE.Matrix4().makePerspective(-t, t, t, -t, n, 700).multiply(m);
  }
  // The sun comes from another side (the closet is turned under it): only its own shadows are drawn anew.
  sunFrom(way) {
    const s = this.u.sunWay.value;
    if (Math.abs(s.x - way[0]) + Math.abs(s.y - way[1]) + Math.abs(s.z - way[2]) < 0.003) return false;
    this._sun(way);
    return true;
  }
  _sun(way = this.recipe.sunWay) {
    const L = this.recipe, R = L.reach + 8, v = this._from(L.middle, way, R), px = 1 / this.sunRt.width;
    this.sunU.view.value.copy(v);
    this.u.sunView.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v);
    this.u.sunWay.value.set(...way);
    this.u.sunFit.value.set(2.6 / (2 * R), (4 * R * 0.03) / (2 * R), 0.9 * px, 0); // widest blur, blur for each step of depth, narrowest
    this.sunOld = true;
  }
  _drawSun() {
    const gl = this.gl;
    gl.setRenderTarget(this.sunRt); gl.clear(false, true, false); gl.render(this.sunCasts, this.nobody);
    this.sunOld = false;
  }
  _settle() {
    const U = this.settleU, d = this.rounds.day, w = this.rounds.warm;
    U.day.value = this.day.texture; U.warm.value = this.warm.texture; U.before.value = this.before.texture;
    U.k.value.set(d ? 1 / d : 0, this.level.day * 1.12, // what still goes round after the last bounce that is followed
      w ? 1 / w : 0, this.level.warm);
    U.mixed.value = d ? this.blend : 0;
    if (d) this.u.paperOpen.value.set(...this.paperOpen.map((v) => Math.max(1e-4, (v / d) * this.level.day)));
    U.bare.value.copy(this.u.paperOpen.value).multiplyScalar(0.45);
    this.page.material = this.full.settle; this.gl.setRenderTarget(this.light); this.gl.render(this.sheet, this.nobody);
    this.u.light.value = this.light.texture;
    this.u.sunColor.value.set(...this.recipe.sun.map((v) => v * this.level.day));
    this.u.fill.value.set(...(this.recipe.fill || [0, 0, 0])); this.u.balance.value.set(...(this.recipe.balance || [1, 1, 1]));
  }

  // Rounds until the light is done. In a room with a window or with several lamps each of them gets its share of the rounds.
  get most() { const L = this.recipe, more = L?.inside && (L.windows.length || L.lampAt.length > 1) ? 1.7 : 1; return Math.round((this.fine > 1 ? 26 : 16) * more); }
  get done() { return this.rounds.day >= this.most && (!this.level.warm || this.rounds.warm >= 8) && this.blend >= 1; }
  // Carry on with the light for one picture. True while there is more to do.
  work(rounds = 2) {
    if (this.done) return false;
    this._quiet(() => {
      for (let k = 0; k < rounds; k++) {
        if (this.level.warm && this.rounds.warm < 8 && this.rounds.warm * 3 <= this.rounds.day) this._round("warm");
        else if (this.rounds.day < this.most) this._round("day");
      }
      if (this.blend < 1) this.blend = Math.min(1, Math.max(this.blend, (this.rounds.day - 1) / (this.most * 0.6)));
      this._settle();
      if (this.done || (this.rounds.day > 5 && !this.mirrored)) this._look();
    });
    return true;
  }
  // The room as metal and glass see it, from its middle.
  _look() {
    this.mirrored = this.done ? 2 : 1;
    const U = this.u, L = this.recipe, keep = [U.plainOut.value, U.view.value.clone(), U.eye.value.clone()], gl = this.gl;
    if (this.sunOld) this._drawSun();
    U.around.value = this.plainAround; U.plainOut.value = 2; U.eye.value.set(...L.eye);
    const proj = new THREE.Matrix4().makePerspective(-1, 1, 1, -1, 1, 1500), m = new THREE.Matrix4(), e = U.eye.value;
    [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, -1, 0], [0, 0, -1, 0, -1, 0]].forEach(([x, y, z, a, b, c], f) => {
      m.lookAt(e, e.clone().add(new THREE.Vector3(x, y, z)), new THREE.Vector3(a, b, c)).setPosition(e).invert();
      U.view.value.multiplyMatrices(proj, m);
      gl.setRenderTarget(this.mirror, f); gl.setClearColor(0xffffff, 1); gl.clear(true, true, false); gl.render(this.stage, this.nobody);
    });
    U.around.value = this.mirror.texture; U.plainOut.value = keep[0]; U.view.value.copy(keep[1]); U.eye.value.copy(keep[2]);
  }
  _quiet(f) { // leave the renderer as it was found
    const gl = this.gl, clear = gl.autoClear, target = gl.getRenderTarget(), color = new THREE.Color(), alpha = gl.getClearAlpha(); gl.getClearColor(color);
    gl.autoClear = false;
    f();
    gl.setRenderTarget(target); gl.setClearColor(color, alpha); gl.autoClear = clear;
  }

  // ---- drawing --------------------------------------------------------------------------------------------------
  // Into the canvas (or `to`), as `camera` sees it. `shift`: a part of a pixel, for smooth edges over many pictures.
  draw(camera, { to = null, shift = null, turn = 0, code = 0 } = {}) {
    const gl = this.gl, U = this.u;
    if (this.sunOld) this._quiet(() => this._drawSun());
    camera.updateMatrixWorld();
    const P = camera.projectionMatrix.clone();
    if (shift) { const k = camera.isOrthographicCamera ? [12, 13, 1] : [8, 9, -1]; P.elements[k[0]] += shift[0] * k[2]; P.elements[k[1]] += shift[1] * k[2]; }
    U.view.value.multiplyMatrices(P, camera.matrixWorldInverse);
    U.eye.value.setFromMatrixPosition(camera.matrixWorld);
    U.still.value = turn; U.plainOut.value = code;
    const clear = gl.autoClear; gl.autoClear = false;
    const paint = (rt) => { gl.setRenderTarget(rt); gl.setClearColor(new THREE.Color().setRGB(...PAPER, THREE.SRGBColorSpace), 1); gl.clear(true, true, true); gl.render(this.stage, this.nobody); };
    if (this.ink > 0) this._draft(P, camera.isOrthographicCamera, to, code, paint); else paint(to);
    gl.autoClear = clear;
  }
  // The pen drawing (Sketch), or on its way to it (`ink` below 1) both pictures at once.
  _draft(P, level, to, code, paint) {
    const gl = this.gl, whole = gl.domElement, { width: w, height: h } = to || whole;
    if (!this.pens) {
      this.mats.penBoard = this.raw(penBoardVs, penBoardFs, this.u); this.mats.penThing = this.raw(penThingVs, penThingFs, this.u, { side: THREE.DoubleSide });
      this.penU = { seen: { value: null }, deep: { value: null }, tint: { value: null }, back: { value: new THREE.Matrix4() }, eye: this.u.eye, size: { value: new THREE.Vector2() }, inch: { value: new THREE.Vector2() }, pen: { value: 1 }, code: { value: 0 }, ink: { value: 1 }, high: { value: 96 }, fine: { value: 1 } };
      this.full.pen = this.raw(FULL, penFs, this.penU, { depthTest: false, depthWrite: false });
      this.pens = new THREE.Scene(); this.pens.matrixWorldAutoUpdate = false;
      this._mesh(this.pens, this.sets.flat.geos[0], this.mats.penBoard); this._mesh(this.pens, this.sets.round.geos[1], this.mats.penBoard);
      for (const k of this.kinds.values()) this._mesh(this.pens, k.rows.geos[0], this.mats.penThing);
    }
    // Four points for each one of the screen while something moves on a coarse screen: thin lines would be all steps.
    const fine = !to && gl.getPixelRatio() < 1.5 && this.fine > 1 ? 2 : 1;
    const sized = (name, deep) => {
      const was = this[name], k = deep ? fine : 1, W = w * k, H = h * k;
      if (was?.width === W && was.height === H) return was;
      this._drop(name);
      const depthTexture = deep ? new THREE.DepthTexture(W, H, THREE.UnsignedIntType) : null;
      if (deep) { depthTexture.format = THREE.DepthFormat; depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter; }
      return (this[name] = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...(deep && { depthTexture }) }));
    };
    const U = this.penU, view = this.u.view.value, seen = sized(fine > 1 ? "seen4Rt" : "seenRt", true);
    if (this.ink < 1) { this.u.plainOut.value = 1; paint(sized("tintRt")); U.tint.value = this.tintRt.texture; }
    gl.setRenderTarget(seen); gl.setClearColor(0x000000, 1); gl.clear(true, true, false); gl.render(this.pens, this.nobody);
    U.seen.value = seen.texture; U.deep.value = seen.depthTexture; U.back.value.copy(view).invert(); U.size.value.set(w * fine, h * fine); U.fine.value = fine;
    const one = 2 / (P.elements[5] * h * fine); U.inch.value.set(level ? one : 0, level ? 0 : one);
    const small = Math.min(whole.width, whole.height), ratio = gl.getPixelRatio(); // a finer pen for a phone's small picture
    U.pen.value = Math.max(1, Math.round(Math.max(small / 850, ratio * 0.9 * Math.min(1, small / ratio / 600)) * (w / whole.width))) * fine;
    U.code.value = this.ink < 1 ? code : 0; U.ink.value = this.ink; U.high.value = this.high; // a finished drawing is added up as it looks, so its lines keep their weight (see `summed`)
    this.page.material = this.full.pen; gl.setRenderTarget(to); gl.render(this.sheet, this.nobody);
  }
  // Pictures are added up as light, drawings as ink on paper.
  get summed() { return this.ink < 1 ? 1 : 0; }
  _drop(name) { this[name]?.depthTexture?.dispose(); this[name]?.dispose(); this[name] = null; }
  // A rougher picture, for a device that can't keep up: only `part` of its points each way, spread over the whole.
  rough(camera, w, h, part) {
    const a = Math.max(2, Math.round(w * part)), b = Math.max(2, Math.round(h * part)), U = this.addU;
    if (!this.smallRt || this.smallRt.width !== a || this.smallRt.height !== b) { this.smallRt?.dispose(); this.smallRt = new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); }
    this.draw(camera, { to: this.smallRt, code: 1 });
    this._quiet(() => { U.a.value = this.smallRt.texture; U.k.value = 1; U.code.value = this.summed; U.size.value.set(w, h); this.page.material = this.full.show; this.gl.setRenderTarget(null); this.gl.render(this.sheet, this.nobody); U.size.value.set(0, 0); });
    this.gl.setRenderTarget(null);
  }
  // While nothing moves, picture after picture is added up, each a hair to the side: smooth edges, smooth shadows.
  // Returns false once there is nothing more to gain.
  refine(camera, w, h, most = 24) {
    if (this.still >= most) return false;
    const gl = this.gl, n = this.still, make = (type, depthBuffer) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    if (!this.sumRt || this.sumRt.width !== w || this.sumRt.height !== h) { this.sumRt?.dispose(); this.oneRt?.dispose(); this.sumRt = make(THREE.HalfFloatType, false); this.oneRt = make(THREE.HalfFloatType, true); }
    const jx = halton(n + 1, 2) - 0.5, jy = halton(n + 1, 3) - 0.5, was = gl.getRenderTarget();
    this.draw(camera, { to: this.oneRt, shift: [(jx * 2) / w, (jy * 2) / h], turn: n + 1, code: 1 });
    this._quiet(() => {
      if (!n) { gl.setRenderTarget(this.sumRt); gl.setClearColor(0, 0); gl.clear(true, false, false); }
      this.addU.a.value = this.oneRt.texture; this.addU.k.value = 1; this.addU.code.value = 0; this.page.material = this.full.add; gl.setRenderTarget(this.sumRt); gl.render(this.sheet, this.nobody);
    });
    gl.setRenderTarget(was); // what is laid over the picture next goes on the screen again
    this.still++;
    return true;
  }
  // Done with it: give the graphics card its memory back. (The shapes and pictures shared with another engine stay.)
  dispose() {
    for (const k of ["map", "day", "warm", "before", "light", "wasLight", "depths", "sunRt", "mirror", "sumRt", "oneRt", "smallRt", "seenRt", "seen4Rt", "tintRt"]) this._drop(k);
    for (const t of [this.now, this.lit, this.sunny, this.laid, this.plainAround]) t.dispose();
    for (const rows of [...Object.values(this.sets), ...[...this.kinds.values()].map((k) => k.rows)]) for (const g of rows.geos) g.dispose();
    for (const m of [...Object.values(this.mats), ...Object.values(this.full)]) m.dispose();
    this.page.geometry.dispose();
  }
  present(to = null) {
    this._quiet(() => { this.addU.a.value = this.sumRt.texture; this.addU.k.value = 1 / this.still; this.addU.code.value = this.summed; this.page.material = this.full.show; this.gl.setRenderTarget(to); this.gl.render(this.sheet, this.nobody); });
  }
}

const back = (q, x, y, z) => rotate(-q[0], -q[1], -q[2], q[3], x, y, z), forth = (q, x, y, z) => rotate(q[0], q[1], q[2], q[3], x, y, z);
function rotate(a, b, c, w, x, y, z) {
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  return [x + w * tx + b * tz - c * ty, y + w * ty + c * tx - a * tz, z + w * tz + a * ty - b * tx];
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unitOf = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export { linear, cross, unitOf, UNITS };
