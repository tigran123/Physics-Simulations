// A quantum state kept on the graphics card, and carried there by the programs of
// cardshaders.js: what an Engine of physics/engine.js does on the lattice in JavaScript,
// in single numbers and some hundreds of times faster, which is what lets a lattice have
// a thousand places a side and more.
//
// The card is given what is worked out once, in double, by JavaScript
// (physics/cardtables.js, in the pane's worker): the first state, and for each step's
// length the cosines and sines of its angles.  After that everything stays on the card:
// the steps; the sums that the numbers and the densities are made of, of which only a
// line of n numbers comes back; and the picture, which plane.js draws straight from the
// texture the state is in.  So this must be made in the Plane's own WebGL context.
//
// The state is a texture of rows (cardshaders.js says what that is).  Of the five
// textures of that shape, two are the state and the room to transform it in, one keeps
// a state aside, and two hold the trial states by which the steps to a picture are
// settled.  They change places by their numbers, never by copying, but for the one kept
// aside.
//
// The context is the Plane's, and the Plane draws its picture in it between any two
// things done here.  So nothing here leaves a frame other than the screen's bound: a
// table of cosines once had the page's picture painted into it, and the card then
// turned W by colours.

import { VERTEX, FFT, TURN, COPY, ROWS, COLS, POWER, MISFIT, ADD, SCALE, VELOCITY, ARROWS, SIZE, MOST, WIND } from './cardshaders.js';
import { unpaired, roots as turns } from '../physics/cardtables.js';
import { blockOf } from '../physics/current.js';

const SOURCES = {
  fft: [FFT, ['uSrc', 'uRoots', 'uAxis', 'uHalf', 'uStride', 'uBits', 'uInverse', 'uEnd']],
  turn: [TURN, ['uSrc', 'uTable', 'uAxis', 'uN', 'uSign']],
  copy: [COPY, ['uSrc']],
  rows: [ROWS, ['uState', 'uN']],
  cols: [COLS, ['uState', 'uN']],
  power: [POWER, ['uSrc', 'uAxis', 'uN']],
  misfit: [MISFIT, ['uA', 'uB', 'uN']],
  add: [ADD, ['uSrc', 'uAxis', 'uGroup', 'uLimit']],
  scale: [SCALE, ['uSrc', 'uTable', 'uAxis', 'uN', 'uSign']],
  velocity: [VELOCITY, ['uState', 'uP']],
  arrows: [ARROWS, ['uJx', 'uJp', 'uN']],
  size: [SIZE, ['uJx', 'uJp', 'uN', 'uGroup', 'uBox']],
  most: [MOST, ['uSrc', 'uAxis', 'uGroup', 'uLimit']],
  wind: [WIND, ['uJx', 'uJp', 'uN', 'uMost', 'uBlock', 'uLeast']],
};
const made = new WeakMap();       // a context → its programs, each made when first wanted

/** After a context was lost: its programs are gone with it, and are made again when next wanted. */
export function cardForget(gl) { made.delete(gl); }

/** Whether this context can keep a state at all: it must be able to draw into textures of floating-point numbers. */
export function cardAble(gl) {
  return !!gl && !!gl.getExtension('EXT_color_buffer_float');
}

function program(gl, name) {
  let all = made.get(gl);
  if (!all) {
    all = { vao: gl.createVertexArray() };
    made.set(gl, all);
  }
  if (!all[name]) {
    const compile = (type, source) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(sh)}`);
      return sh;
    };
    all.vertex ??= compile(gl.VERTEX_SHADER, VERTEX);
    const [source, uniforms] = SOURCES[name], prog = gl.createProgram();
    gl.attachShader(prog, all.vertex);
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, source));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(prog)}`);
    const u = {};
    for (const id of uniforms) u[id] = gl.getUniformLocation(prog, id);
    all[name] = { prog, u };
  }
  return all[name];
}

/** A texture of floating-point numbers that is read texel by texel, filled if there is something to fill it with. */
function texture(gl, w, h, format, data = null) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format === gl.RG32F ? gl.RG : gl.RGBA, gl.FLOAT, data);
  return { tex, fbo: null, w, h };
}

