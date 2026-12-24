// The pond kept on the graphics card.  It does what a Pond of physics/water.js does, by
// the programs of pondshaders.js, and has the same methods, so that PondMap can hold
// either.  It keeps a Pond of the same size beside it, for everything that is worked out
// once or in double precision and sent across as a texture: the tables that depend on
// the water and the step, the sines and cosines (see pondshaders.js for why), and a
// pond's beginnings, at rest or in a steady motion.

import { Pond } from '../physics/water.js';
import { VERTEX } from './shaders.js';
import { STEP, SHIFT, FFT, SPONGE, SHOW } from './pondshaders.js';

const SHOW_UNIFORMS = ['uN', 'uSurface', 'uOrigin', 'uCell', 'uGain', 'uSlope', 'uBack', 'uCrest', 'uTrough', 'uLight', 'uRelief'];
const PROGRAMS = {
  step: [STEP, ['uN', 'uState', 'uP', 'uS', 'uLine', 'uFingers', 'uPush']],
  shift: [SHIFT, ['uN', 'uState', 'uLine']],
  fft: [FFT, ['uN', 'uSrc', 'uLine', 'uAxis', 'uHalf', 'uStride', 'uBits', 'uFirst', 'uSign', 'uScale']],
  sponge: [SPONGE, ['uN', 'uSrc', 'uLine']],
};

/**
 * Compiles the pond's programs for a context: { show } to paint a surface, which any
 * WebGL 2 can do, and { step, shift, fft, sponge } to keep the pond itself, which needs
 * pictures of floating-point numbers to draw into, and is left out where there are none.
 * Null if nothing compiles.
 */
export function pondPrograms(gl) {
  if (!gl) return null;
  const compile = (type, source) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const build = (vertex, fragment, uniforms) => {
    const prog = gl.createProgram();
    gl.attachShader(prog, vertex);
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    const u = {};
    for (const id of uniforms) u[id] = gl.getUniformLocation(prog, id);
    return { prog, u };
  };
  const out = { keeps: false };
  let vertex;
  try {
    vertex = compile(gl.VERTEX_SHADER, VERTEX);
    out.show = build(vertex, SHOW, SHOW_UNIFORMS);
  } catch (err) {
    console.warn('The pond is drawn without the graphics card: its shader did not compile.', err);
    return null;
  }
  if (gl.getExtension('EXT_color_buffer_float')) {
    try {
      for (const [name, [fragment, uniforms]] of Object.entries(PROGRAMS)) out[name] = build(vertex, fragment, uniforms);
      out.keeps = true;
    } catch (err) {
      console.warn('The pond stays in JavaScript: its shaders did not compile.', err);
    }
  }
  return out;
}

/** A texture of floating-point numbers, four to a texel, that is read texel by texel. */
function floatTexture(gl, width, height, data) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

/**
 * Paints a surface, held as the red of a texture of nx by ny texels, on the canvas:
 * `origin` is the canvas pixel, counted from the bottom left, at which grid point (0, 0)
 * lies; `cell` the pixels to a cell; `look` the colours and the light.
 */
export function showSurface(gl, show, texture, nx, ny, width, height, origin, cell, look) {
  const { prog, u } = show;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, width, height);
  gl.useProgram(prog);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.uniform1i(u.uSurface, 0);
  gl.uniform2i(u.uN, nx, ny);
  gl.uniform2f(u.uOrigin, origin[0], origin[1]);
  gl.uniform1f(u.uCell, cell);
  gl.uniform1f(u.uGain, look.gain);
  gl.uniform1f(u.uSlope, look.slope);
  gl.uniform3fv(u.uBack, look.back);
  gl.uniform3fv(u.uCrest, look.crest);
  gl.uniform3fv(u.uTrough, look.trough);
  gl.uniform1f(u.uLight, look.light);
  gl.uniform1f(u.uRelief, look.relief);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** A surface worked out in JavaScript, sent to the card to be painted there. */
export class Surface {
  constructor(gl, nx, ny) {
    this.gl = gl; this.nx = nx; this.ny = ny;
    this.data = new Float32Array(4 * nx * ny);
    this.texture = floatTexture(gl, nx, ny, null);
  }
  send(heights) {
    const { gl, data } = this;
    for (let m = 0; m < heights.length; m++) data[4 * m] = heights[m];
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.nx, this.ny, gl.RGBA, gl.FLOAT, data);
  }
  dispose() { this.gl.deleteTexture(this.texture); }
}

