// The classical evolution of W, by Liouville's theorem itself.
//
// Liouville's equation says that W is carried along the trajectories unchanged:
//
//     W(z, t) = W(Φ₋ₜ z, 0)
//
// where Φ₋ₜ takes a point z = (x, p) of the plane back to where it was a time t before.
// So the picture is drawn in the plainest way there is: every point of it is followed
// back along its own trajectory, and given the value W had where it came from.  The flow
// is one that keeps areas (that is the theorem's other face), so nothing is created and
// nothing lost: W never goes below what it began with nor above, and whatever area a
// level of it enclosed it encloses for ever.
//
// Why not the lattice, which propagator.js can run Liouville's equation on just as it
// runs Moyal's?  Because a classical state has no smallest scale.  In any well whose
// period depends on the amplitude it is wound into a whorl whose arms grow thinner
// without end, and once they are thinner than a lattice's spacing a transform can only
// ring: it shows negative values where there are none, and energy that drifts.  A quantum
// state cannot do this (nothing in it is much finer than ħ over the size of the state),
// which is why the lattice serves it; the trouble is all classical.  Followed back point
// by point, each point of the picture is exact however fine the whorl.
//
// Two flocks are kept:
//
//   the picture's   one point to a lattice place, going backward in time as time goes
//                   forward.  W is the first state at where they have got to.
//   the ensemble    points spread over the first state and weighted by it, going forward:
//                   the particles themselves.  The averages and the two densities are
//                   theirs; summed over the picture instead, they would be at the mercy
//                   of how the lattice happens to cut the whorl.  A density so made is
//                   the true one seen through the width of a bin: where a whorl's arms
//                   turn back it has spikes, as the true one has.
//
// Both move by the map that the lattice's own step is (half a drift, a kick, half a
// drift: propagator.js), so that in a well where the two mechanics agree, the two
// pictures agree to rounding.  That map keeps areas exactly, at any step, and is undone
// exactly by the same with the time reversed.

import { Grid } from './grid.js';
import { kinetic } from './propagator.js';
import { wigner, onRing, support, widths } from './states.js';
import { edgeBand } from './observables.js';
import { physical, defaults } from './scenes.js';
import { Curve } from './tracer.js';

/**
 * The ensemble is laid out on a lattice of its own over the first state, so many points
 * to one of the picture's steps in x and in p, within these bounds on a side.
 */
export const ENSEMBLE = { perStep: 1.5, least: 128, most: 512 };
/** How far a picture in n steps may be from the same in 2n, as a share of ∫∫|W|; and the most steps a picture is ever taken in. */
export const TOLERANCE = 1e-4, MOST_STEPS = 64;
/** Halving the step should quarter the error; where it leaves more than this share of it, the step is not what is wrong. */
export const STILL = 0.6;

/**
 * n steps of dt for every point of two arrays: x by v(p)·dt/2, p by −U′(x)·dt, x by
 * v(p)·dt/2, the half drifts that meet between two steps taken as one.  `v` is the
 * velocity as a function of p, or a number, one over the mass, where it is simply p/m.
 */
export function leap(xs, ps, v, dU, dt, n, count = xs.length) {
  const h = 0.5 * dt;
  if (typeof v === 'number') {
    const hv = h * v, dv = dt * v;
    for (let i = 0; i < count; i++) {
      let x = xs[i], p = ps[i];
      x += hv * p;
      for (let s = 1; s < n; s++) { p -= dt * dU(x); x += dv * p; }
      p -= dt * dU(x);
      xs[i] = x + hv * p; ps[i] = p;
    }
    return;
  }
  for (let i = 0; i < count; i++) {
    let x = xs[i], p = ps[i];
    x += h * v(p);
    for (let s = 1; s <= n; s++) {
      p -= dt * dU(x);
      x += (s < n ? dt : h) * v(p);
    }
    xs[i] = x; ps[i] = p;
  }
}

