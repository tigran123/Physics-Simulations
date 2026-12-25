// What can be read off a Wigner function.
//
// Averages are taken as if W were a probability, and come out right though it is not
// one: ⟨A⟩ = ∫∫ A(x, p) W dx dp for anything that is a function of x alone or of p alone,
// which is all that is asked here.  Three numbers are not averages:
//
//   purity     2πħ ∫∫ W² dx dp.  One for a pure state, less for a mixture, and constant
//              under the quantum evolution.  Its reciprocal is the area of phase space the
//              state takes up, in units of h = 2πħ: a pure state takes one cell.
//   negative   ∫∫ (|W| − W)/2 dx dp: how much of W is below nothing.  A classical
//              evolution of a positive W keeps it at nothing; a quantum one does not.
//   edge       the probability of finding the particle in the outer band of the box
//              (three in a hundred of its width, at each side), in x and in p: the
//              densities summed over the band.  The box is a torus (grid.js); when this
//              is no longer small, what is seen is no longer the particle's.
//   fineness   the share of W's variation that is in waves of fewer than three lattice
//              points, along x and along p (`fineness`, below).  A lattice can say
//              nothing true of such waves, and a state it serves has none: a Gaussian has
//              a share of 10⁻³⁰.  A state grows them when it spreads further than the
//              lattice was made for (its fringes in p are 2πħ over its extent in x apart)
//              or when Planck's constant is turned down below Grid.hbarMin.

import { FFT } from '../../../shared/fft.js';

/**
 * When to say so.  `edge`: this much of the particle at the box's sides, and the box is
 * too small for the state; in a scene where nothing holds the particle, `end`, and the
 * scene is over.  `fine`: this share of the state in waves the lattice cannot carry (a
 * hundredth, in amplitude), and the lattice is too coarse for it.
 */
export const WATCH = { edge: 1e-4, end: 1e-3, fine: 1e-4 };

/** The densities: rho(x) = ∫W dp and eta(p) = ∫W dx.  Arrays may be given to be filled. */
export function marginals(grid, W, rho = new Float64Array(grid.nx), eta = new Float64Array(grid.np)) {
  const { nx, np, dx, dp } = grid;
  rho.fill(0);
  for (let j = 0; j < np; j++) {
    let s = 0;
    for (let i = 0, o = j * nx; i < nx; i++) { const w = W[o + i]; s += w; rho[i] += w; }
    eta[j] = s * dx;
  }
  for (let i = 0; i < nx; i++) rho[i] *= dp;
  return { rho, eta };
}

/** How many lattice points at each side count as the box's edge. */
export const edgeBand = (n) => Math.max(2, Math.round(n / 32));

/**
 * The lattice's sums, which is all that the numbers below are made of: for each
 * momentum, along its row, `row` = ΣW, `rowX` = ΣW·x, `squares` = ΣW², `absolute` = Σ|W|;
 * and for each place, down its column, `col` = ΣW.  JavaScript makes them here; where
 * the graphics card keeps the state (render/card.js) the card makes them, and the same
 * `fromSums` makes the same numbers of them.
 */
export function sums(grid, W) {
  const { nx, np, xs } = grid;
  const row = new Float64Array(np), rowX = new Float64Array(np), squares = new Float64Array(np), absolute = new Float64Array(np);
  const col = new Float64Array(nx);
  for (let j = 0; j < np; j++) {
    let r = 0, rx = 0, sq = 0, ab = 0;
    for (let i = 0, o = j * nx; i < nx; i++) {
      const w = W[o + i];
      r += w; rx += w * xs[i]; sq += w * w; ab += w < 0 ? -w : w;
      col[i] += w;
    }
    row[j] = r; rowX[j] = rx; squares[j] = sq; absolute[j] = ab;
  }
  return { row, rowX, squares, absolute, col };
}

/**
 * { norm, x, p, sx, sp, cov, kinetic, potential, energy, purity, negative, edgeX, edgeP }
 * from the lattice's sums (`sums`, above), given the energies as functions T(p) and U(x)
 * and Planck's constant.  `sx` and `sp` are the spreads Δx and Δp; `cov` is
 * ⟨(x − ⟨x⟩)(p − ⟨p⟩)⟩.
 */
