// W in colour: red where it is above nothing, blue where below, the page's own colour
// where it is nothing.  Each pane's W is a texture of one number to a lattice place, and
// the graphics card does no physics here: it draws a smooth surface through the numbers
// (a cubic through four each way, where a straight line through two would show the
// lattice as facets) and colours it.
//
// Lattice place i stands at i/nx of the box's width and momentum j at j/np of its
// height, the lowest momentum at the bottom.  In x the box may be a ring, and the surface
// then runs on from its last place to its first; elsewhere it is held level past the
// last place.
//
// A pane whose state the graphics card itself carries (card.js) has its W on the card
// already, in a texture of that program's own shape, two rows of W to a row of texels
// (cardshaders.js): it is drawn from there (`use`), and nothing is sent or copied.
//
// Where there is no WebGL 2 the same is done in JavaScript, a pixel to a lattice place,
// and the browser stretches it: coarser, and the same picture.

import { GAMMA } from './palette.js';

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = 0.5 * aPos + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
uniform highp sampler2D uW;
uniform vec2 uSize;          // the lattice's sides
uniform vec4 uPart;          // the part of the box that is shown: where it begins, and how much of it, as shares
uniform float uGain;         // one over the greatest |W| to be shown
uniform float uGamma;
uniform vec3 uBack, uPlus, uMinus;
uniform bool uRing;
uniform bool uPaired;        // the texture is the card's own: row 2J in the red of its row J, row 2J + 1 in the green
in vec2 vUv;
out vec4 colour;

float at(int i, int j) {
  int nx = int(uSize.x), np = int(uSize.y);
  i = uRing ? ((i % nx) + nx) % nx : clamp(i, 0, nx - 1);
  j = clamp(j, 0, np - 1);
  if (!uPaired) return texelFetch(uW, ivec2(i, j), 0).r;
  vec4 t = texelFetch(uW, ivec2(i, j >> 1), 0);
  return (j & 1) == 0 ? t.r : t.g;
}

// The cubic through four equally spaced values that has, at each of the middle two, the
// slope of the chord across it (Catmull and Rom): the weights of the four, t of the way
// from the second to the third.
vec4 weights(float t) {
  float t2 = t * t, t3 = t2 * t;
  return vec4(-0.5 * t3 + t2 - 0.5 * t, 1.5 * t3 - 2.5 * t2 + 1.0, -1.5 * t3 + 2.0 * t2 + 0.5 * t, 0.5 * t3 - 0.5 * t2);
}