export class PondGL {
  constructor(gl, programs, nx, ny, dx, options) {
    this.gl = gl; this.programs = programs;
    this.nx = nx; this.ny = ny; this.dx = dx;
    this.ref = new Pond(nx, ny, dx, options);
    this.patch = this.ref.patch;
    // Three textures of the state's size: one is the state, two are room to work in.
    this.tex = [0, 1, 2].map(() => floatTexture(gl, nx, ny, null));
    this.fbo = this.tex.map((t) => {
      const f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return f;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.state = 0;                           // which of the three holds the state
    const n = nx * ny, s = new Float32Array(4 * n);
    for (let m = 0; m < n; m++) s[4 * m] = this.ref.S[m];
    this.S = floatTexture(gl, nx, ny, s);
    this.tables = new Map();                  // the oscillators' matrices as textures, by time step
    this.P = null;
    this.buf = new Float32Array(4 * n);

    // The textures of two rows: a number, or a complex one, for every column and for every row.
    this.long = Math.max(nx, ny);
    this.lineData = new Float32Array(4 * 2 * this.long);
    this.line = floatTexture(gl, this.long, 2, null);                  // rewritten for every shift
    this.places = floatTexture(gl, this.long, 8, null);                // and for every step: two rows a finger, four fingers
    this.push = new Float32Array(4);
    const turns = (count) => Float64Array.from({ length: count }, (_, i) => (i % 2 ? Math.sin : Math.cos)((2 * Math.PI * (i >> 1)) / count));
    this.roots = this.lineTexture(turns(nx), turns(ny), 2);            // e^(2πi j/n), for the transform
    this.sponges = new Map();                 // what the sponge leaves, by time step
  }

  get ox() { return this.ref.ox; }
  set ox(v) { this.ref.ox = v; }
  get oy() { return this.ref.oy; }
  set oy(v) { this.ref.oy = v; }
  at(i, j) { return this.ref.at(i, j); }

  /** Fills two rows of a line texture, `row` and the next: `per` numbers to an element (1 or 2), from x and y. */
  fill(target, x, y, per, row = 0) {
    const gl = this.gl, d = this.lineData, L = this.long;
    d.fill(0);
    for (let i = 0; i < x.length / per; i++) { d[4 * i] = x[per * i]; if (per === 2) d[4 * i + 1] = x[2 * i + 1]; }
    for (let j = 0; j < y.length / per; j++) { d[4 * (L + j)] = y[per * j]; if (per === 2) d[4 * (L + j) + 1] = y[2 * j + 1]; }
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, L, 2, gl.RGBA, gl.FLOAT, d);
  }
  lineTexture(x, y, per) {
    const t = floatTexture(this.gl, this.long, 2, null);
    this.fill(t, x, y, per);
    return t;
  }

  /** Frees what the card holds for this pond. */
  dispose() {
    const gl = this.gl;
    for (const t of [...this.tex, this.S, this.line, this.places, this.roots, ...this.tables.values(), ...this.sponges.values()]) gl.deleteTexture(t);
    for (const f of this.fbo) gl.deleteFramebuffer(f);
  }

  /** Runs a program over the whole grid, from the textures given into texture `to`. */
  pass(name, to, textures, set) {
    const gl = this.gl, { prog, u } = this.programs[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[to]);
    gl.viewport(0, 0, this.nx, this.ny);
    gl.useProgram(prog);
    gl.uniform2i(u.uN, this.nx, this.ny);
    let unit = 0;
    for (const [id, t] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(u[id], unit++);
    }
    if (set) set(gl, u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The state as the Pond beside it has it, sent across. */
  upload() {
    const gl = this.gl, { hr, hi, vr, vi } = this.ref, b = this.buf;
    for (let m = 0; m < this.nx * this.ny; m++) { b[4 * m] = hr[m]; b[4 * m + 1] = hi[m]; b[4 * m + 2] = vr[m]; b[4 * m + 3] = vi[m]; }
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.state]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.nx, this.ny, gl.RGBA, gl.FLOAT, b);
  }

  reset(...fingers) { this.ref.reset(...fingers); this.upload(); }
  steady(...fingers) { this.ref.steady(...fingers); this.upload(); }

  setStep(dt) {
    this.dt = dt;
    let t = this.tables.get(dt);
    if (!t) {
      this.ref.setStep(dt);
      t = floatTexture(this.gl, this.nx, this.ny, Float32Array.from(this.ref.P));
      this.tables.set(dt, t);
    }
    this.P = t;
  }

  step(x0, y0, x1, y1) {
    const fingers = x0 === undefined ? [] : typeof x0 === 'number' ? [[x0, y0, x1, y1, 1]] : x0;
    const to = (this.state + 1) % 3, ref = this.ref;
    fingers.forEach(([ax, ay, bx, by, push = 1], f) => {
      ref.phases(0.5 * (ax + bx), 0.5 * (ay + by));
      this.fill(this.places, ref.ex, ref.ey, 2, 2 * f);
      this.push[f] = push;
    });
    this.pass('step', to, { uState: this.tex[this.state], uP: this.P, uS: this.S, uLine: this.places }, (gl, u) => {
      gl.uniform1i(u.uFingers, fingers.length);
      gl.uniform1fv(u.uPush, this.push);
    });
    this.state = to;
  }

  shift(mx, my) {
    const to = (this.state + 1) % 3, ref = this.ref;
    ref.ox += mx * this.dx; ref.oy += my * this.dx;
    this.fill(this.line, ref.shiftLine(ref.mx, mx), ref.shiftLine(ref.my, my), 2);
    this.pass('shift', to, { uState: this.tex[this.state], uLine: this.line });
    this.state = to;
  }

  /**
   * Transforms texture `from`, each way in turn, using the two textures `a` and `b` to
   * work in (neither may be `from`); returns the one that holds the result.
   */
  transform(from, a, b, inverse) {
    let src = from, dst = a;
    for (const [axis, n] of [[0, this.nx], [1, this.ny]]) {
      const bits = Math.log2(n);
      for (let stage = 0; stage < bits; stage++) {
        const first = stage === 0, lastOne = stage === bits - 1;
        this.pass('fft', dst, { uSrc: this.tex[src], uLine: this.roots }, (gl, u) => {
          gl.uniform1i(u.uAxis, axis);
          gl.uniform1i(u.uHalf, 1 << stage);
          gl.uniform1i(u.uStride, n >> (stage + 1));
          gl.uniform1i(u.uBits, bits);
          gl.uniform1i(u.uFirst, first ? 1 : 0);
          gl.uniform1f(u.uSign, inverse ? 1 : -1);
          gl.uniform1f(u.uScale, inverse && lastOne ? 1 / n : 1);
        });
        src = dst; dst = src === a ? b : a;
      }
    }
    return src;
  }

  /** The other two of the three textures, given one. */
  others(i) { return [(i + 1) % 3, (i + 2) % 3]; }

  /** The surface where it lives: the number of the texture that holds it, the state left as it was. */
  surface() {
    const [a, b] = this.others(this.state);
    return this.transform(this.state, a, b, true);
  }

  absorb(dt) {
    const ref = this.ref, [a, b] = this.others(this.state);
    let left = this.sponges.get(dt);
    if (!left) {
      left = this.lineTexture(ref.spongeLine(this.nx, dt), ref.spongeLine(this.ny, dt), 1);
      this.sponges.set(dt, left);
    }
    const real = this.transform(this.state, a, b, true), damped = real === a ? b : a;
    this.pass('sponge', damped, { uSrc: this.tex[real], uLine: left });
    // The old state is not needed any more: it and the undamped picture are room to work in.
    this.state = this.transform(damped, this.state, real, false);
  }

  /** The surface's height at every grid point, read back from the card: for the check, not for every frame. */
  heights(out = new Float64Array(this.nx * this.ny)) {
    const gl = this.gl, real = this.surface();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo[real]);
    gl.readPixels(0, 0, this.nx, this.ny, gl.RGBA, gl.FLOAT, this.buf);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (let m = 0; m < out.length; m++) out[m] = this.buf[4 * m];
    return out;
  }