export function fromSums(grid, { row, rowX, squares, absolute, col }, { T, U, hbar = 1 }) {
  const { nx, np, xs, ps, cell } = grid;
  const bx = edgeBand(nx), bp = edgeBand(np);
  let norm = 0, sumX = 0, sumP = 0, sumXX = 0, sumPP = 0, sumXP = 0, kin = 0, pot = 0;
  let sq = 0, ab = 0, atX = 0, atP = 0;
  for (let j = 0; j < np; j++) {
    const p = ps[j], r = row[j];
    norm += r; sumX += rowX[j]; sumP += r * p; sumPP += r * p * p; sumXP += rowX[j] * p;
    kin += r * T(p);
    sq += squares[j]; ab += absolute[j];
    if (j < bp || j >= np - bp) atP += Math.abs(r);
  }
  for (let i = 0; i < nx; i++) {
    const c = col[i];
    sumXX += c * xs[i] * xs[i];
    pot += c * U(xs[i]);
    if (i < bx || i >= nx - bx) atX += Math.abs(c);
  }
  const x = sumX / norm, p = sumP / norm;
  const vx = sumXX / norm - x * x, vp = sumPP / norm - p * p;
  return {
    norm: norm * cell,
    x, p,
    sx: Math.sqrt(Math.max(0, vx)), sp: Math.sqrt(Math.max(0, vp)),
    cov: sumXP / norm - x * p,
    kinetic: kin * cell, potential: pot * cell, energy: (kin + pot) * cell,
    purity: 2 * Math.PI * hbar * sq * cell,
    negative: 0.5 * (ab - norm) * cell,
    edgeX: atX / norm, edgeP: atP / norm,
  };
}

/** The same for W on `grid`: its sums, and the numbers of them. */
export function observe(grid, W, energies) {
  return fromSums(grid, sums(grid, W), energies);
}

/** The densities from the lattice's sums: rho(x) = ∫W dp and eta(p) = ∫W dx. */
export function densities(grid, { row, col }, rho = new Float64Array(grid.nx), eta = new Float64Array(grid.np)) {
  for (let i = 0; i < grid.nx; i++) rho[i] = col[i] * grid.dp;
  for (let j = 0; j < grid.np; j++) eta[j] = row[j] * grid.dx;
  return { rho, eta };
}

/** ∫∫|a − b| dx dp over ∫∫|b| dx dp: how far two Wigner functions on one lattice are apart. */
export function misfit(a, b) {
  let d = 0, s = 0;
  for (let i = 0; i < a.length; i++) { d += Math.abs(a[i] - b[i]); s += Math.abs(b[i]); }
  return d / s;
}

/**
 * { x, p }: of the sum of the squares of W's Fourier components along x (and along p),
 * the share that belongs to the upper third of the lattice's waves.  Costs about two
 * thirds of a step of the propagator, so it is for now and then, not for every picture.
 */
export function fineness(grid, W) {
  const { nx, np } = grid;
  const share = (n, count, read) => {
    const fft = new FFT(n), re = new Float64Array(n), im = new Float64Array(n);
    let high = 0, all = 0;
    for (let c = 0; c < count; c++) {
      read(c, re); im.fill(0);
      fft.run(re, im);
      for (let k = 1; k <= n / 2; k++) {                     // the wave at zero is the total, not a variation
        const power = (re[k] * re[k] + im[k] * im[k]) * (k < n / 2 ? 2 : 1);
        all += power;
        if (3 * k > n) high += power;
      }
    }
    return all > 0 ? high / all : 0;
  };
  return {
    x: share(nx, np, (j, out) => { for (let i = 0, o = j * nx; i < nx; i++) out[i] = W[o + i]; }),
    p: share(np, nx, (i, out) => { for (let j = 0, o = i; j < np; j++, o += nx) out[j] = W[o]; }),
  };
}