export class Characteristics {
  /**
   * Described as an Engine is (engine.js); `quantum` is not asked.  `bins`: how many
   * places and momenta the two densities are reckoned on, if not the picture's own
   * number: a picture may be made finer than the densities need be, and the ensemble is
   * as numerous as the densities ask.
   */
  constructor(config) {
    const { scene, params = defaults(scene), mass = 1, hbar = 1, c = null, n = 256, bins = n, state = null } = config;
    this.config = { scene, params, mass, hbar, c, quantum: false, n, bins, state };
    this.scene = physical(scene, params, mass, c);
    this.grid = new Grid({ x: this.scene.box.x, p: this.scene.box.p, nx: n });
    this.bins = bins === n ? this.grid : new Grid({ x: this.scene.box.x, p: this.scene.box.p, nx: bins });
    this.hbar = hbar;
    this.kin = kinetic(mass, c === null ? Infinity : c);
    this.v = this.kin.relativistic ? this.kin.v : 1 / mass;      // as leap() wants the velocity
    this.dt = this.scene.dt;
    const { nx, np } = this.grid;
    this.bx = new Float64Array(nx * np); this.bp = new Float64Array(nx * np);
    this.picture = new Float64Array(nx * np);
    this.steps = 1; this.error = 0;
    this.restart(state ?? { kind: 'packet', ...this.scene.packet });
  }

  /** From the beginning again with another state: both flocks laid out afresh. */
  restart(state) {
    const { hbar, mass } = this.config;
    this.state = state;
    this.config.state = state;
    const opts = { hbar, centre: this.scene.centre, m: mass, omega: this.scene.omega ?? 1 / mass };
    const f = wigner(state, opts);
    this.first = this.scene.wrap ? onRing(f, this.grid) : f;        // the first state, as the picture wants it

    // The picture's flock: a point at every lattice place.
    const { nx, np, xs, ps } = this.grid;
    for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) { this.bx[j * nx + i] = xs[i]; this.bp[j * nx + i] = ps[j]; }
    this.stale = true;

    // The ensemble: a lattice of its own over the state, each point weighing what the
    // state is there, on the line and not the ring: these are where the particle is.
    const box = support(state, opts);
    const side = (width, step) => Math.min(ENSEMBLE.most, Math.max(ENSEMBLE.least, Math.ceil((ENSEMBLE.perStep * width) / step)));
    const Nx = side(box.x[1] - box.x[0], this.bins.dx), Np = side(box.p[1] - box.p[0], this.bins.dp);
    const hx = (box.x[1] - box.x[0]) / Nx, hp = (box.p[1] - box.p[0]) / Np, cell = hx * hp;
    const fx = new Float64Array(Nx * Np), fp = new Float64Array(Nx * Np), fw = new Float64Array(Nx * Np);
    let count = 0, top = 0, squares = 0, absolute = 0, total = 0, slopeX = 0, slopeP = 0;
    const values = new Float64Array(Nx * Np);
    for (let j = 0; j < Np; j++) for (let i = 0; i < Nx; i++) {
      const w = f(box.x[0] + (i + 0.5) * hx, box.p[0] + (j + 0.5) * hp);
      values[j * Nx + i] = w; top = Math.max(top, Math.abs(w));
      squares += w * w; absolute += Math.abs(w); total += w;
      if (i) slopeX += Math.abs(w - values[j * Nx + i - 1]);
      if (j) slopeP += Math.abs(w - values[(j - 1) * Nx + i]);
    }
    for (let j = 0; j < Np; j++) for (let i = 0; i < Nx; i++) {
      const w = values[j * Nx + i];
      if (Math.abs(w) < 1e-13 * top) continue;
      fx[count] = box.x[0] + (i + 0.5) * hx; fp[count] = box.p[0] + (j + 0.5) * hp; fw[count] = w * cell; count++;
    }
    this.fx = fx.subarray(0, count); this.fp = fp.subarray(0, count); this.fw = fw.subarray(0, count);
    // What no classical evolution changes, reckoned once: Liouville's theorem keeps ∫∫f(W)
    // for any f at all.
    this.purity = 2 * Math.PI * hbar * squares * cell;
    this.negative = 0.5 * (absolute - total) * cell;
    // How finely the state is made, per unit of x and of p: ∫∫|∂W/∂x| over ∫∫|W|.  A
    // point misplaced by δ makes a picture wrong by about δ times this.
    this.fine = { x: slopeX / hx / absolute, p: slopeP / hp / absolute };

