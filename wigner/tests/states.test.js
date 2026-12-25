// The states to start from, against their closed forms and against the Wigner transform
// of their wave functions, summed straight from the definition (schrodinger.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grid } from '../js/physics/grid.js';
import { make, wigner, widths, minimalSp, overlap, laguerre, support, onRing, sample, KINDS } from '../js/physics/states.js';
import { observe, marginals, misfit } from '../js/physics/observables.js';
import { packetPsi, combine, normalise, lineFor, wignerOf } from './schrodinger.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = new Grid({ x: [-8, 8], p: [-8, 8], nx: 128 });
const energies = { T: (p) => p * p / 2, U: (x) => x * x / 2 };

test('a minimum packet: total 1, where it was put, as wide as asked, and pure', () => {
  for (const hbar of [1, 0.5]) {
    const spec = { x0: 1.2, p0: -0.7, sx: 0.6 }, o = observe(grid, make(grid, spec, { hbar }), { ...energies, hbar });
    close(o.norm, 1, 1e-12, 'the total'); close(o.x, 1.2, 1e-12, 'x'); close(o.p, -0.7, 1e-12, 'p');
    close(o.sx, 0.6, 1e-10, 'Δx'); close(o.sp, hbar / 1.2, 1e-10, 'Δp'); close(o.sx * o.sp, hbar / 2, 1e-10, 'Δx·Δp = ħ/2');
    close(o.purity, 1, 1e-10, 'purity'); close(o.negative, 0, 1e-14, 'nothing negative'); close(o.cov, 0, 1e-12, 'no leaning');
  }
});

test('a packet may be wider than the minimum, a mixture, and never narrower', () => {
  const o = observe(grid, make(grid, { x0: 0, p0: 0, sx: 0.8, sp: 1.2 }), energies);
  close(o.sp, 1.2, 1e-8, 'Δp as asked'); close(o.purity, 0.5 / (0.8 * 1.2), 1e-8, 'purity ħ/(2ΔxΔp)');
  assert.deepEqual(widths({ sx: 0.8, sp: 0.1 }), { sx: 0.8, sp: minimalSp(0.8) }, 'too narrow is made the minimum');
  close(widths({ sx: 0.8, sp: 0.1 }, 0.1).sp, 0.1, 1e-15, 'unless Planck\'s constant is small enough to allow it');
});

test('a packet is the Wigner transform of its wave function', () => {
  for (const hbar of [1, 0.6]) {
    const spec = { x0: 2.2, p0: -1.1, sx: 0.8 }, line = lineFor(grid, 2);
    assert.ok(misfit(make(grid, spec, { hbar }), wignerOf(packetPsi(line.xs, spec, hbar), line, grid, hbar)) < 1e-12);
  }
});

test('a cat is the Wigner transform of ψ₁ + e^(iφ)ψ₂, whatever the phase and wherever its mirror', () => {
  const line = lineFor(grid, 2);
  for (const hbar of [1, 0.6]) for (const phase of [0, 0.7, Math.PI]) for (const centre of [0, 0.4]) {
    const spec = { kind: 'cat', x0: 2.2, p0: -1.1, sx: 0.8, phase }, twin = { x0: 2 * centre - 2.2, p0: 1.1, sx: 0.8 };
    const psi = combine(packetPsi(line.xs, spec, hbar), packetPsi(line.xs, twin, hbar), phase);
    normalise(psi, line.dx);
    const d = misfit(make(grid, spec, { hbar, centre }), wignerOf(psi, line, grid, hbar));
    assert.ok(d < 1e-12, `ħ ${hbar}, phase ${phase}, centre ${centre}: ${d}`);
  }
});

