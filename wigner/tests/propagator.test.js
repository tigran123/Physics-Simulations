// The propagator, against what is known in closed form about a Wigner function's motion.
// Several of these are the anchors of Tigran's wignerf (backend/tests/test_propagator.py),
// carried over.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grid } from '../js/physics/grid.js';
import { Propagator, kinetic, C_AU } from '../js/physics/propagator.js';
import { make } from '../js/physics/states.js';
import { observe, misfit, marginals } from '../js/physics/observables.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const worst = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

const grid = new Grid({ x: [-8, 8], p: [-8, 8], nx: 128 });
const well = { U: (x) => 0.5 * x * x, dU: (x) => x };
// A well whose wider swings are the quicker, gentle enough for this box to hold the packet's outskirts.
const quartic = { U: (x) => 0.5 * x * x + 0.025 * x ** 4, dU: (x) => x + 0.1 * x ** 3 };
const inQuartic = () => make(grid, { x0: 2, p0: 0, sx: Math.SQRT1_2 });
const coherent = () => make(grid, { x0: 2, p0: 0, sx: Math.SQRT1_2 });
const run = (prop, W0, dt, n, back = false) => { const W = W0.slice(); prop.setStep(dt); prop.step(W, n, back); return W; };

test('the lattice: places, momenta and their duals in the transform\'s order', () => {
  const g = new Grid({ x: [-3, 5], p: [-2, 2], nx: 16, np: 8 });
  close(g.dx, 0.5, 1e-15, 'dx'); close(g.dp, 0.5, 1e-15, 'dp');
  close(g.xs[0], -3, 0, 'the first place'); close(g.xs[15], 4.5, 1e-15, 'the last place');
  close(g.lambda[1], (2 * Math.PI) / 8, 1e-15, 'the first wave fits the box once');
  close(g.lambda[8], Math.PI / 0.5, 1e-12, 'the highest is π/dx');
  close(g.lambda[15], -g.lambda[1], 1e-15, 'and the last is the first, negative');
  assert.throws(() => new Grid({ x: [0, 1], p: [0, 1], nx: 100 }), /powers of two/);
});

test('kinetic energy: p²/2m, and √(p²c² + m²c⁴) − mc² without loss of figures', () => {
  const nr = kinetic(2);
  close(nr.T(3), 9 / 4, 1e-15, 'p²/2m'); close(nr.v(3), 1.5, 1e-15, 'p/m');
  // At small p/mc the relativistic energy is p²/2m − p⁴/8m³c² + p⁶/16m⁵c⁴; taken as a
  // difference of two numbers of size mc² it would be right to twelve figures at best.
  const rel = kinetic(1, C_AU), p = 0.01;
  const series = p * p / 2 - p ** 4 / (8 * C_AU ** 2) + p ** 6 / (16 * C_AU ** 4);
  close(rel.T(p) / series, 1, 1e-15, 'T at small p');
  close(rel.v(1e6), C_AU, 1e-5, 'no momentum makes a speed above c');
  assert.ok(rel.v(1e6) < C_AU, 'nor equal to it');
  // The rate is [T(p + ħλ/2) − T(p − ħλ/2)]/ħ.
  const slow = kinetic(1, 3), E = (q) => Math.sqrt(q * q * 9 + 81);
  close(slow.rate(1.3, 0.7, 0.9), (E(1.3 + 0.315) - E(1.3 - 0.315)) / 0.9, 1e-13, 'the rate');
  close(slow.T(2), E(2) - 9, 1e-13, 'T at a moderate p');
});

test('in a harmonic well the quantum rates are the classical ones, and so is the evolution', () => {
  const q = new Propagator(grid, { ...well, quantum: true }), c = new Propagator(grid, { ...well, quantum: false });
  assert.ok(worst(q.rateU, c.rateU) < 1e-12 && worst(q.rateT, c.rateT) === 0, 'the rates');
  const W0 = coherent();
  assert.ok(worst(run(q, W0, 0.01, 200), run(c, W0, 0.01, 200)) < 1e-10, 'the evolution');
  // And with the difference of the potential given in closed form, bit for bit.
  const exact = new Propagator(grid, { ...well, diff: (x, s) => 2 * x * s, quantum: true });
  assert.ok(worst(exact.rateU, c.rateU) < 1e-13, 'the closed difference');
});

