// The current of W: the flow that carries it.
//
// Whatever moves W, W is neither made nor lost, so there is a current J = (Jx, Jp) with
//
//     ∂W/∂t + ∂Jx/∂x + ∂Jp/∂p = 0.
//
// Classically it is W times the velocity of the point it is at, J = W·(T′(p), −U′(x)):
// W rides along the trajectories.  Quantum mechanically there are no trajectories for it
// to ride, but there is still a current, and it comes straight out of Moyal's equation
// (propagator.js) by dividing each bracket by the derivative that stands outside it:
//
//     Jx(λ, p) = { [T(p + ½ħλ) − T(p − ½ħλ)] / ħλ } · W(λ, p)
//     Jp(x, θ) = −{ [U(x + ½ħθ) − U(x − ½ħθ)] / ħθ } · W(x, θ)
//
// in the transforms of W along x and along p.  The slopes T′ and U′ of the classical
// current have become slopes of chords, a different chord for every wave in W; where W is
// smooth the chords are short and the current is the classical one.  With T = p²/2m the
// first is exactly W·p/m, as it is classically.
//
// Some chords are not taken.  W(x, θ) is ψ*(x + ½ħθ)·ψ(x − ½ħθ), and a fine lattice has
// waves θ whose chords reach far outside the box, up walls where the particle never is.
// There W(x, θ) is nothing, and what the lattice holds for it is rounding; but a wall's
// chord can be steep beyond all sense (the Morse well's reaches 10²⁰ on a lattice of 512
// a side, and is past what single numbers can hold on one of 1024), and nothing times
// that was no longer nothing: on that lattice the current came out as 10¹² where it is
// a third.  So a chord steeper than STEEP times the steepest the potential is anywhere
// in the box is put to nothing: one end of it is then far up a wall, at an energy the
// box was never made for.  (Not every chord with an end outside the box: the box holds W
// to a millionth and so ψ only to a thousandth, and those chords' part of the current
// is that large.)  In a harmonic well every chord's slope is the potential's own, and
// none is touched.  This is done to the current, which is read off the state; never to
// the state itself, which would then no longer step back to where it was (propagator.js).
//
// Two things the quantum current does that the classical cannot.  Where W is below
// nothing it runs against the velocity.  And it has places of its own where it stands
// still, away from the places where a classical particle would (`stagnation`): they are
// made and unmade in pairs as the state moves (Steuernagel, Kakofengitis and Ritter,
// Phys. Rev. Lett. 110, 030401 (2013)).

import { FFT } from '../../../shared/fft.js';
import { kinetic } from './propagator.js';

/** A chord this many times steeper than the potential is anywhere in the box has an end where the particle is not. */
export const STEEP = 16;

export class Current {
  /** As a Propagator is made (propagator.js): the potential, the mass, ħ, c, and which mechanics. */
  constructor(grid, { U, dU, diff = null, m = 1, hbar = 1, c = Infinity, quantum = true }) {
    this.grid = grid; this.quantum = quantum; this.dU = dU;
    this.kin = kinetic(m, c);
    const { nx, np, xs, ps, lambda, theta } = grid;
    this.fx = new FFT(nx); this.fp = np === nx ? this.fx : new FFT(np);
    const n = Math.max(nx, np);
    this.re = new Float64Array(n); this.im = new Float64Array(n);
    // The chords' slopes, for every wave: even in the wave's number, so real multipliers.
    // (The lattice's highest wave is its own negative, and an even multiplier suits it.)
    this.chordU = null; this.chordT = null;
    if (quantum) {
      let steepest = 0;
      for (let i = 0; i < nx; i++) steepest = Math.max(steepest, Math.abs(dU(xs[i])));
      const most = STEEP * steepest;
      const cu = this.chordU = new Float64Array(nx * np);        // [i·np + l]
      for (let i = 0; i < nx; i++) for (let l = 0; l < np; l++) {
        const th = theta[l], s = 0.5 * hbar * th;
        const q = th === 0 ? dU(xs[i]) : (diff ? diff(xs[i], s) : U(xs[i] + s) - U(xs[i] - s)) / (hbar * th);
        cu[i * np + l] = Math.abs(q) <= most ? q : 0;            // (which leaves out what is not a number, too)
      }
      if (this.kin.relativistic) {
        const ct = this.chordT = new Float64Array(np * nx);      // [j·nx + k]
        for (let j = 0; j < np; j++) for (let k = 0; k < nx; k++) ct[j * nx + k] = lambda[k] === 0 ? this.kin.v(ps[j]) : this.kin.rate(ps[j], lambda[k], hbar) / lambda[k];
      }
    }
  }

