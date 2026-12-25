// The classical evolution, point by point: Liouville's theorem as a program.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Characteristics, leap } from '../js/physics/characteristics.js';
import { Engine, create } from '../js/physics/engine.js';
import { kinetic } from '../js/physics/propagator.js';
import { wigner } from '../js/physics/states.js';
import { observe, marginals, misfit } from '../js/physics/observables.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('the step keeps areas exactly, at any size of step', () => {
  // Three points close together make a little parallelogram; its area after the step
  // over its area before is the determinant of the map there.
  const v = (p) => p, dU = (x) => x + 0.3 * x ** 3;
  // (One step: over several large ones the parallelogram is bent out of shape, though its area is not changed.)
  for (const dt of [0.01, 0.1, 0.5]) for (const [x, p] of [[0.5, 0.2], [-2, 1.5], [3, -4]]) {
    const h = 1e-6, xs = Float64Array.of(x, x + h, x), ps = Float64Array.of(p, p, p + h);
    leap(xs, ps, v, dU, dt, 1);
    const area = (xs[1] - xs[0]) * (ps[2] - ps[0]) - (xs[2] - xs[0]) * (ps[1] - ps[0]);
    close(area / (h * h), 1, 1e-4, `dt ${dt} at (${x}, ${p})`);
  }
});

test('and is undone exactly by the same with the time reversed', () => {
  const xs = Float64Array.of(0.5, -2, 3), ps = Float64Array.of(0.2, 1.5, -4), v = (p) => p, dU = (x) => Math.sin(x) + x ** 3;
  leap(xs, ps, v, dU, 0.05, 40); leap(xs, ps, v, dU, -0.05, 40);
  close(xs[0], 0.5, 1e-12, 'x'); close(ps[2], -4, 1e-9, 'p');
});

test('in a harmonic well it is the lattice\'s evolution, quantum or classical, to rounding', () => {
  const config = { scene: 'harmonic', n: 64 };
  const points = new Characteristics(config), quantum = new Engine({ ...config, quantum: true }), lattice = new Engine({ ...config, quantum: false });
  for (const e of [points, quantum, lattice]) e.advance(100);
  assert.ok(misfit(points.W, quantum.W) < 1e-6, `against Moyal's equation: ${misfit(points.W, quantum.W)}`);
  assert.ok(misfit(points.W, lattice.W) < 1e-6, `against Liouville's on the lattice: ${misfit(points.W, lattice.W)}`);
  assert.ok(create({ ...config, quantum: false }) instanceof Characteristics && create({ ...config, quantum: false, lattice: true }) instanceof Engine && create(config) instanceof Engine);
});

test('in a well where the two mechanics part, it agrees with the lattice\'s Liouville for as long as the lattice can follow', () => {
  const config = { scene: 'quartic', n: 128, quantum: false };
  const points = create(config), lattice = create({ ...config, lattice: true }), quantum = create({ ...config, quantum: true });
  for (const e of [points, lattice, quantum]) e.advance(64);
  assert.ok(misfit(points.W, lattice.W) < 1e-5, `half a swing: ${misfit(points.W, lattice.W)}`);
  assert.ok(misfit(points.W, quantum.W) > 0.05, 'while the quantum state has gone its own way');
  // Twenty swings on, the lattice has lost the whorl and gone negative; the points have not.
  for (const e of [points, lattice]) e.advance(2500);
  const o = lattice.observe();
  assert.ok(o.negative > 0.1, `the lattice's classical state is ${o.negative} below nothing`);
  let least = Infinity, most = -Infinity; for (const w of points.W) { least = Math.min(least, w); most = Math.max(most, w); }
  assert.ok(least >= 0, 'the points\' never'); assert.ok(most <= 1 / Math.PI + 1e-12, 'nor above where it began');
});