    // A curve round the packet, at two of its widths: for a minimum packet it encloses
    // 4π·σx·σp = 2πħ, one cell of phase space.  (tracer.js.)  A level has no packet.
    const kind = state.kind ?? 'packet';
    if (kind === 'number') this.curve = null;
    else { const w = widths(state, hbar); this.curve = Curve.ellipse(state.x0, state.p0, 2 * w.sx, 2 * w.sp); }

    this.k = 0;
  }

  get t() { return this.k * this.dt; }

  /** W on the lattice, as it now is. */
  get W() {
    if (this.stale) {
      const { bx, bp, picture, first } = this;
      for (let g = 0; g < picture.length; g++) picture[g] = first(bx[g], bp[g]);
      this.stale = false;
    }
    return this.picture;
  }

  /**
   * How many steps a picture takes: the ensemble is taken one picture on in n steps and
   * in 2n, and n doubled until the two leave the picture the same to the tolerance.
   */
  calibrate({ tolerance = TOLERANCE, raise = false } = {}) {
    const { fx, fp, fw, v, scene, dt, fine } = this;
    const trial = (n) => { const x = fx.slice(), p = fp.slice(); leap(x, p, v, scene.dU, dt / n, n); return { x, p }; };
    const apart = (a, b) => {
      let sum = 0, weight = 0;
      for (let i = 0; i < fw.length; i++) {
        const w = Math.abs(fw[i]);
        sum += w * (Math.abs(a.x[i] - b.x[i]) * fine.x + Math.abs(a.p[i] - b.p[i]) * fine.p);
        weight += w;
      }
      return sum / weight;
    };
    let n = raise ? this.steps : 1, coarse = trial(n), better = trial(2 * n), d = apart(coarse, better);
    while (d > tolerance && 2 * n <= MOST_STEPS) {
      const best = trial(4 * n), next = apart(better, best);
      if (next > STILL * d) break;                             // as engine.js's does: more steps only while they help
      n *= 2; coarse = better; better = best; d = next;
    }
    this.steps = n;
    this.error = (4 / 3) * d;
    return n;
  }

  /** So many pictures on; back, if the number is negative. */
  advance(pictures = 1) {
    if (!pictures) return;
    const { v, scene } = this, n = this.steps * Math.abs(pictures), dt = (Math.sign(pictures) * this.dt) / this.steps;
    leap(this.fx, this.fp, v, scene.dU, dt, n);                // the particles go on
    leap(this.bx, this.bp, v, scene.dU, -dt, n);               // the picture's points go back
    // The curve goes on with the particles, and is looked over for gaps at every picture.
    if (this.curve) for (let k = 0; k < Math.abs(pictures); k++) {
      this.curve.advance(v, scene.dU, dt, this.steps);
      if (pictures > 0) this.curve.refine(this.grid.Lx, this.grid.Lp);
    }
    this.k += pictures;
    this.stale = true;
  }

  /** The numbers observables.js gives for a lattice, from the ensemble. */
  observe() {
    const { fx, fp, fw, kin, scene, bins: grid } = this, { x0, x1, p0, p1, Lx, dx, dp } = grid;
    const bx = edgeBand(grid.nx) * dx, bp = edgeBand(grid.np) * dp;
    let norm = 0, sx = 0, sp = 0, sxx = 0, spp = 0, sxp = 0, kinetic = 0, potential = 0, atX = 0, atP = 0;
    for (let i = 0; i < fw.length; i++) {
      const w = fw[i], x = fx[i], p = fp[i];
      norm += w; sx += w * x; sp += w * p; sxx += w * x * x; spp += w * p * p; sxp += w * x * p;
      kinetic += w * kin.T(p); potential += w * scene.U(x);
      // In the band at the box's edge, or beyond it: on a ring, beyond is round again.
      const y = scene.wrap ? x - Lx * Math.floor((x - x0) / Lx) : x;
      if (y < x0 + bx || y >= x1 - bx) atX += w;
      if (p < p0 + bp || p >= p1 - bp) atP += w;
    }
    const x = sx / norm, p = sp / norm;
    return {
      norm, x, p,
      sx: Math.sqrt(Math.max(0, sxx / norm - x * x)), sp: Math.sqrt(Math.max(0, spp / norm - p * p)),
      cov: sxp / norm - x * p,
      kinetic, potential, energy: kinetic + potential,
      purity: this.purity, negative: this.negative,
      edgeX: Math.abs(atX) / norm, edgeP: Math.abs(atP) / norm,
      area: this.curve ? this.curve.area : null,                 // inside the curve carried round the packet
    };
  }

  /** The current that carries W: W times the velocity of the place, { Jx, Jp } on the picture's lattice. */
  current() {
    const { nx, np, xs, ps } = this.grid, W = this.W, { kin, scene } = this;
    const Jx = this.Jx ??= new Float64Array(nx * np), Jp = this.Jp ??= new Float64Array(nx * np);
    for (let j = 0; j < np; j++) { const v = kin.v(ps[j]); for (let i = 0, o = j * nx; i < nx; i++) Jx[o + i] = v * W[o + i]; }
    for (let i = 0; i < nx; i++) { const f = -scene.dU(xs[i]); for (let j = 0, o = i; j < np; j++, o += nx) Jp[o] = f * W[o]; }
    return { Jx, Jp };
  }

  /** Nothing is too fine for points followed one by one. */
  fineness() { return { x: 0, p: 0 }; }

  /**
   * The densities, from the ensemble, on `bins` places and momenta.  A particle that has
   * left the box is not counted, unless the box is a ring, where it has only gone round.
   */
  marginals(rho = new Float64Array(this.bins.nx), eta = new Float64Array(this.bins.np)) {
    const { fx, fp, fw, bins, scene } = this, { nx, np, x0, p0, dx, dp } = bins, ring = scene.wrap;
    rho.fill(0); eta.fill(0);
    const ix = 1 / dx, ip = 1 / dp;
    for (let i = 0; i < fw.length; i++) {
      deposit(rho, (fx[i] - x0) * ix, fw[i], nx, ring);
      deposit(eta, (fp[i] - p0) * ip, fw[i], np, false);
    }
    for (let i = 0; i < nx; i++) rho[i] *= ix;
    for (let j = 0; j < np; j++) eta[j] *= ip;
    return { rho, eta };
  }
}