test('a cat: total 1 by its closed normalisation, pure, and its densities are |ψ|² and |φ|²', () => {
  const spec = { kind: 'cat', x0: 2.5, p0: 0, sx: 0.7, phase: 0 }, W = make(grid, spec), o = observe(grid, W, energies);
  close(o.norm, 1, 1e-12, 'the total'); close(o.purity, 1, 1e-10, 'purity');
  // Two packets a long way apart: |ψ|² is the two bumps, and nothing between.
  const { rho, eta } = marginals(grid, W), g = (x, at) => Math.exp(-((x - at) ** 2) / (2 * 0.49)) / Math.sqrt(2 * Math.PI * 0.49);
  const N2 = 1 / (2 + 2 * overlap({ x0: 2.5, p0: 0 }, { x0: -2.5, p0: 0 }, 0.7).abs);
  for (const i of [20, 44, 64, 84, 100]) {
    const x = grid.xs[i], cross = 2 * Math.sqrt(g(x, 2.5) * g(x, -2.5));
    close(rho[i], N2 * (g(x, 2.5) + g(x, -2.5) + cross), 1e-12, `|ψ|² at ${x}`);
  }
  // In momentum the two interfere: |φ|² is one bump crossed by cos²(p·x0/ħ).
  const sp = 1 / 1.4;
  for (const j of [40, 56, 64, 70, 90]) {
    const p = grid.ps[j], bump = Math.exp(-(p * p) / (2 * sp * sp)) / Math.sqrt(2 * Math.PI * sp * sp);
    close(eta[j], N2 * bump * 4 * Math.cos(2.5 * p) ** 2, 1e-12, `|φ|² at ${p}`);
  }
});

test('the fringes between a cat\'s packets: 2πħ over their distance apart, and as strong as the packets', () => {
  for (const hbar of [1, 0.5]) {
    // Far enough apart for neither packet to reach the middle.
    const f = wigner({ kind: 'cat', x0: 5, p0: 0, sx: 0.7, phase: 0 }, { hbar });
    // On the line x = 0 midway, W goes as cos(Δx·p/ħ): its zeros are πħ/Δx apart.
    const period = (2 * Math.PI * hbar) / 10;
    close(f(0, period / 4), 0, 1e-9, 'a zero a quarter of a fringe up');
    close(f(0, period / 2) / f(0, 0), -Math.exp(-((period / 2) ** 2) / (2 * (hbar / 1.4) ** 2)), 1e-9, 'half a fringe up, negative');
    close(f(0, 0) / f(5, 0), 2, 1e-9, 'twice as high as either packet');
    // An odd cat is the other way up.
    close(wigner({ kind: 'cat', x0: 5, p0: 0, sx: 0.7, phase: Math.PI }, { hbar })(0, 0), -f(0, 0), 1e-9, 'the odd cat');
  }
  // The part below nothing: the fringes are a cosine under a bell of total 1, so as the
  // packets part and the fringes grow fine it tends to the mean of |cos| less nothing,
  // halved: 1/π.  From below, a bell being highest where its cosine is positive.
  // (On a lattice fine enough in p to add up |cos| properly.)
  const fine = new Grid({ x: [-8, 8], p: [-8, 8], nx: 64, np: 1024 });
  const near = observe(fine, make(fine, { kind: 'cat', x0: 2, p0: 0, sx: 0.7 }), energies).negative;
  const far = observe(fine, make(fine, { kind: 'cat', x0: 5, p0: 0, sx: 0.7 }), energies).negative;
  assert.ok(near < far && far < 1 / Math.PI, `${near}, ${far}, 1/π`);
  close(far, 1 / Math.PI, 1e-3, 'the part below nothing');
});

test('the overlap of two packets, against the integral', () => {
  const a = { x0: 0.9, p0: 0.4, sx: 0.8 }, b = { x0: -0.3, p0: -0.5, sx: 0.8 }, line = lineFor(grid, 2);
  for (const hbar of [1, 0.6]) {
    const pa = packetPsi(line.xs, a, hbar), pb = packetPsi(line.xs, b, hbar);
    let re = 0, im = 0;
    for (let i = 0; i < line.n; i++) { re += pa.re[i] * pb.re[i] + pa.im[i] * pb.im[i]; im += pa.re[i] * pb.im[i] - pa.im[i] * pb.re[i]; }
    const o = overlap(a, b, 0.8, hbar);
    close(o.abs * Math.cos(o.arg), re * line.dx, 1e-12, 'real part'); close(o.abs * Math.sin(o.arg), im * line.dx, 1e-12, 'imaginary part');
  }
});

test('a mixture of the same two packets has no fringes and half the purity', () => {
  const o = observe(grid, make(grid, { kind: 'mixture', x0: 3, p0: 0, sx: 0.7 }), energies);
  close(o.norm, 1, 1e-12, 'the total'); close(o.negative, 0, 1e-14, 'nothing negative'); close(o.purity, 0.5, 1e-7, 'purity');
});