test('the numbers: total and energy kept, purity and the negative part what they were', () => {
  const e = create({ scene: 'quartic', n: 64, quantum: false }), before = e.observe();
  close(before.norm, 1, 1e-8, 'the total'); close(before.purity, 1, 1e-8, 'purity'); close(before.negative, 0, 1e-12, 'nothing negative');
  close(before.x, 2.5, 1e-8, 'x'); close(before.sx, Math.SQRT1_2, 1e-7, 'Δx');
  e.calibrate(); e.advance(1000);
  const after = e.observe();
  close(after.norm, before.norm, 1e-13, 'the total, later'); close(after.energy, before.energy, 2e-3, 'the energy, later');
  assert.equal(after.purity, before.purity);
  assert.ok(after.sx > 1.2, 'though the state is now a whorl');
  // A cat carried classically keeps its fringes and its negative part: Liouville's theorem keeps every value W has.
  const cat = create({ scene: 'quartic', n: 64, quantum: false, state: { kind: 'cat', x0: 2, p0: 0, sx: 0.7 } });
  assert.ok(cat.observe().negative > 0.2);
});

test('back to the beginning', () => {
  const e = create({ scene: 'quartic', n: 64, quantum: false }), first = e.W.slice();
  e.advance(300); assert.ok(misfit(e.W, first) > 0.5);
  e.advance(-300);
  assert.ok(misfit(e.W, first) < 1e-9, `${misfit(e.W, first)}`); assert.equal(e.k, 0);
});

test('a free relativistic packet is W(x − v(p)t, p)', () => {
  const e = create({ scene: 'relativistic', c: 1.5, n: 64, quantum: false }), kin = kinetic(1, 1.5), f = wigner(e.state);
  e.advance(80);
  const { nx, np, xs, ps } = e.grid, W = e.W;
  let worst = 0;
  for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) worst = Math.max(worst, Math.abs(W[j * nx + i] - f(xs[i] - kin.v(ps[j]) * e.t, ps[j])));
  assert.ok(worst < 1e-12, `${worst}`);
});

test('the densities, from the particles: the packet\'s own at the start, and 1 in total', () => {
  for (const scene of ['harmonic', 'quartic', 'pendulum']) {
    const e = create({ scene, n: 128, quantum: false }), { rho, eta } = e.marginals();
    const exact = marginals(e.grid, e.W);
    let worst = 0, top = 0; for (let i = 0; i < rho.length; i++) { worst = Math.max(worst, Math.abs(rho[i] - exact.rho[i])); top = Math.max(top, exact.rho[i]); }
    assert.ok(worst / top < 0.02, `${scene}: the density in x is within ${worst / top} of the picture's`);
    close(rho.reduce((a, b) => a + b) * e.grid.dx, 1, 1e-6, `${scene}: ∫rho`); close(eta.reduce((a, b) => a + b) * e.grid.dp, 1, 1e-6, `${scene}: ∫eta`);
    // No ripple from the particles' rows standing in line with the bins: a quarter turn on they stand in line again.
    e.advance(32);
    const later = e.marginals().rho; let rough = 0, sum = 0;
    for (let i = 1; i < later.length - 1; i++) { rough += Math.abs(later[i - 1] - 2 * later[i] + later[i + 1]); sum += later[i]; }
    assert.ok(rough / sum < 0.05, `${scene}: smooth a quarter period on (${rough / sum})`);
  }
});

test('on a ring, what goes over the top comes round', () => {
  // A packet put on top of the pendulum's hill falls both ways; the picture is of one turn.
  const e = create({ scene: 'pendulum', n: 64, quantum: false, state: { kind: 'packet', x0: 3, p0: 2, sx: 0.3 } });
  e.advance(200);
  const o = e.observe(), pic = observe(e.grid, e.W, { T: e.kin.T, U: e.scene.U });
  assert.ok(Math.abs(o.x) > 2 * Math.PI, `the particles are ${o.x} away along the line, more than a turn`);
  close(pic.norm, 1, 0.05, 'and all in the picture');
  close(e.marginals().rho.reduce((a, b) => a + b) * e.grid.dx, 1, 1e-6, 'and in the density');
});

test('the steps to a picture: enough for the tolerance, and the error falls fourfold with the step', () => {
  const e = create({ scene: 'quartic', params: { k: 1, beta: 0.5 }, n: 64, quantum: false });
  const n = e.calibrate(), error = e.error;
  assert.ok(n >= 1 && error < 1.4e-4, `${n} steps, error ${error}`);
  e.calibrate({ tolerance: 1e-4 / 16 });
  assert.equal(e.steps, 4 * n, 'sixteen times the precision is four times the steps');
  close(e.error / error, 1 / 16, 0.01, 'and the error is a sixteenth');
});
