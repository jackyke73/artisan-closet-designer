// The message bar of the designer (toast() in app.js) and what the designer says as it opens.
// The rules are worked out here, apart from the page, so that they can be tested without a browser.
// app.js measures the page and passes plain numbers in.

// At or below this width the picture is not beside the panels: the page is one column that scrolls.
export const ONE_COLUMN = 720;

// The strip of the window a message may use, side to side. Where the picture stands beside the
// panels it is the picture's width, so that a message never lies on the panels' controls, less
// the part an options panel standing over the picture takes (`beside`: rectangles). In one column
// it is the whole window, less a margin at each side. `picture` says which of the two it is.
// (`least`: narrower than this, a message would be a column of single words.)
export function messageBand(vw, stage, beside = [], margin = 16, least = 200) {
  const whole = { left: margin, right: vw - margin, picture: false };
  if (vw <= ONE_COLUMN || !stage) return whole;
  let band = { left: Math.max(stage.left, 0) + margin, right: Math.min(stage.right, vw) - margin, picture: true };
  for (const r of beside) {
    if (r.right <= band.left || r.left >= band.right) continue;
    const before = { left: band.left, right: Math.min(band.right, r.left - margin), picture: true };
    const after = { left: Math.max(band.left, r.right + margin), right: band.right, picture: true };
    const wider = before.right - before.left >= after.right - after.left ? before : after;
    if (wider.right - wider.left >= least) band = wider;
  }
  return band.right - band.left >= least ? band : whole;
}

const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// How far up from the bottom of the window a message `h` tall, spanning `left`..`right`, has to
// sit so that it lies on none of the controls in `avoid` (rectangles of controls that stay where
// they are on screen: the picture's tool bar or the drawings' zoom buttons, the options panel or
// the phone's options sheet). It starts `start` px up and climbs over each control it meets, but
// never above `ceiling` (the bottom of the top bar). Returns { bottom, clear }: clear is false
// when there is no such place; bottom is then the place where it covers the least.
export function messageBottom({ vh, h, left, right, avoid = [], ceiling = 0, start = 20, gap = 8 }) {
  const at = (bottom) => ({ left, right, top: vh - bottom - h, bottom: vh - bottom });
  const fits = (bottom) => at(bottom).top >= ceiling + gap || bottom === start;
  const tried = [];
  let bottom = start;
  for (let i = 0; i <= avoid.length && fits(bottom); i++) {
    const hit = avoid.filter((r) => overlaps(r, at(bottom)));
    if (!hit.length) return { bottom, clear: true };
    tried.push(bottom);
    bottom = vh - Math.min(...hit.map((r) => r.top)) + gap;
  }
  // Nowhere clear (a small window with the options sheet up, say): the place that covers least.
  const cover = (b) => avoid.reduce((sum, r) => sum + area(r, at(b)), 0);
  return { bottom: tried.reduce((best, b) => (cover(b) < cover(best) ? b : best), start), clear: false };
}

// A message with a button belongs to a moment, and its button must never act on another one.
// `at` is the moment the message was shown, `now` the moment it is; each is
// { person, design, change }: who is signed in, which design is open (and which time it was
// opened), and how many changes there have been (to the design or to My designs).
//   scope "change"  an Undo of one change, the text of one request, a "sign out without it":
//                   over at the next change, another design, or sign-out
//   scope "design"  "Keep the original": over when another design is open or the person signs out
//   no scope        news without a button of its own: over only when the person signs out
export function overtaken(scope, at, now) {
  if (at.person !== now.person) return true;
  if (!scope) return false;
  if (at.design !== now.design) return true;
  return scope === "change" && at.change !== now.change;
}

// What the designer has to say as it opens (no 3D, a shared design, a damaged link, a kept
// closet, the guided start's word when the tour closes) is said in one message, in the order it
// came, so that no part of it covers or replaces another. It stays until it is closed when there
// is more than one thing to read or any part must not be missed. null when there is nothing.
// `act`: the button that goes with one of them (toast() in app.js). A message with a button stays too.
export function openingWords(news) {
  const said = [];
  for (const n of news) if (n?.text && !said.some((s) => s.text === n.text)) said.push(n);
  if (!said.length) return null;
  const act = said.find((n) => n.act)?.act;
  return { text: said.map((n) => n.text).join(" "), stay: !!act || said.length > 1 || said.some((n) => n.stay), ...(act ? { act } : {}) };
}

// Escape closes one thing at a time. A message with a button is put away by Escape only when none
// of these is open: Escape belongs to them first (they close on their own Escape handlers).
export const ESCAPE_FIRST = "dialog[open], #ctx:not([hidden]), #fly:not([hidden]), #tip:not([hidden]), #tour:not([hidden]), .acct-menu:not([hidden])";
