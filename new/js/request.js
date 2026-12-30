// A request to Artisan in words: the email "Send to Artisan" opens, its subject, the shorter
// versions tried when it is too long for an email link, and what the statistics count of it.
// The page hands in what is being sent (see `req` below), so all of it runs, and is tested,
// without a browser.
//
// req = {
//   design,   the closet on screen
//   name,     its name in My designs ("" when it is not saved)
//   shots,    how many views the customer added for the PDF
//   sending,  null for the closet on screen, or the closets ticked in My designs (cartOf in library.js)
//   base,     the designer's address, to which each design's link is added
//   priced,   false for a guest, who has not been shown a price: then the email says so and carries none
// }
import { WALL_NAMES, wallGeometry, layoutName, finishText, isCustom, isWalk, shapeWalls, shapeBox, roomDepth, wallRef, activeWalls, problems, lineItems, partsList, totalPrice, encode, isModuleLine, islandOn, islandBox } from "./design.js";
import { money, exact, PRICES_ARE_SAMPLE } from "./pricing.js";
import { fmtIn } from "./units.js";
import { fitMailto } from "./mail.js";

export const roomText = (d) => (isCustom(d)
  ? `Custom room, ${d.shape.ids.length} walls, ${fmtIn(shapeBox(d).W)} × ${fmtIn(shapeBox(d).D)} overall`
  : `${fmtIn(d.walls.back.width)} wide${isWalk(d) ? ` × ${fmtIn(roomDepth(d))} deep` : ""}`);

export { isModuleLine };

// Where the island stands and which way it faces (a quarter turn at a time, as the Turn button does it).
const FACES = ["away from the back wall", "to the right", "toward the back wall", "to the left"];
export function islandLine(d) {
  const b = islandBox(d), n = (v) => +v.toFixed(2);
  return `Island (kitchen cabinets, no countertop): ${n(b.x[1] - b.x[0])}" x ${n(b.z[1] - b.z[0])}" at ${n(b.x[0])}" from the left, ${n(b.z[0])}" from the back, ${d.island.two ? "side 1" : "fronts"} facing ${FACES[d.island.rot]}`;
}

// The address that opens a design in the designer.
export const designLink = (base, d) => `${base}#${encode(d)}`;

// The problems of what is being sent, as the Send window lists them: with the closet's name in
// front when there are several.
export function requestProblems({ design, sending }) {
  const n = sending?.cards.length;
  return sending ? sending.cards.flatMap((c) => problems(c.design).map((p) => (n > 1 ? `${c.name}: ${p}` : p))) : problems(design);
}

// The problems in one line, for an email too long to list them: how many, and in which closet.
function problemCount({ design, sending }) {
  const n = sending?.cards.length;
  if (!(n > 1)) {
    const k = problems(sending ? sending.cards[0].design : design).length;
    return `PROBLEMS TO SORT OUT: ${k}. The design link shows ${k === 1 ? "it" : "them"}.`;
  }
  const each = sending.cards.map((c) => [c.name, problems(c.design).length]).filter(([, k]) => k);
  return `PROBLEMS TO SORT OUT: ${each.map(([name, k]) => `${k} in ${name}`).join("; ")}. The design links show them.`;
}