/** One to draw into as well, with the frame it is drawn into through.  The screen's frame is left bound. */
function target(gl, w, h, format) {
  const t = texture(gl, w, h, format);
  t.fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
  t.whole = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}

/** The turns of a transform of length n (cardtables.js, roots), as a texture of one row. */
function roots(gl, n) { return texture(gl, n / 2, 1, gl.RG32F, turns(n)); }

function free(gl, t) { gl.deleteTexture(t.tex); if (t.fbo) gl.deleteFramebuffer(t.fbo); }

/**
 * How long this card takes over one stage of the transform for a lattice of n a side, in
 * milliseconds: run forty times between two bare textures, and one texel read back,
 * which makes the card finish before the clock is looked at.  A card that is not a card
 * (the software renderer of a browser without one) shows itself in the first four runs,
 * and is asked for no more.
 */
export function cardSpeed(gl, n) {
  const { prog, u } = program(gl, 'fft'), all = made.get(gl);
  const pair = [target(gl, n, n / 2, gl.RG32F), target(gl, n, n / 2, gl.RG32F)], root = roots(gl, n), one = new Float32Array(4);
  gl.bindVertexArray(all.vao);
  gl.viewport(0, 0, n, n / 2);
  gl.useProgram(prog);
  gl.uniform1i(u.uAxis, 0); gl.uniform1i(u.uHalf, 1); gl.uniform1i(u.uStride, 1); gl.uniform1i(u.uBits, 1);
  gl.uniform1i(u.uInverse, 0); gl.uniform1i(u.uEnd, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, root.tex); gl.uniform1i(u.uRoots, 1);
  gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uSrc, 0);
  const run = (passes) => {
    const t0 = performance.now();
    for (let i = 0; i < passes; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, pair[i % 2].fbo);
      gl.bindTexture(gl.TEXTURE_2D, pair[(i + 1) % 2].tex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, one);
    return (performance.now() - t0) / passes;
  };
  run(4);                                       // the first time through, the program is still being made ready
  let ms = run(4);
  if (ms < 5) ms = run(40);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  for (const t of [...pair, root]) free(gl, t);
  return ms;
}

export class Card {
  /** A lattice of n a side, in the context `gl`.  Throws if the card has not the memory for it. */
  constructor(gl, n) {
    this.gl = gl; this.n = n; this.bits = Math.log2(n);
    // Asked for again, each time: a context that was lost and has come back has forgotten what it was asked for.
    if (!cardAble(gl)) throw new Error('the graphics card cannot draw into textures of floating-point numbers');
    this.vao = (made.get(gl) || (program(gl, 'copy'), made.get(gl))).vao;
    this.P = {};
    for (const name of Object.keys(SOURCES)) this.P[name] = program(gl, name);
    while (gl.getError() !== gl.NO_ERROR);          // whatever was there before is not this lattice's doing
    this.R = [0, 1, 2, 3, 4].map(() => target(gl, n, n / 2, gl.RG32F));       // the textures of rows
    this.C = [0, 1].map(() => target(gl, n / 2, n, gl.RG32F));                // and of columns
    this.state = 0; this.work = 1; this.saved = 2; this.slots = { a: 3, b: 4 };
    this.roots = roots(gl, n);
    this.tables = new Map();                    // 'T:0.01' → a texture of cosines and sines
    this.lines = new Map();                     // the textures sums are taken down through
    this.tab = null;                            // the three tables of the step in force
    this.out = new Float32Array(4 * n);
    const whole = [...this.R, ...this.C].every((t) => t.whole);
    if (!whole || gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
      this.dispose();
      throw new Error(`the graphics card has not the room for a lattice of ${n} a side`);
    }
  }

  /** The texture the state is in, for the picture: of rows (cardshaders.js). */
  get texture() { return this.R[this.state].tex; }

  dispose() {
    const gl = this.gl;
    for (const t of [...this.R, ...this.C, this.roots, ...this.tables.values(), ...this.lines.values()]) if (t) free(gl, t);
    this.tables.clear(); this.lines.clear();
  }