void main() {
  vec2 f = (uPart.xy + vUv * uPart.zw) * uSize;
  ivec2 b = ivec2(floor(f));
  vec4 wx = weights(f.x - float(b.x)), wy = weights(f.y - float(b.y));
  float v = 0.0;
  for (int dj = 0; dj < 4; dj++) {
    float row = 0.0;
    for (int di = 0; di < 4; di++) row += wx[di] * at(b.x + di - 1, b.y + dj - 1);
    v += wy[dj] * row;
  }
  float a = clamp(pow(abs(v) * uGain, uGamma), 0.0, 1.0);
  colour = vec4(mix(uBack, v > 0.0 ? uPlus : uMinus, a), 1.0);
}`;

export class Plane {
  /** `plain`: draw in JavaScript though there is a graphics card (?card=0, for the check). */
  constructor(canvas, plain = false) {
    this.canvas = canvas;
    this.W = 1; this.H = 1; this.dpr = 1;
    this.slots = new Map();              // a pane's name → what it shows: { nx, np, texture or image }
    const gl = plain ? null : canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    this.gl = gl;
    if (gl) this.#setUp(gl); else this.ctx = canvas.getContext('2d');
  }

  /** Whether the graphics card is drawing, or JavaScript. */
  get card() { return !!this.gl; }

  #setUp(gl) {
    const compile = (type, source) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    this.prog = prog;
    this.u = {};
    for (const name of ['uW', 'uSize', 'uPart', 'uGain', 'uGamma', 'uBack', 'uPlus', 'uMinus', 'uRing', 'uPaired']) this.u[name] = gl.getUniformLocation(prog, name);
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const at = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  }

  /** After the context was lost and has come back: nothing made in it is there any more. */
  restore() {
    this.slots.clear();
    if (this.gl) this.#setUp(this.gl);
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
  }

  /** Gives a pane its W: nx by np numbers, a row to a momentum. */
  set(name, W, nx, np) {
    let slot = this.slots.get(name);
    if (!slot) { slot = { nx: 0, np: 0 }; this.slots.set(name, slot); }
    slot.nx = nx; slot.np = np; slot.W = W; slot.paired = false;
    const gl = this.gl;
    if (!gl) { slot.stale = true; return; }
    // (The texture is the plane's own, of the size last sent into it.)
    const fresh = slot.ownX !== nx || slot.ownP !== np;
    slot.ownX = nx; slot.ownP = np;
    if (!slot.own) {
      slot.own = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, slot.own);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    } else gl.bindTexture(gl.TEXTURE_2D, slot.own);
    slot.texture = slot.own;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, nx, np, 0, gl.RED, gl.FLOAT, W);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nx, np, gl.RED, gl.FLOAT, W);
  }

  /** Gives a pane the texture its W is in already, on the card, in the card's own shape. */
  use(name, texture, nx, np) {
    let slot = this.slots.get(name);
    if (!slot) { slot = {}; this.slots.set(name, slot); }
    slot.nx = nx; slot.np = np; slot.W = null; slot.texture = texture; slot.paired = true;
  }

  /**
   * Draws each of `list`, { name, rect: { x, y, w, h } in CSS pixels, ring, top, part },
   * `top` being the |W| that is shown at full strength and `part` the part of the box that
   * the rectangle shows, [from, from, share, share] in x and p (all of it: [0, 0, 1, 1]);
   * the rest of the canvas is left clear.
   */
  draw(list, colours) {
    const { gl, dpr } = this;
    if (!gl) { this.#drawPlain(list, colours); return; }
    // The screen, whatever was last drawn into: a state the card carries is kept, in
    // this same context, in textures that are drawn into as well (card.js).
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.uniform1f(this.u.uGamma, GAMMA);
    gl.uniform3fv(this.u.uBack, colours.back); gl.uniform3fv(this.u.uPlus, colours.plus); gl.uniform3fv(this.u.uMinus, colours.minus);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.u.uW, 0);
    for (const { name, rect, ring, top, part = [0, 0, 1, 1] } of list) {
      const slot = this.slots.get(name);
      if (!slot || !slot.texture) continue;
      const x = Math.round(rect.x * dpr), w = Math.round((rect.x + rect.w) * dpr) - x;
      const yTop = Math.round(rect.y * dpr), h = Math.round((rect.y + rect.h) * dpr) - yTop;
      gl.viewport(x, this.canvas.height - yTop - h, w, h);
      gl.bindTexture(gl.TEXTURE_2D, slot.texture);
      gl.uniform2f(this.u.uSize, slot.nx, slot.np);
      gl.uniform4fv(this.u.uPart, part);
      gl.uniform1f(this.u.uGain, 1 / top);
      gl.uniform1i(this.u.uRing, ring ? 1 : 0);
      gl.uniform1i(this.u.uPaired, slot.paired ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  #drawPlain(list, colours) {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.imageSmoothingEnabled = true;
    for (const { name, rect, top, part = [0, 0, 1, 1] } of list) {
      const slot = this.slots.get(name);
      if (!slot || !slot.W) continue;
      const { nx, np, W } = slot;
      if (!slot.image || slot.image.width !== nx || slot.image.height !== np) {
        slot.image = new ImageData(nx, np);
        slot.sheet = new OffscreenCanvas(nx, np);
        slot.stale = true;
      }
      if (slot.stale || slot.top !== top || slot.back !== colours.back) {
        const px = slot.image.data;
        for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) {
          const v = W[j * nx + i], a = Math.min(1, Math.abs(v / top) ** GAMMA), tint = v > 0 ? colours.plus : colours.minus;
          const o = 4 * ((np - 1 - j) * nx + i);
          for (let c = 0; c < 3; c++) px[o + c] = 255 * (colours.back[c] + (tint[c] - colours.back[c]) * a);
          px[o + 3] = 255;
        }
        slot.sheet.getContext('2d').putImageData(slot.image, 0, 0);
        slot.stale = false; slot.top = top; slot.back = colours.back;
      }
      // A lattice place is a point, not a tile: the sheet's pixel centres go on the places.
      ctx.save();
      ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();
      // (The whole sheet is drawn at the size that puts the part wanted in the rectangle.)
      const w = rect.w / part[2], h = rect.h / part[3], cw = w / nx, ch = h / np;
      ctx.drawImage(slot.sheet, rect.x - part[0] * w - cw / 2, rect.y - (1 - part[1] - part[3]) * h + ch / 2, w, h);
      ctx.restore();
    }
  }

  /** The colour drawn at a point of the window, [r, g, b] from 0 to 255: for the check. */
  pixel(x, y) {
    const px = new Uint8Array(4), { gl, dpr } = this;
    if (gl) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (gl) gl.readPixels(Math.round(x * dpr), this.canvas.height - 1 - Math.round(y * dpr), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    else px.set(this.ctx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data);
    return [px[0], px[1], px[2], px[3]];
  }
}