  show(width, height, origin, cell, look) {
    showSurface(this.gl, this.programs.show, this.tex[this.surface()], this.nx, this.ny, width, height, origin, cell, look);
  }
}

/**
 * How long this card takes over one run of one of the pond's programs on a grid of nx by
 * ny, in milliseconds: the transform's is run forty times between two bare textures, and
 * one texel read back, which makes the card finish before the clock is looked at.
 */
export function pondSpeed(gl, programs, nx, ny) {
  const tex = [0, 1].map(() => floatTexture(gl, nx, ny, null)), line = floatTexture(gl, Math.max(nx, ny), 2, null);
  const fbo = tex.map((t) => {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return f;
  });
  const { prog, u } = programs.fft, one = new Float32Array(4);
  gl.viewport(0, 0, nx, ny);
  gl.useProgram(prog);
  gl.uniform2i(u.uN, nx, ny);
  gl.uniform1i(u.uAxis, 0); gl.uniform1i(u.uHalf, 1); gl.uniform1i(u.uStride, 1); gl.uniform1i(u.uBits, 1);
  gl.uniform1i(u.uFirst, 0); gl.uniform1f(u.uSign, 1); gl.uniform1f(u.uScale, 1);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, line); gl.uniform1i(u.uLine, 1);
  gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uSrc, 0);
  const run = (passes) => {
    for (let i = 0; i < passes; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[i % 2]);
      gl.bindTexture(gl.TEXTURE_2D, tex[(i + 1) % 2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, one);
  };
  run(4);                                       // the first time through, the program is still being made ready
  const t0 = performance.now();
  run(40);
  const ms = (performance.now() - t0) / 40;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  for (const t of [...tex, line]) gl.deleteTexture(t);
  for (const f of fbo) gl.deleteFramebuffer(f);
  return ms;
}