  // ---- What it is given

  /** The state: pairs of rows, as physics/cardtables.js's paired() makes them. */
  load(pairs) {
    const gl = this.gl, n = this.n;
    gl.bindTexture(gl.TEXTURE_2D, this.R[this.state].tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n, n / 2, gl.RG, gl.FLOAT, pairs);
  }

  /**
   * A table (cardtables.js): the turns of a part of a step, four numbers to a texel, or
   * the current's chords, two.  Kept under its kind and factor.
   */
  table({ kind, factor, width, height, data, per = 4 }) {
    const gl = this.gl, key = `${kind}:${factor}`;
    if (this.tables.has(key)) return;
    this.tables.set(key, texture(gl, width, height, per === 2 ? gl.RG32F : gl.RGBA32F, data));
  }
  has(kind, factor) { return this.tables.has(`${kind}:${factor}`); }
  /**
   * Lets go of every table of turns but those of the steps named, [dt, …].  The
   * current's chords are of the engine, not of a step, and stay; with no step named,
   * the engine itself is another, and they go too.
   */
  keep(steps) {
    const wanted = new Set(steps.flatMap((dt) => [`T:${dt}`, `T:${dt / 2}`, `U:${dt}`]));
    for (const [key, t] of this.tables) {
      if (wanted.has(key) || (steps.length && key.startsWith('J'))) continue;
      free(this.gl, t); this.tables.delete(key);
    }
  }
  /** Whether the three tables a step of dt takes are here. */
  ready(dt) { return this.has('T', dt) && this.has('T', dt / 2) && this.has('U', dt); }

  /** Makes ready for steps of dt. */
  setStep(dt) {
    if (!this.ready(dt)) throw new Error(`the card has not the tables for a step of ${dt}`);
    this.tab = { whole: this.tables.get(`T:${dt}`), half: this.tables.get(`T:${dt / 2}`), pot: this.tables.get(`U:${dt}`) };
  }

  // ---- The passes

  #open() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  }
  #shut() { this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null); }

