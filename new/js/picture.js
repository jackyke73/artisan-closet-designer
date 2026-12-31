// "Save image": the shapes a picture can have, where its frame stands over the 3D view, how many pixels the file
// gets and what it is called. Plain numbers, so it is tested without a browser; js/app.js draws the frame.

// `a`: width over height. The first one is what a picture starts as.
export const SHAPES = {
  square: { name: "Square", a: 1 },
  tall: { name: "Portrait", a: 4 / 5 },
  wide: { name: "Landscape", a: 3 / 2 },
};

// The frame, as large as it goes in a view `W` by `H` pixels that keeps `t` at the top and `b` at the foot for the
// controls, with a margin (`side`) left and right.
export function frameIn(W, H, a, { t = 0, b = 0, side = 16 } = {}) {
  const roomW = Math.max(40, W - 2 * side), roomH = Math.max(40, H - t - b);
  const w = Math.floor(Math.min(roomW, roomH * a)), h = Math.round(w / a);
  return { x: Math.round((W - w) / 2), y: Math.round(t + (roomH - h) / 2), w, h };
}

// How much of each edge of the view lies outside the frame (ClosetScene.setInsets).
export const around = (f, W, H) => ({ l: f.x, r: W - f.x - f.w, t: f.y, b: H - f.y - f.h });

// A browser inside another app (someone taps a link in WeChat or Instagram, say) saves no files for a page and has no print
// window. `agent` is its user agent text.
export const inApp = (agent = "") => /MicroMessenger|FBAN|FBAV|Instagram|\bLine\/|BytedanceWebview|musical_ly|KAKAOTALK|LinkedInApp|Snapchat|; wv\)/i.test(agent);

// The file: "Master closet" becomes artisan-master-closet.jpg, a closet without a name artisan-closet.jpg.
export function fileName(name = "") {
  const words = String(name).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return `artisan-${words || "closet"}.jpg`;
}
