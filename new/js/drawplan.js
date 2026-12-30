// A floor plan that draws itself, at the top of the landing page and in the room of the Slab Oak page: the walls first,
// then the cabinets around the room, then the rug. Two pictures go in (js/roomsketch.js makes them): the drawing, and
// a map of when each spot of it is drawn.
const VERT = "#version 300 es\nin vec2 p; out vec2 v; void main() { v = vec2(p.x, 1.0 - p.y); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }";
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D plan, map; uniform float drawn; uniform vec3 paper; in vec2 v; out vec4 color;
void main() { color = vec4(mix(paper, texture(plan, v, -0.6).rgb, smoothstep(0.0, 0.07, drawn * 1.09 - texture(map, v).r)), 1.0); }`;

const picture = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} is missing`);
  // no color conversion: the map holds times, not colors
  return createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
};

// Returns { draw(drawn), free() }; throws when the browser cannot do it, and the page simply shows the plan.
export async function drawPlan(canvas, { plan, map, paper }) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  if (!gl) throw new Error("no WebGL 2");
  const pics = await Promise.all([plan, map].map(picture));
  const prog = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("the plan's shader failed");
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  ["plan", "map"].forEach((name, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pics[i]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, i ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    if (!i) gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(prog, name), i);
    pics[i].close();
  });
  gl.uniform3fv(gl.getUniformLocation(prog, "paper"), paper);
  const at = gl.getUniformLocation(prog, "drawn");
  let lost = false;
  canvas.addEventListener("webglcontextlost", () => { lost = true; });
  return {
    get lost() { return lost; },
    draw(drawn) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(at, drawn);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    free() { gl.getExtension("WEBGL_lose_context")?.loseContext(); },
  };
}