  /** Runs a program over `to` (or its first w by h texels), from the textures given. */
  #pass(name, to, textures, set, w = to.w, h = to.h) {
    const gl = this.gl, { prog, u } = this.P[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    let unit = 0;
    for (const [id, t] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.uniform1i(u[id], unit++);
    }
    if (set) set(gl, u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /**
   * Transforms `from` along `axis` into the textures a and b by turns (a first, and it
   * may not be `from`; b may), and returns the one the result is in.  `first`: 1 where
   * `from` is of the shape transformed in, 2 where it is of the other.
   */
  #transform(from, first, axis, a, b, inverse) {
    const { n, bits } = this;
    let src = from, dst = a;
    for (let done = 0; done < bits; done++) {
      // Forward the stages go from pairs up to the whole length; the inverse undoes them, the last first.
      const stage = inverse ? bits - 1 - done : done;
      this.#pass('fft', dst, { uSrc: src, uRoots: this.roots }, (gl, u) => {
        gl.uniform1i(u.uAxis, axis);
        gl.uniform1i(u.uHalf, 1 << stage);
        gl.uniform1i(u.uStride, n >> (stage + 1));
        gl.uniform1i(u.uBits, bits);
        gl.uniform1i(u.uInverse, inverse ? 1 : 0);
        gl.uniform1i(u.uEnd, stage === 0 ? (inverse ? 1 : first) : 0);
      });
      src = dst; dst = src === a ? b : a;
    }
    return src;
  }

  /** A part of a step in the pair of textures [p, q]: transformed, turned by `table`, transformed back.  Returns where it is. */
  #part(axis, from, cross, p, q, table, sign) {
    const there = this.#transform(from, cross ? 2 : 1, axis, cross ? p : q, cross ? q : p, false);
    const turned = there === p ? q : p;
    this.#pass('turn', turned, { uSrc: there, uTable: table }, (gl, u) => {
      gl.uniform1i(u.uAxis, axis); gl.uniform1i(u.uN, this.n); gl.uniform1f(u.uSign, sign);
    });
    return this.#transform(turned, 1, axis, there, turned, true);
  }

  /** The kinetic part, from the state itself or from a texture of columns: the state is then where it ends. */
  #rows(from, table, sign) {
    const p = this.R[this.state], q = this.R[this.work];
    const at = this.#part(0, from || p, !!from, p, q, table, sign);
    if (at === q) [this.state, this.work] = [this.work, this.state];
  }

  /** The potential's part, from the state: returns the texture of columns it ends in. */
  #cols(table, sign) {
    return this.#part(1, this.R[this.state], true, this.C[0], this.C[1], table, sign);
  }

  /**
   * One picture on, in `steps` steps of the length setStep() was given; back in time
   * with `back`.  As Propagator.step(): half a kinetic step, then the potential's and a
   * whole kinetic one by turns, the last of those a half.
   */
  advance(steps, back = false) {
    const sign = back ? -1 : 1, { whole, half, pot } = this.tab;
    this.#open();
    this.#rows(null, half, sign);
    for (let s = 1; s <= steps; s++) this.#rows(this.#cols(pot, sign), s < steps ? whole : half, sign);
    this.#shut();
  }

  // ---- States kept aside

  #copy(from, to) { this.#pass('copy', this.R[to], { uSrc: this.R[from] }); }
  /** Keeps the state aside. */
  save() { this.#open(); this.#copy(this.state, this.saved); this.#shut(); }
  /** The state is again the one kept aside. */
  restore() { this.#open(); this.#copy(this.saved, this.state); this.#shut(); }
  /**
   * The state one picture on in `steps` steps of dt, put in the slot named ('a' or 'b');
   * the state itself is left as save() kept it.
   */
  trial(dt, steps, slot) {
    this.setStep(dt);
    this.advance(steps);
    [this.slots[slot], this.state] = [this.state, this.slots[slot]];
    this.restore();
  }
  /** The two trial states change names. */
  swap() { [this.slots.a, this.slots.b] = [this.slots.b, this.slots.a]; }

  // ---- What comes back

  /** A texture sums are taken down through, `along` texels along the axis and `across` the other way. */
  #line(axis, along, across) {
    const key = `${axis}:${along}:${across}`;
    let t = this.lines.get(key);
    if (!t) {
      t = axis === 0 ? target(this.gl, along, across, this.gl.RGBA32F) : target(this.gl, across, along, this.gl.RGBA32F);
      this.lines.set(key, t);
    }
    return t;
  }

  /**
   * Sums along `axis`: `first` draws, into the texture it is handed, the sums of each
   * sixteen of `length`; those are summed sixteen at a time until one is left for each
   * of the `across` lines, and that line is read back, four numbers to each.
   */
  #sum(axis, length, across, first) {
    const gl = this.gl;
    let len = Math.ceil(length / 16), t = this.#line(axis, len, across);
    first(t);
    while (len > 1) {
      const group = Math.min(16, len), next = Math.ceil(len / group), to = this.#line(axis, next, across), limit = len;
      this.#pass('add', to, { uSrc: t }, (g, u) => { g.uniform1i(u.uAxis, axis); g.uniform1i(u.uGroup, group); g.uniform1i(u.uLimit, limit); });
      t = to; len = next;
    }
    const out = this.out.length === 4 * across ? this.out : new Float32Array(4 * across);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, out);
    return out;
  }

  /**
   * The lattice's sums, as the card makes them (physics/cardtables.js's cardSums() makes
   * observables.js's of them): { rows, cols }, four numbers to each row, ΣW, ΣW·ξ, ΣW²,
   * Σ|W|, and four to each column, of which the first is ΣW.  Reading them is what waits
   * for the card to have done everything asked of it before.
   */
  sums() {
    const n = this.n, state = this.R[this.state];
    this.#open();
    const rows = this.#sum(0, n, n, (to) => this.#pass('rows', to, { uState: state }, (gl, u) => gl.uniform1i(u.uN, n))).slice();
    const cols = this.#sum(1, n / 2, n, (to) => this.#pass('cols', to, { uState: state }, (gl, u) => gl.uniform1i(u.uN, n))).slice();
    this.#shut();
    return { rows, cols };
  }

  /** observables.js's fineness(): { x, p }, the share of W's variation in the upper third of the lattice's waves. */
  fineness() {
    const n = this.n, state = this.R[this.state];
    const share = (axis, there) => {
      const line = this.#sum(axis, n, n / 2, (to) => this.#pass('power', to, { uSrc: there }, (gl, u) => { gl.uniform1i(u.uAxis, axis); gl.uniform1i(u.uN, n); }));
      let all = 0, high = 0;
      for (let m = 0; m < n / 2; m++) { all += line[4 * m]; high += line[4 * m + 1]; }
      return all > 0 ? high / all : 0;
    };
    this.#open();
    // The state is left as it is: the transforms are made in the room beside it.
    const x = share(0, this.#transform(state, 1, 0, this.R[this.work], this.R[this.slots.a], false));
    const p = share(1, this.#transform(state, 2, 1, this.C[0], this.C[1], false));
    this.#shut();
    return { x, p };
  }

  /** observables.js's misfit() of the two trial states: ∫∫|a − b| over ∫∫|b|. */
  misfit() {
    const n = this.n, a = this.R[this.slots.a], b = this.R[this.slots.b];
    this.#open();
    const line = this.#sum(0, n, n / 2, (to) => this.#pass('misfit', to, { uA: a, uB: b }, (gl, u) => gl.uniform1i(u.uN, n)));
    this.#shut();
    let d = 0, s = 0;
    for (let m = 0; m < n / 2; m++) { d += line[4 * m]; s += line[4 * m + 1]; }
    return d / s;
  }

  // ---- The current of W

  /** A texture kept for one purpose, made when first wanted. */
  #room(name, w, h, format) {
    let t = this.lines.get(name);
    if (!t) { t = target(this.gl, w, h, format); this.lines.set(name, t); }
    return t;
  }

  /** Whether the tables the current wants are here: its chords along p, and with a relativistic energy those along x. */
  flows(relativistic) { return this.has('JU', 0) && (!relativistic || this.has('JT', 0)); }

  /**
   * The current that carries W (physics/current.js), as a pane's service sends it
   * (physics/service.js): { n, J, still }, the current at `arrows` by `arrows` places
   * spread evenly over the box, as Jx, Jp, Jx, Jp, …, and the places where it stands
   * still as x, p, turns, …, at most `most` of them, the first as the lattice is read.
   * The state is left as it is.
   */
  flow(grid, { relativistic, mass }, arrows, most, floor = 0.02) {
    const gl = this.gl, n = this.n, state = this.R[this.state];
    this.#open();
    // Along x: W times its row's velocity; or, where the energy is not p²/2m, as along p.
    let jx = this.R[this.slots.a];
    if (!relativistic) {
      this.#pass('velocity', jx, { uState: state }, (g, u) => g.uniform3f(u.uP, grid.p0, grid.dp, 1 / mass));
    } else {
      const there = this.#transform(state, 1, 0, this.R[this.work], jx, false), scaled = there === jx ? this.R[this.work] : jx;
      this.#pass('scale', scaled, { uSrc: there, uTable: this.tables.get('JT:0') }, (g, u) => { g.uniform1i(u.uAxis, 0); g.uniform1i(u.uN, n); g.uniform1f(u.uSign, 1); });
      jx = this.#transform(scaled, 1, 0, there, scaled, true);
    }
    // Along p: W transformed down its columns, every wave times minus its chord's slope, and back.
    const there = this.#transform(state, 2, 1, this.C[0], this.C[1], false), scaled = there === this.C[0] ? this.C[1] : this.C[0];
    this.#pass('scale', scaled, { uSrc: there, uTable: this.tables.get('JU:0') }, (g, u) => { g.uniform1i(u.uAxis, 1); g.uniform1i(u.uN, n); g.uniform1f(u.uSign, -1); });
    const jp = this.#transform(scaled, 1, 1, there, scaled, true), both = { uJx: jx, uJp: jp };

    // The arrows.
    const few = this.#room('arrows', arrows, arrows, gl.RGBA32F), four = new Float32Array(4 * arrows * arrows), J = new Float32Array(2 * arrows * arrows);
    this.#pass('arrows', few, both, (g, u) => g.uniform1i(u.uN, n));
    gl.readPixels(0, 0, arrows, arrows, gl.RGBA, gl.FLOAT, four);
    for (let m = 0; m < arrows * arrows; m++) { J[2 * m] = four[4 * m]; J[2 * m + 1] = four[4 * m + 1]; }

    // The greatest current in each block of the lattice, and of all: along the rows, then down the columns.
    const B = blockOf(n), blocks = Math.ceil(n / B), g1 = Math.min(16, B), g2 = B / g1;
    let t = this.#room('size', n / g1, n, gl.RGBA32F);
    this.#pass('size', t, both, (g, u) => { g.uniform1i(u.uN, n); g.uniform1i(u.uGroup, g1); g.uniform2f(u.uBox, 1 / grid.Lx, 1 / grid.Lp); });
    const narrow = (axis, group, limit, w, h) => {
      const to = this.#room(`most:${w}:${h}`, w, h, gl.RGBA32F), from = t;
      this.#pass('most', to, { uSrc: from }, (g, u) => { g.uniform1i(u.uAxis, axis); g.uniform1i(u.uGroup, group); g.uniform1i(u.uLimit, limit); });
      t = to;
    };
    if (g2 > 1) narrow(0, g2, n / g1, blocks, n);
    narrow(1, g1, n, blocks, n / g1);
    if (g2 > 1) narrow(1, g2, n / g1, blocks, blocks);
    const sizes = new Float32Array(4 * blocks * blocks);
    gl.readPixels(0, 0, blocks, blocks, gl.RGBA, gl.FLOAT, sizes);
    let top = 0;
    for (let m = 0; m < blocks * blocks; m++) if (sizes[4 * m] > top) top = sizes[4 * m];

    // The turns round every square, sixteen squares to a texel of four bytes; and those that are not nothing.
    const q = n / 4, wound = this.#room('wind', q, q, gl.RGBA8), bytes = new Uint8Array(4 * q * q);
    this.#pass('wind', wound, { ...both, uMost: t }, (g, u) => { g.uniform1i(u.uN, n); g.uniform1i(u.uBlock, B); g.uniform1f(u.uLeast, floor * floor * top); });
    gl.readPixels(0, 0, q, q, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    this.#shut();
    const found = [], texels = new Uint32Array(bytes.buffer);
    for (let m = 0; m < texels.length; m++) {
      if (!texels[m]) continue;
      const X = m % q, Y = (m - X) / q;
      for (let b = 0; b < 4; b++) for (let a = 0, row = bytes[4 * m + b]; a < 4; a++) {
        const code = (row >> (2 * a)) & 3;
        if (code) found.push([4 * Y + b, 4 * X + a, code === 1 ? 1 : -1]);
      }
    }
    found.sort((u, v) => u[0] - v[0] || u[1] - v[1]);          // as the lattice is read: row by row
    const count = Math.min(most, found.length), still = new Float32Array(3 * count);
    for (let m = 0; m < count; m++) {
      const [j, i, turnsRound] = found[m];
      still[3 * m] = grid.xs[i] + grid.dx / 2; still[3 * m + 1] = grid.ps[j] + grid.dp / 2; still[3 * m + 2] = turnsRound;
    }
    return { n: arrows, J, still };
  }

  /** W itself, a row to a momentum, read back from the card: for the check, not for every frame. */
  read() {
    const gl = this.gl, n = this.n, four = new Float32Array(2 * n * n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.R[this.state].fbo);
    gl.readPixels(0, 0, n, n / 2, gl.RGBA, gl.FLOAT, four);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return unpaired(four, n, n, 4);
  }
}