  /** Fills Jx and Jp (lattice arrays, as W is) from W. */
  compute(W, Jx = new Float64Array(W.length), Jp = new Float64Array(W.length)) {
    const { nx, np, xs, ps } = this.grid, { re, im, kin, dU } = this;
    // Along x.
    if (this.chordT) {
      for (let j = 0; j < np; j++) {
        const o = j * nx;
        for (let i = 0; i < nx; i++) { re[i] = W[o + i]; im[i] = 0; }
        this.fx.run(re, im);
        for (let k = 0; k < nx; k++) { const q = this.chordT[o + k]; re[k] *= q; im[k] *= q; }
        this.fx.run(re, im, true);
        for (let i = 0; i < nx; i++) Jx[o + i] = re[i];
      }
    } else for (let j = 0; j < np; j++) { const v = kin.v(ps[j]); for (let i = 0, o = j * nx; i < nx; i++) Jx[o + i] = v * W[o + i]; }
    // Along p.
    if (this.chordU) {
      for (let i = 0; i < nx; i++) {
        for (let j = 0, o = i; j < np; j++, o += nx) { re[j] = W[o]; im[j] = 0; }
        this.fp.run(re, im);
        for (let l = 0, c = i * np; l < np; l++) { const q = -this.chordU[c + l]; re[l] *= q; im[l] *= q; }
        this.fp.run(re, im, true);
        for (let j = 0, o = i; j < np; j++, o += nx) Jp[o] = re[j];
      }
    } else for (let i = 0; i < nx; i++) { const f = -dU(xs[i]); for (let j = 0, o = i; j < np; j++, o += nx) Jp[o] = f * W[o]; }
    return { Jx, Jp };
  }
}

/** ∂Jx/∂x + ∂Jp/∂p on the lattice, each derivative taken in its transform: for the tests. */
export function divergence(grid, Jx, Jp) {
  const { nx, np, lambda, theta } = grid, out = new Float64Array(nx * np);
  const fx = new FFT(nx), fp = new FFT(np), re = new Float64Array(Math.max(nx, np)), im = new Float64Array(Math.max(nx, np));
  for (let j = 0; j < np; j++) {
    const o = j * nx;
    for (let i = 0; i < nx; i++) { re[i] = Jx[o + i]; im[i] = 0; }
    fx.run(re, im);
    // Times iλ; the highest wave has no slope the lattice can tell.
    for (let k = 0; k < nx; k++) { const l = k === nx / 2 ? 0 : lambda[k], r = re[k]; re[k] = -l * im[k]; im[k] = l * r; }
    fx.run(re, im, true);
    for (let i = 0; i < nx; i++) out[o + i] = re[i];
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0, o = i; j < np; j++, o += nx) { re[j] = Jp[o]; im[j] = 0; }
    fp.run(re, im);
    for (let l = 0; l < np; l++) { const t = l === np / 2 ? 0 : theta[l], r = re[l]; re[l] = -t * im[l]; im[l] = t * r; }
    fp.run(re, im, true);
    for (let j = 0, o = i; j < np; j++, o += nx) out[o] += re[j];
  }
  return out;
}

/** The lattice is taken in blocks of this many points a side when standing places are looked for: thirty-two blocks across it, or blocks of four where it is small. */
export const blockOf = (n) => Math.max(4, Math.round(n / 32));

/**
 * How the current's direction goes round as one walks from a lattice point where it is
 * u to a neighbour where it is w, counted as crossings of one fixed direction, the
 * positive x: +1 if the direction passes it turning anticlockwise, −1 if clockwise,
 * nothing if it does not pass it.  The direction is taken to turn the lesser way round,
 * which is the way it turns along the straight line from u to w.  Summed round a
 * closed walk the crossings are the turns the direction has made, a whole number, and
 * no angle has been reckoned: adding and multiplying only, which a graphics card does as
 * JavaScript does (render/cardshaders.js counts the same crossings).  Where u and w
 * point exactly opposite ways the line passes through nothing and there is no lesser
 * way: it counts for nothing, walked either way, so that the two squares that share the
 * side agree.
 */
export function crossing(ux, uy, wx, wy) {
  if (uy < 0 && wy >= 0) return ux * wy - uy * wx > 0 ? 1 : 0;
  if (wy < 0 && uy >= 0) return ux * wy - uy * wx < 0 ? -1 : 0;
  return 0;
}

/**
 * Where the current stands still: the lattice squares round which its direction turns
 * once, [{ x, p, turns }], `turns` +1 where it goes round a centre (or out from a source,
 * or in to a sink) and −1 at a saddle.  Only where there is a current to speak of
 * nearby: the lattice is taken in blocks, and a block in which the current nowhere
 * reaches `floor` of its greatest is passed over, for where W is nothing the current is
 * nothing too and its direction is noise.  (Not square by square: at a standing place
 * the current is nothing by definition.)  Sizes are compared with x and p made
 * comparable by the box's sides; the turns do not depend on how they are.
 */
export function stagnation(grid, Jx, Jp, floor = 0.02) {
  const { nx, np, xs, ps, dx, dp, Lx, Lp } = grid, out = [];
  const B = blockOf(nx), bx = Math.ceil(nx / B), bp = Math.ceil(np / B), most = new Float64Array(bx * bp);
  // The square of the current's size, the greatest in each block and of all.
  let top = 0;
  for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) {
    const g = j * nx + i, ax = Jx[g] / Lx, ap = Jp[g] / Lp, size = ax * ax + ap * ap, b = Math.floor(j / B) * bx + Math.floor(i / B);
    if (size > most[b]) most[b] = size;
    if (size > top) top = size;
  }
  const least = floor * floor * top;
  const walk = (g, h) => crossing(Jx[g], Jp[g], Jx[h], Jp[h]);
  for (let j = 0; j < np - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (most[Math.floor(j / B) * bx + Math.floor(i / B)] < least) continue;
    const a = j * nx + i, b = a + 1, c = b + nx, d = a + nx;                    // round the square, anticlockwise
    const turns = walk(a, b) + walk(b, c) + walk(c, d) + walk(d, a);
    if (turns) out.push({ x: xs[i] + dx / 2, p: ps[j] + dp / 2, turns });
  }
  return out;
}