test('the total, and the sum of squares, are kept', () => {
  const prop = new Propagator(grid, { ...quartic, quantum: true });
  const W0 = inQuartic();
  const before = observe(grid, W0, { T: prop.kin.T, U: quartic.U }), after = observe(grid, run(prop, W0, 0.02, 600), { T: prop.kin.T, U: quartic.U });
  close(after.norm, before.norm, 1e-12, 'the total');
  close(after.purity, before.purity, 1e-11, 'the purity');
  close(after.energy, before.energy, 1e-3, 'the energy');
  assert.ok(after.negative > 0.05, `and the state has gone where no classical one can: ${after.negative}`);
});

test('a coherent state comes round to itself, to the second order of the step', () => {
  const prop = new Propagator(grid, { ...well, quantum: true }), W0 = coherent();
  const off = (n) => misfit(run(prop, W0, (2 * Math.PI) / n, n), W0);
  const coarse = off(128), fine = off(256);
  assert.ok(coarse < 2e-3, `after one period: ${coarse}`);
  close(coarse / fine, 4, 0.1, 'halving the step quarters the error');
});

test('its centre follows the classical orbit', () => {
  const prop = new Propagator(grid, { ...well, quantum: true });
  const o = observe(grid, run(prop, coherent(), Math.PI / 2 / 400, 400), { T: prop.kin.T, U: well.U });
  close(o.x, 0, 1e-5, 'x at a quarter period'); close(o.p, -2, 1e-5, 'p at a quarter period');
  close(o.sx, Math.SQRT1_2, 1e-5, 'and its width is what it was');
});

test('a step back undoes a step forward', () => {
  const prop = new Propagator(grid, { ...quartic, quantum: true });
  const W0 = inQuartic();
  const there = run(prop, W0, 0.02, 300);
  assert.ok(misfit(there, W0) > 0.5, 'it went somewhere');
  assert.ok(worst(run(prop, there, 0.02, 300, true), W0) < 1e-12, 'and came back');
});

test('steps taken together are the steps taken one by one', () => {
  const prop = new Propagator(grid, { ...quartic, quantum: true }), W0 = inQuartic();
  const one = W0.slice(); prop.setStep(0.01); for (let s = 0; s < 20; s++) prop.step(one);
  assert.ok(worst(one, run(prop, W0, 0.01, 20)) < 1e-13);
});

test('W stays real: two rows transformed as one come apart again exactly', () => {
  // A lattice with an odd pair structure: rows and columns of different lengths.
  const g = new Grid({ x: [-8, 8], p: [-6, 6], nx: 64, np: 32 });
  const prop = new Propagator(g, { ...well, quantum: true });
  const W0 = make(g, { x0: 1, p0: 1, sx: 0.8 });
  // Against a plain rotation of the plane, which is what a harmonic well does.
  const n = 64, W = W0.slice(); prop.setStep(Math.PI / 2 / n); prop.step(W, n);
  const o = observe(g, W, { T: prop.kin.T, U: well.U });
  close(o.x, 1, 1e-3, 'x'); close(o.p, -1, 1e-3, 'p'); close(o.norm, 1, 1e-9, 'the total');
});

test('with the speed of light large, the relativistic motion is the other one', () => {
  const nr = new Propagator(grid, { ...well, quantum: true }), re = new Propagator(grid, { ...well, quantum: true, c: 1e4 });
  const W0 = coherent(), Wn = run(nr, W0, 0.01, 100), Wr = run(re, W0, 0.01, 100);
  assert.ok(worst(Wn, Wr) < 1e-6, `${worst(Wn, Wr)}`);
  // The energy is reckoned without the rest energy: 2.5, not 10⁸ and 2.5.
  close(observe(grid, Wr, { T: re.kin.T, U: well.U }).energy, observe(grid, Wn, { T: nr.kin.T, U: well.U }).energy, 1e-6, 'the energy');
  close(observe(grid, W0, { T: re.kin.T, U: well.U }).energy, 2.5, 1e-6, 'which is ½x₀² + ½ħω');
});