// The lines that describe one closet in the email.
// (The link to open the design goes at the top of the email, where a cut can't reach it.)
export function designLines(d, { parts = true, modules = true, priced = true } = {}) {
  const geo = wallGeometry(d);
  return [
    `Layout: ${layoutName(d)}`,
    `Color: ${finishText(d)}`,
    `Room: ${roomText(d)}, ceiling ${d.ceiling}"${d.slope ? `, sloping down to ${d.slope.knee}" at the ${WALL_NAMES[d.slope.wall].toLowerCase()} over ${d.slope.run}"` : ""}`,
    ...(isCustom(d) ? shapeWalls(d).map((w) => `${WALL_NAMES[w.k]}: ${+w.len.toFixed(2)}"`) : []),
    ...d.openings.filter((o) => isWalk(d) || isCustom(d) || o.wall === "back").map((o) => `${o.kind === "window" ? "Window" : "Door"} on ${wallRef(o.wall)}: ${o.w}" x ${o.h}", ${o.at}" from ${isCustom(d) ? "its start" : `the ${o.wall === "left" || o.wall === "right" ? "back" : "left"}`}${o.kind === "window" ? `, sill ${o.sill}"` : ""}`),
    ...d.obstacles.map((b) => `${b.kind === "column" ? "Column" : `Soffit (bottom ${b.bottom}")`}: ${b.w}" x ${b.d}" at ${b.x}" from the left, ${b.z}" from the back`),
    ...(islandOn(d) ? [islandLine(d)] : []),
    ...activeWalls(d).map((k) => `${WALL_NAMES[k]} cabinets: ${+geo[k].space.toFixed(2)}" of wall (${geo[k].free}" left open)`),
    ...(problems(d).length ? [``, `PROBLEMS TO SORT OUT`, ...problems(d).map((p) => `- ${p}`)] : []),
    ...(modules ? [``, `CABINETS`, ...lineItems(d).map((it) => `- ${it.code}  (${it.wall}, ${it.name})${priced ? `  ${exact(it.price)}` : ""}`)] : []),
    ...(parts ? [``, `PARTS`, ...partsList(d).map((p) => `- ${p.part} x${p.qty}`)] : []),
    ...(priced ? [``, `Estimated MSRP: ${exact(totalPrice(d))}${PRICES_ARE_SAMPLE ? " (sample prices)" : ""}`] : []),
  ];
}

// The email. The contact details, the total, the notes and the link to each design come first,
// so an email app that cuts a long link short only loses detail the links already carry.
// `parts: false` / `modules: false` leave those lists out, for a request too long for an email link;
// `details: false` leaves out everything about the closets but their names, links and problems.
// The problems always go, because the Send window tells the customer Artisan will see them in the
// email: listed one by one, or, in the very last version tried (`listed: false`), counted, for
// the design links to show.
export function summaryText(form, req, { parts = true, modules = true, details = true, listed = true } = {}) {
  const { design, name, shots, sending, base, priced = true } = req;
  const n = sending?.cards.length;
  const link = (d) => designLink(base, d);
  const sample = PRICES_ARE_SAMPLE ? " (sample prices)" : "";
  const one = n > 1 ? "" : sending ? sending.cards[0].name : name; // the name of the one closet sent, if it has one
  const issues = details ? [] : requestProblems(req);
  const lines = [
    n > 1 ? `${n} closet designs from the website` : `New closet design from the website`,
    ``,
    `Name: ${form.name}`, `Email: ${form.email}`, `Phone: ${form.phone || "-"}`, `ZIP: ${form.zip || "-"}`,
    ``,
    !priced ? "Sent as a guest. The customer has not been shown a price." : n > 1 ? `TOTAL FOR ALL ${n} CLOSETS: ${exact(sending.total)}${sample}` : `Estimated MSRP: ${exact(sending ? sending.total : totalPrice(design))}${sample}`,
    !sending && shots ? `Views saved for the PDF: ${shots}` : "",
    form.notes ? `Notes: ${form.notes}` : "",
    ...(n > 1
      ? [`OPEN THE DESIGNS`, ...sending.cards.map((c, i) => `${i + 1}. ${c.name}: ${link(c.design)}`)]
      : [`Open the design: ${link(sending ? sending.cards[0].design : design)}`]),
    ...(parts && modules ? [] : [``, `(The ${!details ? "closet details are" : modules ? "parts lists are" : "cabinet and parts lists are"} left out to keep this email short. The design ${n > 1 ? "links above have" : "link above has"} everything.)`]),
    ``,
    ...(!details ? [one ? `\nDesign: ${one}` : "", ...(!issues.length ? [] : listed ? [`PROBLEMS TO SORT OUT`, ...issues.map((p) => `- ${p}`)] : [problemCount(req)])] : sending
      ? [
          ...sending.cards.flatMap((c, i) => [``, n > 1 ? `CLOSET ${i + 1} OF ${n}: ${c.name}` : `Design: ${c.name}`, ...designLines(c.design, { parts: parts && n === 1, modules, priced })]),
          ...(n > 1 && parts ? [``, `PARTS FOR ALL ${n} CLOSETS`, ...sending.parts.map((p) => `- ${p.part} x${p.qty}`)] : []),
        ]
      : [name ? `Design: ${name}` : "", ...designLines(design, { parts, modules, priced })]),
  ];
  return lines.filter((l) => l !== "").join("\n").replace(/\n(TOTAL FOR ALL|Sent as a guest|OPEN THE|Open the design|PROBLEMS|CABINETS|PARTS|Layout|Estimated|CLOSET \d|\(The )/g, "\n\n$1");
}

// The versions of the email, fullest first: without the parts lists, then without the cabinet
// lists too, then with the contact details, the total, the notes, the design links and the
// problems alone, and last with the problems counted instead of listed (Artisan rebuilds the rest
// from the links, which every version carries).
export const LEVELS = [{}, { parts: false }, { parts: false, modules: false }, { parts: false, modules: false, details: false }, { parts: false, modules: false, details: false, listed: false }];

export function requestSubject(form, { design, sending, priced = true }) {
  const n = sending?.cards.length;
  return `${n > 1 ? `${n} closet designs` : "Closet design"}: ${form.name}${priced ? ` · ${money(sending ? sending.total : totalPrice(design))}` : ""}`;
}

// What Send does with a filled-in form: the email link (the fullest version that fits in `max`
// characters, or null when none does), the whole text to copy instead, and what the statistics
// record. A request is counted as sent only when the email app is opened with it; one that is too
// long is counted apart ("long"), so the shop can see how often that happens. Neither carries the
// name, email, phone, ZIP or notes: only how big the request is.
export function planRequest(form, req, { to, max }) {
  const { design, sending } = req;
  const subject = requestSubject(form, req);
  const full = summaryText(form, req);
  const link = fitMailto({ to, cc: form.email, subject }, LEVELS.map((o, i) => (i ? summaryText(form, req, o) : full)), max);
  const size = { closets: sending?.cards.length || 1, total: sending ? sending.total : totalPrice(design), modules: sending ? sending.modules : lineItems(design).filter(isModuleLine).length };
  return {
    subject, full, link,
    text: `To: ${to}\nSubject: ${subject}\n\n${full}`,
    stats: link
      ? { kind: "send", data: size }
      : { kind: "long", data: size },
  };
}
