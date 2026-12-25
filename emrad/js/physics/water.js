// Waves on water, for the pond that is shown beside the charge: a finger moving on the
// surface along the path the charge takes.  Centimetres, grams, seconds.
//
// No hydrodynamics is solved here, and none needs to be.  For ripples of small slope the
// motion of the whole depth of water follows from the shape of its surface, and each
// Fourier component of that shape, exp(i k·r), is an oscillator by itself:
//
//     η″ + 2γ η′ + ω² η = −(k tanh kh / ρ) p          (Cauchy and Poisson, 1815)
//
//     ω² = (g k + σ k³/ρ) tanh(k h)       gravity, surface tension, depth h
//     γ  = 2 ν k²                          what viscosity takes, small
//
// with p the same component of whatever presses on the surface.  So the pond is a grid
// of such components, each advanced exactly, and a transform (shared/fft.js) to look at it.
//
// What this leaves out is everything that makes a wave steep: no breaking, no solitons.

import { FFT2 } from '../../../shared/fft.js';

/** Clean water at 20 °C: g in cm/s², surface tension in dyn/cm, density in g/cm³, kinematic viscosity in cm²/s. */
export const WATER = { g: 981, sigma: 72.8, rho: 1, nu: 0.01 };

/** ω² of a wave of wavenumber k (1/cm) on water h cm deep. */
export function omega2(k, h, w = WATER) {
  return (w.g * k + (w.sigma / w.rho) * k * k * k) * Math.tanh(k * h);
}

/** The speed of the wave's crests, ω/k, in cm/s. */
export function phaseSpeed(k, h, w = WATER) {
  return Math.sqrt(omega2(k, h, w)) / k;
}

/** The speed of a group of such waves, and of their energy: dω/dk. */
export function groupSpeed(k, h, w = WATER) {
  const t = Math.tanh(k * h), s = w.sigma / w.rho;
  const a = w.g * k + s * k * k * k, da = w.g + 3 * s * k * k;
  return (da * t + a * h * (1 - t * t)) / (2 * Math.sqrt(a * t));
}

/** The rate, 1/s, at which viscosity makes a wave's height decay. */
export function decayRate(k, w = WATER) {
  return 2 * w.nu * k * k;
}

/**
 * The slowest wave on water h cm deep: { c, k, length }.  Nothing moving slower than this
 * can keep a wave abreast of itself, so a finger drawn steadily through the water at less
 * than c raises none.  On deep water it is (4gσ/ρ)^¼ = 23.1 cm/s, at a length of 1.71 cm,
 * where gravity and surface tension matter equally.  In water shallower than
 * √(3σ/ρg) = 4.7 mm the longest waves are the slowest, at √(gh), and `length` is Infinity.
 */
export function slowestWave(h, w = WATER) {
  // The least of c(k) over all k, by golden section on ln k: c falls and then rises.
  const c = (x) => phaseSpeed(Math.exp(x), h, w);
  const R = (Math.sqrt(5) - 1) / 2, LOW = Math.log(1e-5);
  let a = LOW, b = Math.log(1e4);
  let x1 = b - R * (b - a), x2 = a + R * (b - a), c1 = c(x1), c2 = c(x2);
  for (let i = 0; i < 90; i++) {
    if (c1 < c2) { b = x2; x2 = x1; c2 = c1; x1 = b - R * (b - a); c1 = c(x1); }
    else { a = x1; x1 = x2; c1 = c2; x2 = a + R * (b - a); c2 = c(x2); }
  }
  const x = 0.5 * (a + b);
  if (x < LOW + 1) return { c: Math.sqrt(w.g * h), k: 0, length: Infinity };
  const k = Math.exp(x);
  return { c: c(x), k, length: (2 * Math.PI) / k };
}

/**
 * How many seconds of the water's time go by in one unit of the simulator's.  The two
 * pictures are matched by their speeds: the finger is to the slowest wave on the water as
 * the charge is to light in its medium, v_finger / c_slowest = nβ.  With one grid square
 * `square` cm of water, that fixes the clock.
 */
export function waterSeconds(square, depth, n = 1, w = WATER) {
  return square / (n * slowestWave(depth, w).c);
}

/** What one grid square of the picture may be on the water, in cm: from a needle's ripples to a duck's wake. */
export const SQUARES = [0.2, 0.5, 1, 2, 5, 10, 20];

/**
 * What kind of water the reader is looking at, with a grid square of `square` cm and a
 * depth of `depth` cm, judged by the waves that fit the picture, from one square long to
 * ten:
 *
 *   'same'     they all travel at nearly one speed (within an eighth): shallow water
 *   'ripples'  the shorter the faster: surface tension carries them
 *   'deep'     the longer the faster: gravity does
 */
