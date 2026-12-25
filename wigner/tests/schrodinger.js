// The Schrödinger equation, for the tests: an independent road to the same Wigner
// function.  ψ(x, t) is carried by the usual split step (half a kinetic turn in k, a
// whole potential turn in x, half a kinetic turn), and its Wigner function is summed
// straight from the definition.  Nothing here is used by the pages.
//
// ψ is kept on a line wider than the Wigner function's box (`lineFor`), with the same
// spacing.  It has to be: ψ falls away as the square root of W does, so a box that holds
// W to a part in a million holds ψ to a part in a thousand, and W near the box's edge is
// made of ψ from beyond it.

import { FFT } from '../../shared/fft.js';

/** A minimum packet's ψ on places xs, with the symmetric phase states.js describes. */
export function packetPsi(xs, { x0, p0, sx }, hbar = 1) {
  const re = new Float64Array(xs.length), im = new Float64Array(xs.length);
  const norm = (2 * Math.PI * sx * sx) ** -0.25;
  for (let i = 0; i < xs.length; i++) {
    const q = xs[i] - x0, a = norm * Math.exp((-q * q) / (4 * sx * sx)), ph = (p0 * (xs[i] - 0.5 * x0)) / hbar;
    re[i] = a * Math.cos(ph); im[i] = a * Math.sin(ph);
  }
  return { re, im };
}

/** a·ψ₁ + b·e^(iφ)·ψ₂, not normalised. */
export function combine(one, two, phase = 0) {
  const c = Math.cos(phase), s = Math.sin(phase), n = one.re.length;
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) { re[i] = one.re[i] + c * two.re[i] - s * two.im[i]; im[i] = one.im[i] + s * two.re[i] + c * two.im[i]; }
  return { re, im };
}

/** ∫|ψ|² dx, and ψ divided by its root. */
export function normalise(psi, dx) {
  let s = 0;
  for (let i = 0; i < psi.re.length; i++) s += psi.re[i] ** 2 + psi.im[i] ** 2;
  const k = 1 / Math.sqrt(s * dx);
  for (let i = 0; i < psi.re.length; i++) { psi.re[i] *= k; psi.im[i] *= k; }
  return s * dx;
}

/**
 * A line for ψ about a lattice: `factor` times as long, the same spacing, the lattice's
 * places among its own (place i of the lattice is place i + shift of the line).
 */
export function lineFor(grid, factor = 2) {
  const n = factor * grid.nx, shift = (n - grid.nx) / 2, dx = grid.dx;
  const xs = new Float64Array(n), lambda = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = grid.x0 + (i - shift) * dx;
    lambda[i] = (2 * Math.PI * (i <= n / 2 ? i : i - n)) / (n * dx);
  }
  return { n, shift, dx, xs, lambda };
}

/** n steps of dt for ψ on a line, under T(p) + U(x). */
export function evolve(psi, line, { T, U, hbar = 1 }, dt, n) {
  const { n: N, xs, lambda } = line, fft = new FFT(N);
  const turn = (angle) => { const c = new Float64Array(N), s = new Float64Array(N); for (let i = 0; i < N; i++) { c[i] = Math.cos(angle(i)); s[i] = Math.sin(angle(i)); } return { c, s }; };
  const half = turn((k) => (-0.5 * dt * T(hbar * lambda[k])) / hbar), whole = turn((k) => (-dt * T(hbar * lambda[k])) / hbar);
  const pot = turn((i) => (-dt * U(xs[i])) / hbar);
  const apply = ({ c, s }) => { for (let i = 0; i < N; i++) { const r = psi.re[i], m = psi.im[i]; psi.re[i] = r * c[i] - m * s[i]; psi.im[i] = r * s[i] + m * c[i]; } };
  const kinetic = (t) => { fft.run(psi.re, psi.im); apply(t); fft.run(psi.re, psi.im, true); };
  kinetic(half);
  for (let s = 1; s <= n; s++) { apply(pot); kinetic(s < n ? whole : half); }
}

/**
 * W(x_i, p_j) = (1/πħ) Σ_k ψ*(x_i + k·dx) ψ(x_i − k·dx) exp(2i·p_j·k·dx/ħ) dx, at the
 * lattice's places and momenta, from ψ on the line about it.
 */
export function wignerOf(psi, line, grid, hbar = 1) {
  const { nx, np, ps, dx } = grid, W = new Float64Array(nx * np);
  const cr = new Float64Array(line.n), ci = new Float64Array(line.n);
  for (let i = 0; i < nx; i++) {
    const at = i + line.shift, reach = Math.min(at, line.n - 1 - at);
    for (let k = 0; k <= reach; k++) {
      // ψ*(x + y)·ψ(x − y)
      const ar = psi.re[at + k], ai = -psi.im[at + k], br = psi.re[at - k], bi = psi.im[at - k];
      cr[k] = ar * br - ai * bi; ci[k] = ar * bi + ai * br;
    }
    for (let j = 0; j < np; j++) {
      const w = (2 * ps[j] * dx) / hbar;
      let sum = cr[0];
      // The terms at k and −k are each other's conjugates: twice the real part.
      for (let k = 1; k <= reach; k++) sum += 2 * (cr[k] * Math.cos(w * k) - ci[k] * Math.sin(w * k));
      W[j * nx + i] = (sum * dx) / (Math.PI * hbar);
    }
  }
  return W;
}
