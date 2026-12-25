// How a Wigner function moves.
//
// For a particle of energy H = T(p) + U(x) the function W(x, p, t) obeys
//
//     ∂W/∂t = (1/iħ) [ T(p − ½iħ ∂/∂x) − T(p + ½iħ ∂/∂x) ] W
//           + (1/iħ) [ U(x + ½iħ ∂/∂p) − U(x − ½iħ ∂/∂p) ] W          (Moyal)
//
// which is the Schrödinger equation written for W, with nothing left out.  Let ħ go to
// nothing in the brackets and it is Liouville's equation of classical mechanics,
//
//     ∂W/∂t = −T′(p) ∂W/∂x + U′(x) ∂W/∂p.
//
// Each bracket is plain multiplication once W is Fourier-transformed in the variable it
// differentiates.  With λ dual to x and θ dual to p (grid.js):
//
//     kinetic     W(λ, p) turns by  exp(−i·dt·RT),   RT = [T(p + ½ħλ) − T(p − ½ħλ)]/ħ
//     potential   W(x, θ) turns by  exp(+i·dt·RU),   RU = [U(x + ½ħθ) − U(x − ½ħθ)]/ħ
//
// and classically RT = λ·T′(p), RU = θ·U′(x): the same two with the differences replaced
// by derivatives.  So one program serves both mechanics, and they differ in two tables
// of rates.  The rates are real, and every multiplier has modulus one.
//
// The two parts are taken in turn, half a kinetic step, a whole potential step, half a
// kinetic step: each part exactly, the pair to second order in dt.  This is the method of
// Cabrera, Bondar, Jacobs and Rabitz (Phys. Rev. A 92, 042122 (2015)), as in Tigran's
// wignerf, whose conventions these are.
//
// Three things done here that are worth knowing:
//
//   * W is real, so its transform at −λ is the conjugate of that at λ.  Two rows are
//     therefore transformed as one, the first as the real part and the second as the
//     imaginary, and taken apart again by that symmetry: half the transforms.
//   * The lattice's highest wave is its own negative, so no odd rate can be given to it
//     without making W complex.  It is given none.  A state the lattice resolves has
//     nothing there.
//   * A step back is the same step with the multipliers conjugated, and undoes a step
//     forward to rounding: the past is computed, not remembered.
//
// One thing not done, though it was tried.  W(x, θ) is ψ*(x + ½ħθ)·ψ(x − ½ħθ), and ψ is
// nothing deep inside a wall; so the parts of W that would need the particle there could
// be put to nothing at each step, and they hold only what rounding and the box's edges
// have left in them.  It made the Morse well a few times truer and the others hardly at
// all, and a step back no longer undid a step forward: what is put to nothing stays
// nothing.  Exact reversal was kept instead.

import { FFT } from '../../../shared/fft.js';

/** The speed of light in atomic units: the reciprocal of the fine-structure constant. */
export const C_AU = 137.035999084;

/**
 * The kinetic energy of a mass m, and what the propagator needs of it.  With c infinite
 * (the default) it is p²/2m; with c finite, √(p²c² + m²c⁴) − mc².  Both are written so
 * that nothing large is subtracted from anything large.
 *
 *   T(p)            the energy
 *   v(p)            T′(p), the velocity
 *   rate(p, λ, ħ)   [T(p + ½ħλ) − T(p − ½ħλ)]/ħ
 */
export function kinetic(m = 1, c = Infinity) {
  if (!Number.isFinite(c)) {
    return {
      relativistic: false,
      T: (p) => (p * p) / (2 * m),
      v: (p) => p / m,
      rate: (p, lam) => (p * lam) / m,           // exact, and no ħ in it: T is quadratic
    };
  }
  const c2 = c * c, mc2 = m * c2;
  const E = (p) => Math.sqrt(p * p * c2 + mc2 * mc2);
  return {
    relativistic: true,
    T: (p) => (p * p * c2) / (E(p) + mc2),                                      // E − mc²
    v: (p) => (p * c2) / E(p),
    rate: (p, lam, hbar) => (2 * p * lam * c2) / (E(p + 0.5 * hbar * lam) + E(p - 0.5 * hbar * lam)),   // (E₊ − E₋)/ħ
  };
}

export class Propagator {
  /**
   * `U(x)` and its derivative `dU(x)`; optionally `diff(x, s)` = U(x + s) − U(x − s) in
   * closed form, where there is one, in place of the subtraction.  `quantum: false` is
   * Liouville's equation.  Atomic units: `hbar` is 1 unless Planck's constant is being
   * scaled, `m` is in electron masses, `c` is infinite for p²/2m.
   */
  constructor(grid, { U, dU, diff = null, m = 1, hbar = 1, c = Infinity, quantum = true }) {
    this.grid = grid;
    this.quantum = quantum; this.hbar = hbar; this.m = m; this.c = c;
    this.kin = kinetic(m, c);
    this.U = U; this.dU = dU;
    const { nx, np, xs, ps, lambda, theta } = grid;
    const hx = nx / 2, hp = np / 2;
    this.fx = new FFT(nx);
    this.fp = np === nx ? this.fx : new FFT(np);
    const n = Math.max(nx, np);
    this.re = new Float64Array(n); this.im = new Float64Array(n);

    // The rates, for the waves from zero to the highest: the rest follow by symmetry.
    // Element [j·(hx + 1) + k] is row j's; the first and the last of a row stay zero.
    const rateT = this.rateT = new Float64Array((hx + 1) * np);
    for (let j = 0; j < np; j++) {
      const p = ps[j], o = j * (hx + 1);
      for (let k = 1; k < hx; k++) {
        rateT[o + k] = quantum ? this.kin.rate(p, lambda[k], hbar) : lambda[k] * this.kin.v(p);
      }
    }
    const rateU = this.rateU = new Float64Array((hp + 1) * nx);
    for (let i = 0; i < nx; i++) {
      const x = xs[i], o = i * (hp + 1), slope = dU(x);
      for (let l = 1; l < hp; l++) {
        let r;
        if (quantum) {
          const s = 0.5 * hbar * theta[l];
          r = (diff ? diff(x, s) : U(x + s) - U(x - s)) / hbar;
        } else r = theta[l] * slope;
        // A potential that is beyond all numbers so far outside the box turns a wave no
        // lattice resolves; it is left alone.
        rateU[o + l] = Number.isFinite(r) ? r : 0;
      }
    }
    this.dt = 0;
    this.tables = null;
  }