export function regime(square, depth, w = WATER) {
  const c = [1, 2, 5, 10].map((lengths) => phaseSpeed((2 * Math.PI) / (lengths * square), depth, w));
  if (Math.max(...c) / Math.min(...c) < 1.125) return 'same';
  return c[0] > c[3] ? 'ripples' : 'deep';
}

/**
 * The matrix that carries (η, η′) of a damped oscillator over a time dt:
 * [p11, p12, p21, p22].  Exact, whatever dt.
 */
export function propagator(om2, gamma, dt) {
  const e = Math.exp(-gamma * dt), d = om2 - gamma * gamma;
  let c, s;                                   // cos Ωdt and sin(Ωdt)/Ω, or what they become
  if (d > 1e-300) { const Om = Math.sqrt(d); c = Math.cos(Om * dt); s = Math.sin(Om * dt) / Om; }
  else if (d < -1e-300) { const K = Math.sqrt(-d); c = Math.cosh(K * dt); s = Math.sinh(K * dt) / K; }
  else { c = 1; s = dt; }
  return [e * (c + gamma * s), e * s, -e * om2 * s, e * (c - gamma * s)];
}

/**
 * A pond: nx by ny cells of dx cm, periodic, the lower left corner of cell (0, 0) at
 * (ox, oy).  What it holds is the transform of the surface's height and of its rate of
 * change.
 *
 * The finger is a patch of pressure, a Gaussian of width `patch`.  Held still it keeps a
 * dimple in the surface, where the water's weight and its surface tension balance the
 * push: the component k of that dimple is S(k) = −p̂/(ρg + σk²), whatever the depth.
 * Heights are counted in units of the dimple's depth at its middle, so the surface under
 * a finger at rest is at −1.  In terms of S the equation above reads
 *
 *     η″ + 2γ η′ + ω² (η − S e^(−ik·r_finger)) = 0 :
 *
 * each component swings about the dimple the finger would hold where it now is.
 *
 * There may be several fingers.  The water's equations are linear, as the field's are:
 * each component swings about the sum of what the fingers would each hold, and the
 * surface is the sum of the surfaces each would make alone.  A finger may also lift
 * where another presses: its `push` is −1 and its dimple a mound.  (No finger can do
 * that to water; a patch of suction can, and it is the nearest water comes to a charge
 * of the other sign.)  reset, steady and step take one pressing finger as numbers, as
 * below, or a list of fingers, each a list of the same numbers with its push after them.
 */
export class Pond {
  /**
   * @param {object} o  depth, patch (cm);  water (default WATER);
   *                    law(k): { om2, gamma } to put another medium in water's place (tests do);
   *                    speed: what the sponge is set for, cm/s (default: the fastest of the
   *                    waves the patch raises and the box can hold)
   */
  constructor(nx, ny, dx, o = {}) {
    this.nx = nx; this.ny = ny; this.dx = dx;
    this.ox = 0; this.oy = 0;
    this.depth = o.depth ?? 100;
    this.patch = o.patch ?? 2.5 * dx;
    this.water = o.water ?? WATER;
    const w = this.water;
    this.law = o.law ?? ((k) => ({ om2: omega2(k, this.depth, w), gamma: decayRate(k, w) }));
    this.fft = new FFT2(nx, ny);
    const n = nx * ny;
    this.hr = new Float64Array(n); this.hi = new Float64Array(n);       // η
    this.vr = new Float64Array(n); this.vi = new Float64Array(n);       // η′
    this.tr = new Float64Array(n); this.ti = new Float64Array(n);       // room to transform in
    this.rr = new Float64Array(n); this.ri = new Float64Array(n);       // where each component would rest, for a step

    // Wavenumbers, each way: 0, 1, …, n/2 − 1, −n/2, …, −1 times 2π/L.
    this.mx = new Int32Array(nx); this.my = new Int32Array(ny);
    for (let i = 0; i < nx; i++) this.mx[i] = i < nx / 2 ? i : i - nx;
    for (let j = 0; j < ny; j++) this.my[j] = j < ny / 2 ? j : j - ny;
    this.qx = (2 * Math.PI) / (nx * dx); this.qy = (2 * Math.PI) / (ny * dx);

    this.om2 = new Float64Array(n); this.gamma = new Float64Array(n);
    this.S = new Float64Array(n);
    const lc2 = w.sigma / (w.rho * w.g), a2 = this.patch * this.patch;
    let sum = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = j * nx + i, k = Math.hypot(this.mx[i] * this.qx, this.my[j] * this.qy);
      // k = 0 is the mean level.  Nothing here moves it (ω = 0), but the dimple has it:
      // the water a finger pushes aside weighs what the finger pushes with, and in an
      // endless pond it has gone to infinity.  So the surface far from a dimple is at
      // nought and the box's mean level is below it, and the sponge has nothing to do.
      if (k > 0) {
        const { om2, gamma } = this.law(k);
        this.om2[m] = om2; this.gamma[m] = gamma;
      }
      // The components that change sign from cell to cell have no partner to make a
      // real surface with, and the patch has next to nothing in them: left out.
      if (2 * i === nx || 2 * j === ny) continue;
      this.S[m] = Math.exp(-0.5 * k * k * a2) / (1 + lc2 * k * k);
      sum += this.S[m];
    }
    for (let m = 0; m < n; m++) this.S[m] *= -n / sum;       // the dimple's middle at −1