test('Laguerre\'s polynomials', () => {
  close(laguerre(0, 1.3), 1, 0, 'L0'); close(laguerre(1, 1.3), -0.3, 1e-15, 'L1');
  close(laguerre(2, 1.3), 1 - 2.6 + 1.69 / 2, 1e-15, 'L2');
  close(laguerre(3, 2), 1 - 6 + 6 - 8 / 6, 1e-14, 'L3');
});

test('a level of the harmonic well: (−1)ⁿ/πħ at its middle, energy (n + ½)ħω, pure', () => {
  for (const [n, hbar, omega, m] of [[0, 1, 1, 1], [1, 1, 1, 1], [3, 1, 1.5, 1], [2, 0.6, 1, 2]]) {
    const U = (x) => 0.5 * m * omega * omega * x * x, T = (p) => p * p / (2 * m);
    const W = make(grid, { kind: 'number', n, x0: 0, p0: 0 }, { hbar, omega, m }), o = observe(grid, W, { T, U, hbar });
    close(o.norm, 1, 1e-9, `level ${n}: the total`); close(o.purity, 1, 1e-8, 'purity');
    close(o.energy, (n + 0.5) * hbar * omega, 1e-8, 'energy');
    close(wigner({ kind: 'number', n, x0: 0, p0: 0 }, { hbar, omega, m })(0, 0), (n % 2 ? -1 : 1) / (Math.PI * hbar), 1e-14, 'the middle');
  }
  // The first level's part below nothing is 2/√e − 1.  (The sum is of |W|, which has a
  // corner where W crosses nothing: it is right to the square of the spacing, no better.)
  close(observe(grid, make(grid, { kind: 'number', n: 1, x0: 0, p0: 0 }), energies).negative, 2 / Math.sqrt(Math.E) - 1, 1e-3, 'the negative part of level 1');
});

test('a level is the Wigner transform of its wave function', () => {
  const line = lineFor(grid, 2), psi = { re: new Float64Array(line.n), im: new Float64Array(line.n) };
  // ψ₂(x) ∝ (2x² − 1) exp(−x²/2).
  for (let i = 0; i < line.n; i++) psi.re[i] = (2 * line.xs[i] ** 2 - 1) * Math.exp(-(line.xs[i] ** 2) / 2);
  normalise(psi, line.dx);
  assert.ok(misfit(make(grid, { kind: 'number', n: 2, x0: 0, p0: 0 }), wignerOf(psi, line, grid)) < 1e-12);
});

test('the rectangle a state is said to keep to holds all but a hundred-millionth of it', () => {
  const big = new Grid({ x: [-16, 16], p: [-16, 16], nx: 256 });
  for (const spec of [{ kind: 'packet', x0: 1, p0: -2, sx: 0.5 }, { kind: 'packet', x0: 1, p0: -2, sx: 0.5, sp: 2 }, { kind: 'cat', x0: 3, p0: 1, sx: 0.7 }, { kind: 'mixture', x0: 3, p0: 1, sx: 0.7 }, { kind: 'number', n: 4, x0: 1, p0: 0 }]) {
    const f = wigner(spec), box = support(spec);
    let out = 0, all = 0;
    for (let j = 0; j < big.np; j++) for (let i = 0; i < big.nx; i++) {
      const x = big.xs[i], p = big.ps[j], a = Math.abs(f(x, p));
      all += a; if (x < box.x[0] || x > box.x[1] || p < box.p[0] || p > box.p[1]) out += a;
    }
    assert.ok(out / all < 1e-8, `${spec.kind}: ${out / all}`);
  }
  assert.deepEqual(KINDS, ['packet', 'cat', 'mixture', 'number']);
});

test('on a ring a packet near the seam is whole, and the same from any turn', () => {
  const ring = new Grid({ x: [-Math.PI, Math.PI], p: [-10, 10], nx: 64 }), spec = { x0: 3, p0: 1, sx: 0.4 };
  const f = onRing(wigner(spec), ring), o = observe(ring, sample(ring, f), energies);
  close(o.norm, 1, 1e-10, 'the total');
  close(f(-3, 1), f(-3 + 2 * Math.PI, 1), 1e-15, 'one turn on'); close(f(0.3, 0.2), f(0.3 - 6 * Math.PI, 0.2), 1e-15, 'three turns back');
  assert.ok(f(-Math.PI + 0.01, 1) > 0.3 * f(3, 1), 'the part past the seam is there');
  close(observe(ring, make(ring, spec, { wrap: true }), energies).norm, 1, 1e-10, 'and make() does the same');
});
