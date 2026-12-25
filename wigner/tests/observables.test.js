// What is read off a Wigner function, against closed forms.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grid } from '../js/physics/grid.js';
import { make, sample } from '../js/physics/states.js';
import { observe, marginals, misfit, fineness, edgeBand, WATCH } from '../js/physics/observables.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = new Grid({ x: [-8, 8], p: [-8, 8], nx: 128 });

test('a coherent state in its well: energy ½ω²x₀² + ½ħω, half of the rest kinetic and half potential', () => {
  const omega = 1.3, sx = Math.sqrt(1 / (2 * omega));
  const o = observe(grid, make(grid, { x0: 2, p0: 0, sx }), { T: (p) => p * p / 2, U: (x) => 0.5 * omega * omega * x * x });
  close(o.kinetic, omega / 4, 1e-10, 'kinetic'); close(o.potential, 0.5 * omega * omega * 4 + omega / 4, 1e-10, 'potential');
  close(o.energy, o.kinetic + o.potential, 1e-14, 'their sum');
});

test('a leaning packet: the covariance', () => {
  // exp of a quadratic form with a cross term: W ∝ exp(−(x² − 2r·x·p + p²)/(2(1 − r²))).
  const r = 0.6, f = (x, p) => Math.exp(-(x * x - 2 * r * x * p + p * p) / (2 * (1 - r * r))) / (2 * Math.PI * Math.sqrt(1 - r * r));
  const o = observe(grid, sample(grid, f), { T: () => 0, U: () => 0 });
  close(o.norm, 1, 1e-10, 'the total'); close(o.cov, r, 1e-9, 'cov'); close(o.sx, 1, 1e-9, 'Δx'); close(o.sp, 1, 1e-9, 'Δp');
  close(o.purity, 0.5 / Math.sqrt(1 - r * r), 1e-9, 'purity ħ/2√(det)');
});

test('the densities of a packet are Gaussians, and total 1', () => {
  const W = make(grid, { x0: 1, p0: -2, sx: 0.6 }), { rho, eta } = marginals(grid, W), sp = 1 / 1.2;
  for (const i of [50, 64, 72, 80]) close(rho[i], Math.exp(-((grid.xs[i] - 1) ** 2) / 0.72) / Math.sqrt(0.72 * Math.PI), 1e-12, 'rho');
  for (const j of [40, 48, 56]) close(eta[j], Math.exp(-((grid.ps[j] + 2) ** 2) / (2 * sp * sp)) / Math.sqrt(2 * Math.PI * sp * sp), 1e-12, 'eta');
  close(rho.reduce((a, b) => a + b) * grid.dx, 1, 1e-12, '∫rho'); close(eta.reduce((a, b) => a + b) * grid.dp, 1, 1e-12, '∫eta');
});

test('the edge: the probability within three hundredths of the box\'s sides', () => {
  assert.equal(edgeBand(256), 8); assert.equal(edgeBand(128), 4); assert.equal(edgeBand(16), 2);
  const energies = { T: () => 0, U: () => 0 };
  const inside = observe(grid, make(grid, { x0: 0, p0: 0, sx: 0.7 }), energies);
  assert.ok(inside.edgeX < 1e-20 && inside.edgeP < 1e-20, 'a packet in the middle is not at the edge');
  // A packet centred on the band's inner side has half of itself in the band (less what
  // is past the box's end, which is on no lattice).
  const at = grid.xs[grid.nx - 4] - grid.dx / 2, o = observe(grid, make(grid, { x0: at, p0: 0, sx: 0.3 }), energies);
  close(o.edgeX, 0.5, 0.05, 'a packet on the band\'s side'); assert.ok(o.edgeP < 1e-5, `and is not at the edge in p: ${o.edgeP}`);
  const up = observe(grid, make(grid, { x0: 0, p0: grid.ps[grid.np - 4] - grid.dp / 2, sx: 1.2 }), energies);
  close(up.edgeP, 0.5, 0.08, 'nor one on the upper band\'s side at the edge in x'); assert.ok(up.edgeX < 1e-5);
});

test('fineness: nothing for a state the lattice resolves, all for a wave it cannot', () => {
  const f = fineness(grid, make(grid, { x0: 1, p0: 1, sx: 0.7 }));
  assert.ok(f.x < 1e-20 && f.p < 1e-20, `a packet: ${f.x}, ${f.p}`);
  // A wave along p of five lattice points to two cycles is in the upper third; one of ten points to a cycle is not.
  const bell = (x, p) => Math.exp(-(x * x + p * p) / 2);
  const wave = (points) => fineness(grid, sample(grid, (x, p) => bell(x, p) * (1 + Math.cos((2 * Math.PI * p) / (points * grid.dp)))));
  close(wave(2.5).p, 0.5, 0.2, 'a fine wave, with the bell under it'); assert.ok(wave(2.5).x < 1e-12, 'but not along x');
  assert.ok(wave(10).p < 1e-12, 'a wave of ten points');
  // A cat's fringes are 2πħ/Δx apart: with Δx = 12, four of this lattice's momenta, which it carries.
  const cat = fineness(grid, make(grid, { kind: 'cat', x0: 6, p0: 0, sx: 0.5 }));
  assert.ok(cat.p < 1e-9, `fringes of 4 points: ${cat.p}`);
});

test('what the smallest Planck\'s constant of a lattice means', () => {
  // A cat half as wide as the box, at half the least ħ the lattice says it serves, has fringes of four points
  // and passes the watch; at a third of that it does not.
  const g = new Grid({ x: [-8, 8], p: [-8, 8], nx: 64 });
  close(g.hbarMin, (2 * 16 * 0.25) / Math.PI, 1e-12, '2·Lx·dp/π');
  const cat = (hbar) => fineness(g, make(g, { kind: 'cat', x0: 4, p0: 0, sx: 0.5 }, { hbar })).p;
  assert.ok(cat(g.hbarMin / 2) < WATCH.fine, `at the least ħ: ${cat(g.hbarMin / 2)}`);
  assert.ok(cat(g.hbarMin / 6) > 100 * WATCH.fine, `at a third of it: ${cat(g.hbarMin / 6)}`);
});

test('how far apart two functions are', () => {
  const a = make(grid, { x0: 0, p0: 0, sx: 0.7 });
  assert.equal(misfit(a, a), 0);
  close(misfit(make(grid, { x0: 4, p0: 0, sx: 0.5 }), make(grid, { x0: -4, p0: 0, sx: 0.5 })), 2, 1e-9, 'two that do not touch');
});
