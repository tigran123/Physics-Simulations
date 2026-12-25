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
// Two things the quantum current does that the classical cannot.  Where W is below
// nothing it runs against the velocity.  And it has places of its own where it stands
// still, away from the places where a classical particle would (`stagnation`): they are
// made and unmade in pairs as the state moves (Steuernagel, Kakofengitis and Ritter,
// Phys. Rev. Lett. 110, 030401 (2013)).

import { FFT } from '../../../shared/fft.js';
import { kinetic } from './propagator.js';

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
      const cu = this.chordU = new Float64Array(nx * np);        // [i·np + l]
      for (let i = 0; i < nx; i++) for (let l = 0; l < np; l++) {
        const th = theta[l], s = 0.5 * hbar * th;
        let q = th === 0 ? dU(xs[i]) : (diff ? diff(xs[i], s) : U(xs[i] + s) - U(xs[i] - s)) / (hbar * th);
        cu[i * np + l] = Number.isFinite(q) ? q : 0;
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

/**
 * Where the current stands still: the lattice squares round which its direction turns
 * once, [{ x, p, turns }], `turns` +1 where it goes round a centre (or out from a source,
 * or in to a sink) and −1 at a saddle.  Lengths in x and p are made comparable by the
 * box's sides.  Only where there is a current to speak of nearby: the lattice is taken
 * in blocks, and a block in which the current nowhere reaches `floor` of its greatest
 * is passed over, for where W is nothing the current is nothing too and its direction is
 * noise.  (Not square by square: at a standing place the current is nothing by
 * definition.)
 */
export function stagnation(grid, Jx, Jp, floor = 0.02) {
  const { nx, np, xs, ps, dx, dp, Lx, Lp } = grid, out = [];
  const B = Math.max(4, Math.round(nx / 32)), bx = Math.ceil(nx / B), bp = Math.ceil(np / B), most = new Float64Array(bx * bp);
  let top = 0;
  for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) {
    const g = j * nx + i, size = Math.hypot(Jx[g] / Lx, Jp[g] / Lp), b = Math.floor(j / B) * bx + Math.floor(i / B);
    if (size > most[b]) most[b] = size;
    if (size > top) top = size;
  }
  // The current's direction at every lattice point of a block that counts, taken once.
  const least = floor * top, dir = new Float64Array(nx * np);
  for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) {
    const bj = Math.floor(j / B), bi = Math.floor(i / B);
    // (A point on a block's first row or column is also a corner of squares in the block before.)
    if (most[bj * bx + bi] < least && (i % B || !bi || most[bj * bx + bi - 1] < least) && (j % B || !bj || most[(bj - 1) * bx + bi] < least)
      && (i % B || j % B || !bi || !bj || most[(bj - 1) * bx + bi - 1] < least)) continue;
    const g = j * nx + i;
    dir[g] = Math.atan2(Jp[g] / Lp, Jx[g] / Lx);
  }
  // How far the direction turns from lattice point a to its neighbour b: the lesser way
  // round.  Where the two directions are exactly opposite (the standing place is on the
  // line between them, which on a lattice laid evenly about a well's bottom is no rare
  // thing) there is no lesser way, and it is settled by which point comes first, so that
  // the two squares that share the side agree, one taking it as the other's reverse.
  const turn = (a, b) => {
    let d = dir[b] - dir[a];
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d <= -Math.PI) d += 2 * Math.PI;
    return Math.abs(Math.abs(d) - Math.PI) < 1e-9 ? (a < b ? Math.PI : -Math.PI) : d;
  };
  for (let j = 0; j < np - 1; j++) for (let i = 0; i < nx - 1; i++) {
    if (most[Math.floor(j / B) * bx + Math.floor(i / B)] < least) continue;
    const a = j * nx + i, b = a + 1, c = b + nx, d = a + nx;                    // round the square, anticlockwise
    const turns = Math.round((turn(a, b) + turn(b, c) + turn(c, d) + turn(d, a)) / (2 * Math.PI));
    if (turns) out.push({ x: xs[i] + dx / 2, p: ps[j] + dp / 2, turns });
  }
  return out;
}
