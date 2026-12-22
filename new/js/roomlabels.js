// The names of the cabinets in the finished room: around its floor plan, each with a pointer to its cabinet,
// and pinned to the cabinets themselves on the walk through it. Names, codes and widths come from the design
// itself, so they always say what the designer and the price list say.
import { finishedRoom } from "./rooms.js";
import { moduleInfo, lineItems } from "./design.js";

// Around the plan, in the order the plan is drawn: clockwise from the left of the door. `to` is where the
// pointer touches, `end` where it leaves the name, just outside the walls, at the height the plan is cut
// (inches: x from the left wall, y up, z from the back wall). Two cabinets of a kind side by side share a name.
const TOP = 88;
const NAMES = [
  { units: ["left2"], side: "left", to: [[8, 114]], end: [-15, 114] },
  { units: ["left1"], side: "left", to: [[8, 84]], end: [-15, 84] },
  { units: ["left0"], side: "left", to: [[8, 54]], end: [-15, 54] },
  { units: ["left"], side: "up", to: [[14, 8]], end: [14, -15] },
  { units: ["back0", "back1"], side: "up", to: [[54, 8], [90, 8]], end: [72, -15] },
  { units: ["right"], side: "up", to: [[130, 8]], end: [130, -15] },
  { units: ["right0"], side: "right", to: [[136, 54]], end: [159, 54] },
  { units: ["right1"], side: "right", to: [[136, 84]], end: [159, 84] },
  { units: ["right2"], side: "right", to: [[136, 114]], end: [159, 114] },
];

// On the walk: where each label's pin sits, at which stop it shows, and which way its tag stands off the pin.
// The main cabinet of each stop comes first: where there is no room for all the tags, the later ones stay away.
const PINS = [
  { unit: "back0", stop: "back", at: [54, 62, 15.9], tag: "up" },
  { unit: "left", stop: "back", at: [30, 47.5, 15.8], tag: "up" },
  { unit: "right", stop: "back", at: [118, 61.5, 15.8], tag: "up" },
  { unit: "left0", stop: "left", at: [15.2, 46.4, 54], tag: "up" },
  { unit: "left1", stop: "left", at: [17, 60, 82], tag: "up" },
  { unit: "left", stop: "left", at: [27, 46.4, 15.2], tag: "down", wide: true },
  { unit: "left2", stop: "left", at: [15.2, 61.5, 100], tag: "up", wide: true },
  { unit: "right0", stop: "right", at: [129, 62, 54], tag: "up" },
  { unit: "right1", stop: "right", at: [128, 47.5, 79], tag: "up" },
  { unit: "right", stop: "right", at: [118, 47.6, 15.2], tag: "up", wide: true },
];

// What one place in the room holds: its name, its catalog code and its size in inches.
function reader() {
  const d = finishedRoom(), items = lineItems(d);
  return (unit) => {
    const corner = d.corners[unit];
    const m = corner ? null : d.walls[unit.slice(0, -1)].modules[+unit.at(-1)];
    const { code, name } = corner ? items.find((i) => i.wall.toLowerCase().startsWith(`${unit} wall corner`)) : moduleInfo(m);
    const size = corner ? Number(corner.code.slice(2, 4)) : m.w;
    return { name, code, size: corner ? `${size}" × ${size}"` : `${size}"` };
  };
}

export function planNames() {
  const what = reader();
  return NAMES.map(({ units, side, to, end }) => {
    const { name, code, size } = what(units[0]);
    return { units, side, name, code, size: units.length > 1 ? `${units.length} × ${size}` : size, to: to.map(([x, z]) => [x, TOP, z]), end: [end[0], TOP, end[1]] };
  });
}

export function roomLabels() {
  const what = reader();
  return PINS.map((pin) => {
    const { name, code, size } = what(pin.unit);
    return { ...pin, name, code, size: size.includes("×") ? size : `${size} wide` };
  });
}
