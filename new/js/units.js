// Inches written the way a tape measure reads: 47 1/4" (3' 11 1/4").
function frac(x) {
  const sixteenths = Math.round(x * 16);
  let whole = Math.floor(sixteenths / 16), rest = sixteenths % 16;
  if (!rest) return `${whole}`;
  let den = 16;
  while (rest % 2 === 0) { rest /= 2; den /= 2; }
  return whole ? `${whole} ${rest}/${den}` : `${rest}/${den}`;
}

// A drawing label that would be wider than `room` (drawing inches) is squeezed to fit: the letters get
// narrower, their height stays. `size` is the label's font size from css/app.css. The closet codes in
// Inter average 0.61 em a letter (measured in the page); 0.64 leaves a little slack.
export const fitText = (text, room, size) =>
  (String(text).length * size * 0.64 > room ? ` textLength="${+Math.max(1, room).toFixed(2)}" lengthAdjust="spacingAndGlyphs"` : "");

// An open stretch of a wall on a drawing: the number alone where the word would run over its ends.
export const openWords = (len) => (len < 12 ? `${len}"` : `${len}" open`);

export function fmtIn(inches, { feet = true } = {}) {
  const n = Math.round(Math.abs(inches) * 16) / 16; // to the sixteenth first, so 95.98" is 8', not 7' 12"
  const main = `${frac(n)}"`;
  if (!feet || n < 12) return main;
  const ft = Math.floor(n / 12), rem = n - ft * 12;
  return `${main} (${ft}'${rem >= 1 / 32 ? ` ${frac(rem)}"` : ""})`;
}