    this.steps = new Map();                    // the oscillators' matrices, by time step
    this.masks = new Map();                    // the sponge, by time step
    this.P = null; this.dt = 0;
    this.ex = new Float64Array(2 * nx); this.ey = new Float64Array(2 * ny);
    // Where the sponge begins and how much it takes: see absorb().
    this.clear = 0.6; this.swallow = 8;
    this.speed = o.speed ?? 0;
    if (!this.speed) {
      const low = (8 * Math.PI) / (Math.min(nx, ny) * dx), high = 2 / this.patch;
      for (let i = 0; i <= 16; i++) {
        const k = low * (high / low) ** (i / 16);
        this.speed = Math.max(this.speed, Math.sqrt(this.law(k).om2) / k);
      }
    }
  }

  /** Sets the time, in seconds, that step() advances by. */
  setStep(dt) {
    this.dt = dt;
    let P = this.steps.get(dt);
    if (!P) {
      const n = this.nx * this.ny;
      P = new Float64Array(4 * n);
      for (let m = 0; m < n; m++) {
        const p = m === 0 ? [1, 0, 0, 1] : propagator(this.om2[m], this.gamma[m], dt);
        P[4 * m] = p[0]; P[4 * m + 1] = p[1]; P[4 * m + 2] = p[2]; P[4 * m + 3] = p[3];
      }
      this.steps.set(dt, P);
    }
    this.P = P;
  }

  /** exp(−i k·u) for every wavenumber each way, into ex and ey (real and imaginary parts interleaved). */
  phases(x, y) {
    const ux = x - this.ox, uy = y - this.oy;
    for (let i = 0; i < this.nx; i++) {
      const a = this.mx[i] * this.qx * ux;
      this.ex[2 * i] = Math.cos(a); this.ex[2 * i + 1] = -Math.sin(a);
    }
    for (let j = 0; j < this.ny; j++) {
      const a = this.my[j] * this.qy * uy;
      this.ey[2 * j] = Math.cos(a); this.ey[2 * j + 1] = -Math.sin(a);
    }
  }

  /**
   * Adds to (ar, ai), for every component, `push` times S e^(−ik·u): the dimple of a
   * finger at (x, y).
   */
  dimple(x, y, push, ar, ai) {
    const { nx, ny, ex, ey, S } = this;
    this.phases(x, y);
    for (let j = 0; j < ny; j++) {
      const cy = ey[2 * j], sy = ey[2 * j + 1];
      for (let i = 0; i < nx; i++) {
        const m = j * nx + i, w = push * S[m];
        ar[m] += w * (ex[2 * i] * cy - ex[2 * i + 1] * sy);
        ai[m] += w * (ex[2 * i] * sy + ex[2 * i + 1] * cy);
      }
    }
  }

  /** Still water with the finger resting at (x, y); or with the fingers [[x, y, push], ...]. */
  reset(x, y) {
    const fingers = typeof x === 'number' ? [[x, y, 1]] : x;
    this.hr.fill(0); this.hi.fill(0); this.vr.fill(0); this.vi.fill(0);
    for (const [fx, fy, push = 1] of fingers) this.dimple(fx, fy, push, this.hr, this.hi);
  }

  /**
   * The water as it is around a finger that has always moved at the velocity (vx, vy)
   * cm/s and is now at (x, y).  Each component is then forced at the frequency k·v:
   *
   *     η = S ω² / (ω² − (k·v)² − 2iγ k·v) · e^(−ik·r_finger),     η′ = −i (k·v) η.
   *
   * Where k·v = ω the finger keeps pace with a wave, and only the damping bounds it:
   * those components are the wake.
   *
   * With `fade` (1/s) it is the water around a finger whose push has grown as e^(fade·t)
   * instead: the same with s = fade − i k·v for −i k·v, η = S ω²/(s² + 2γs + ω²), η′ = sη.
   * What such a finger did a time t ago counts for e^(−fade·t) of what it does now, so its
   * wake fades out behind it, the older the fainter, and never reaches round the box:
   * a wake to begin a pond with, that the true motion then draws out to its full length.
   *
   * Or steady([[x, y, vx, vy, push], ...], fade): the same for several fingers, summed.
   */
  steady(x, y, vx, vy, fade = 0) {
    if (typeof x !== 'number') {
      const fingers = x, f = y ?? 0;
      this.hr.fill(0); this.hi.fill(0); this.vr.fill(0); this.vi.fill(0);
      for (const [fx, fy, fvx, fvy, push = 1] of fingers) this.moving(fx, fy, fvx, fvy, f, push);
      return;
    }
    this.hr.fill(0); this.hi.fill(0); this.vr.fill(0); this.vi.fill(0);
    this.moving(x, y, vx, vy, fade, 1);
  }

  /** Adds the water of one finger in steady motion, `push` times over. */
  moving(x, y, vx, vy, fade, push) {
    const { nx, ny, ex, ey, S } = this;
    this.phases(x, y);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = j * nx + i;
      const kv = this.mx[i] * this.qx * vx + this.my[j] * this.qy * vy;
      const om2 = this.om2[m], g = this.gamma[m];
      const dr = om2 + fade * fade - kv * kv + 2 * g * fade, di = -2 * (fade + g) * kv;
      const den = dr * dr + di * di;
      // (The mean level, which nothing restores, stays the dimple's whatever the finger does.)
      const live = om2 > 0 && den > 0;
      const ar = live ? (S[m] * om2 * dr) / den : (om2 > 0 ? 0 : S[m]), ai = live ? (-S[m] * om2 * di) / den : 0;
      const pr = ex[2 * i] * ey[2 * j] - ex[2 * i + 1] * ey[2 * j + 1];
      const pi = ex[2 * i] * ey[2 * j + 1] + ex[2 * i + 1] * ey[2 * j];
      const hr = push * (ar * pr - ai * pi), hi = push * (ar * pi + ai * pr);
      this.hr[m] += hr; this.hi[m] += hi;
      if (live) { this.vr[m] += fade * hr + kv * hi; this.vi[m] += fade * hi - kv * hr; }
    }
  }

  /**
   * Advances the pond by the step set, while the finger goes from (x0, y0) to (x1, y1).
   * The oscillators are carried over the step exactly; the finger is taken to stand,
   * for the step, at the middle of its way, which leaves an error of the second order
   * in how far it goes against the wavelength.  With no finger (step() with nothing)
   * the water is left to itself.  Or step([[x0, y0, x1, y1, push], ...]) for several.
   */
  step(x0, y0, x1, y1) {
    const fingers = x0 === undefined ? [] : typeof x0 === 'number' ? [[x0, y0, x1, y1, 1]] : x0;
    const { P, hr, hi, vr, vi, rr, ri } = this, n = this.nx * this.ny;
    rr.fill(0); ri.fill(0);                     // where each component would rest: the fingers' dimples, summed
    for (const [ax, ay, bx, by, push = 1] of fingers) this.dimple(0.5 * (ax + bx), 0.5 * (ay + by), push, rr, ri);
    for (let m = 0, o = 0; m < n; m++, o += 4) {
      const tr = rr[m], ti = ri[m];
      const ar = hr[m] - tr, ai = hi[m] - ti, br = vr[m], bi = vi[m];
      hr[m] = tr + P[o] * ar + P[o + 1] * br; hi[m] = ti + P[o] * ai + P[o + 1] * bi;
      vr[m] = P[o + 2] * ar + P[o + 3] * br; vi[m] = P[o + 2] * ai + P[o + 3] * bi;
    }
  }

  /**
   * The sponge.  A pond on a grid has no shore: what leaves by one side comes back in
   * by the other.  So only the middle of the box is ever shown, and around it the water
   * is damped, more and more towards the edge, so that a wave that leaves the middle
   * dies before it can come round.  The damping is in place, not in wavenumber, and
   * costs a transform there and one back: call it now and then, with the time since
   * the last call.
   *
   * It begins at `clear` of the way from the middle to the edge and rises smoothly; a
   * wave of the speed it was set for is reduced by e^(−swallow) in crossing it.
   */
  absorb(dt) {
    const { nx, ny, fft, tr, ti } = this;
    let mask = this.masks.get(dt);
    if (!mask) {
      mask = new Float64Array(nx * ny);
      const mx = this.spongeLine(nx, dt), my = this.spongeLine(ny, dt);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) mask[j * nx + i] = mx[i] * my[j];
      this.masks.set(dt, mask);
    }
    // η and η′ are both real where they live, so the two go through one transform,
    // as the real and the imaginary part of z = η + iη′, there and back.
    for (let m = 0; m < nx * ny; m++) { tr[m] = this.hr[m] - this.vi[m]; ti[m] = this.hi[m] + this.vr[m]; }
    fft.run(tr, ti, true);
    for (let m = 0; m < nx * ny; m++) { tr[m] *= mask[m]; ti[m] *= mask[m]; }
    fft.run(tr, ti, false);
    // A real field's transform at −k is the conjugate of that at k, which parts the two:
    // η(k) = (z(k) + z*(−k))/2,  η′(k) = (z(k) − z*(−k))/2i.
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = j * nx + i, o = ((ny - j) % ny) * nx + ((nx - i) % nx);
      this.hr[m] = 0.5 * (tr[m] + tr[o]); this.hi[m] = 0.5 * (ti[m] - ti[o]);
      this.vr[m] = 0.5 * (ti[m] + ti[o]); this.vi[m] = 0.5 * (tr[o] - tr[m]);
    }
  }

  /**
   * What the sponge leaves, in a time dt, of the water in each of the n cells across
   * the box one way; the two ways multiply.  The damping rises smoothly from nothing at
   * `clear` to its most at the edge, with a mean of a half over a width of (1 − clear)/2
   * of the box.
   */
  spongeLine(n, dt) {
    const most = (2 * this.swallow * this.speed) / (0.5 * (1 - this.clear) * n * this.dx);
    return Float64Array.from({ length: n }, (_, i) => {
      const s = Math.max(0, (Math.abs(i / n - 0.5) * 2 - this.clear) / (1 - this.clear));
      return Math.exp(-most * s * s * (3 - 2 * s) * dt);
    });
  }

  /**
   * Moves the box by whole cells, (mx, my) of them, keeping the water where it is: what
   * was at one edge is now at the other, which is the sponge's business.  Exact: a
   * shift is a factor of unit size on every component.
   */
  shift(mx, my) {
    const { nx, ny } = this;
    this.ox += mx * this.dx; this.oy += my * this.dx;
    const tx = this.shiftLine(this.mx, mx), ty = this.shiftLine(this.my, my);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const m = j * nx + i;
      const pr = tx[2 * i] * ty[2 * j] - tx[2 * i + 1] * ty[2 * j + 1], pi = tx[2 * i] * ty[2 * j + 1] + tx[2 * i + 1] * ty[2 * j];
      let a = this.hr[m], b = this.hi[m];
      this.hr[m] = a * pr - b * pi; this.hi[m] = a * pi + b * pr;
      a = this.vr[m]; b = this.vi[m];
      this.vr[m] = a * pr - b * pi; this.vi[m] = a * pi + b * pr;
    }
  }

  /** The turn a shift by `by` cells gives each of the wavenumbers `waves`: a whole number of n-ths of a circle. */
  shiftLine(waves, by) {
    const n = waves.length, out = new Float64Array(2 * n);
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * ((((waves[i] * by) % n) + n) % n)) / n;
      out[2 * i] = Math.cos(a); out[2 * i + 1] = Math.sin(a);
    }
    return out;
  }

  /** The surface's height in every cell, row after row from the bottom, in units of the dimple's depth. */
  heights(out = new Float64Array(this.nx * this.ny)) {
    this.tr.set(this.hr); this.ti.set(this.hi);
    this.fft.run(this.tr, this.ti, true);
    out.set(this.tr);
    return out;
  }

  /** Where grid point (i, j) is, in cm. */
  at(i, j) { return [this.ox + i * this.dx, this.oy + j * this.dx]; }

  /**
   * How much the water is moving, as the sum over its components of ω²|η|² + |η′|²:
   * each term is constant while that component is left alone and undamped.  (Not the
   * energy in ergs, which weighs the components otherwise; for telling whether waves
   * have gone it serves as well.)
   */
  energy() {
    let e = 0;
    for (let m = 0; m < this.nx * this.ny; m++) {
      e += this.om2[m] * (this.hr[m] ** 2 + this.hi[m] ** 2) + this.vr[m] ** 2 + this.vi[m] ** 2;
    }
    return e;
  }
}