/**
 * A weight w at place u (counted in bins) shared among the four bins about it, by the
 * cubic spline: bell-shaped, a bin wide at half its height.  The plainer way, between the
 * two nearest in proportion, will not do: the ensemble begins as a lattice, and whenever
 * its rows stand in line with the bins (at the beginning, and four times in every turn of
 * a harmonic well) the two spacings beat, and the density comes out rippled by several
 * parts in a hundred.  The spline's ripple is the square of that.
 */
function deposit(bins, u, w, n, ring) {
  let a = Math.floor(u);
  const f = u - a, g = 1 - f, f2 = f * f, g2 = g * g;
  const w0 = w * g2 * g * (1 / 6), w3 = w * f2 * f * (1 / 6);
  const w1 = w * (3 * f2 * f - 6 * f2 + 4) * (1 / 6), w2 = w * (3 * g2 * g - 6 * g2 + 4) * (1 / 6);
  if (a >= 1 && a + 2 < n) { bins[a - 1] += w0; bins[a] += w1; bins[a + 1] += w2; bins[a + 2] += w3; return; }
  if (ring) {
    a = ((a % n) + n) % n;
    bins[a === 0 ? n - 1 : a - 1] += w0; bins[a] += w1;
    bins[a + 1 >= n ? a + 1 - n : a + 1] += w2; bins[a + 2 >= n ? a + 2 - n : a + 2] += w3;
    return;
  }
  if (a - 1 >= 0 && a - 1 < n) bins[a - 1] += w0;
  if (a >= 0 && a < n) bins[a] += w1;
  if (a + 1 >= 0 && a + 1 < n) bins[a + 1] += w2;
  if (a + 2 >= 0 && a + 2 < n) bins[a + 2] += w3;
}