test('as Planck\'s constant shrinks, Moyal\'s equation becomes Liouville\'s', () => {
  // The same first state for all: a mixture, for the smaller constants.
  const W0 = make(grid, { x0: 2, p0: 0, sx: 0.72, sp: 0.72 });
  const classical = run(new Propagator(grid, { ...quartic, quantum: false }), W0, 0.02, 100);
  const off = (hbar) => misfit(run(new Propagator(grid, { ...quartic, quantum: true, hbar }), W0, 0.02, 100), classical);
  const one = off(1), half = off(0.5), quarter = off(0.25);
  assert.ok(one > 0.01, `at ħ = 1 the two are apart: ${one}`);
  // The first correction is of the order of ħ².
  close(one / half, 4, 0.3, 'from 1 to ½'); close(half / quarter, 4, 0.1, 'from ½ to ¼');
});

test('a free packet spreads as √(σ² + (σp·t/m)²), and no faster for being quantum', () => {
  const g = new Grid({ x: [-16, 16], p: [-6, 6], nx: 128 });
  const free = { U: () => 0, dU: () => 0 };
  for (const quantum of [true, false]) {
    const prop = new Propagator(g, { ...free, quantum, m: 2 });
    const o = observe(g, run(prop, make(g, { x0: -4, p0: 1, sx: 0.8 }), 0.1, 40), { T: prop.kin.T, U: free.U });
    const sp = 1 / 1.6, t = 4;
    close(o.x, -4 + (1 * t) / 2, 1e-9, 'where it has got to');
    close(o.sx, Math.hypot(0.8, (sp * t) / 2), 1e-9, 'how wide it is');
    close(o.cov, (sp * sp * t) / 2, 1e-9, 'and how x and p now go together');
    close(o.purity, 1, 1e-9, 'its purity');
  }
});

test('a free relativistic packet: every momentum goes at its own speed, below c', () => {
  const g = new Grid({ x: [-16, 16], p: [-8, 8], nx: 256 }), c = 1.5, free = { U: () => 0, dU: () => 0 };
  const spec = { x0: 0, p0: 1, sx: 0.4 }, W0 = make(g, spec), t = 4, kin = kinetic(1, c);
  // Classically W(x, p, t) = W(x − v(p)t, p, 0): the packet is bent, not sheared.
  const classical = run(new Propagator(g, { ...free, quantum: false, c }), W0, t / 80, 80);
  const sx = spec.sx, sp = 1 / (2 * sx), expected = new Float64Array(g.size);
  for (let j = 0; j < g.np; j++) for (let i = 0; i < g.nx; i++) {
    const p = g.ps[j], x = g.xs[i] - kin.v(p) * t;
    expected[j * g.nx + i] = Math.exp(-(x * x) / (2 * sx * sx) - ((p - 1) ** 2) / (2 * sp * sp)) / (2 * Math.PI * sx * sp);
  }
  assert.ok(misfit(classical, expected) < 1e-9, `the classical packet: ${misfit(classical, expected)}`);
  // The quantum one is not that (the energy is no longer quadratic), but its momenta are
  // untouched and its centre goes at the mean of their speeds.
  const quantum = run(new Propagator(g, { ...free, quantum: true, c }), W0, t / 80, 80);
  assert.ok(misfit(quantum, classical) > 0.1, 'the quantum packet differs');
  const o = observe(g, quantum, { T: kin.T, U: free.U });
  let meanV = 0; const { eta } = marginals(g, W0);
  for (let j = 0; j < g.np; j++) meanV += eta[j] * kin.v(g.ps[j]) * g.dp;
  close(o.x, meanV * t, 1e-6, 'its centre');
  assert.ok(worst(marginals(g, quantum).eta, eta) < 1e-12, 'its momenta');
  assert.ok(o.negative > 0.05, `and it has grown negative parts, with nothing acting on it: ${o.negative}`);
  assert.ok(Math.abs(meanV) < c);
});