  /** Makes ready for steps of dt: the cosines and sines of every angle to be turned by. */
  setStep(dt) {
    if (dt === this.dt && this.tables) return;
    const table = (rates, factor) => {
      const cos = new Float64Array(rates.length), sin = new Float64Array(rates.length);
      for (let i = 0; i < rates.length; i++) { const a = factor * rates[i]; cos[i] = Math.cos(a); sin[i] = Math.sin(a); }
      return { cos, sin };
    };
    // Every multiplier is written exp(−i·angle): the potential's angle is −dt·RU.
    this.tables = { whole: table(this.rateT, dt), half: table(this.rateT, 0.5 * dt), pot: table(this.rateU, -dt) };
    this.dt = dt;
  }

  /**
   * n steps of dt on W, in place; backward in time with `back`.  The half kinetic steps
   * that meet between two steps are taken as one.
   */
  step(W, n = 1, back = false) {
    if (!this.tables) throw new Error('setStep(dt) comes before step()');
    const { whole, half, pot } = this.tables, sign = back ? -1 : 1;
    this.#rows(W, half, sign);
    for (let s = 1; s <= n; s++) {
      this.#columns(W, pot, sign);
      this.#rows(W, s < n ? whole : half, sign);
    }
  }

  /** Half a kinetic step alone, or with `whole` a whole one; and the potential's: for tests, and for current.js. */
  kineticStep(W, whole = false, back = false) { this.#rows(W, whole ? this.tables.whole : this.tables.half, back ? -1 : 1); }
  potentialStep(W, back = false) { this.#columns(W, this.tables.pot, back ? -1 : 1); }

  /** The kinetic part: every row transformed in x, turned, and transformed back; two rows at a time. */
  #rows(W, { cos, sin }, sign) {
    const { nx, np } = this.grid, { re, im } = this, fft = this.fx, w = nx / 2 + 1;
    for (let j = 0; j < np; j += 2) {
      const a = j * nx, b = a + nx;
      for (let i = 0; i < nx; i++) { re[i] = W[a + i]; im[i] = W[b + i]; }
      fft.run(re, im);
      turn(re, im, nx, cos, sin, j * w, (j + 1) * w, sign);
      fft.run(re, im, true);
      for (let i = 0; i < nx; i++) { W[a + i] = re[i]; W[b + i] = im[i]; }
    }
  }

  /** The potential's part: the same down the columns, in p. */
  #columns(W, { cos, sin }, sign) {
    const { nx, np } = this.grid, { re, im } = this, fft = this.fp, w = np / 2 + 1;
    for (let i = 0; i < nx; i += 2) {
      for (let j = 0, o = i; j < np; j++, o += nx) { re[j] = W[o]; im[j] = W[o + 1]; }
      fft.run(re, im);
      turn(re, im, np, cos, sin, i * w, (i + 1) * w, sign);
      fft.run(re, im, true);
      for (let j = 0, o = i; j < np; j++, o += nx) { W[o] = re[j]; W[o + 1] = im[j]; }
    }
  }
}

/**
 * re + i·im is the transform of a + i·b, where a and b are two real lines.  This takes
 * the two transforms apart (A at −k is the conjugate of A at k, and so for B), turns A by
 * the angles at oa and B by those at ob, and puts them together again.  The waves at
 * zero and at the top are left as they are.
 */
function turn(re, im, n, cos, sin, oa, ob, sign) {
  for (let k = 1, half = n / 2; k < half; k++) {
    const m = n - k;
    const zr = re[k], zi = im[k], yr = re[m], yi = im[m];
    const ar = 0.5 * (zr + yr), ai = 0.5 * (zi - yi);          // A at k
    const br = 0.5 * (zi + yi), bi = 0.5 * (yr - zr);          // B at k
    const ca = cos[oa + k], sa = sign * sin[oa + k], cb = cos[ob + k], sb = sign * sin[ob + k];
    const Ar = ar * ca + ai * sa, Ai = ai * ca - ar * sa;      // times exp(−i·angle)
    const Br = br * cb + bi * sb, Bi = bi * cb - br * sb;
    re[k] = Ar - Bi; im[k] = Ai + Br;                          // A + iB at k
    re[m] = Ar + Bi; im[m] = Br - Ai;                          // conj(A) + i·conj(B) at −k
  }
}
