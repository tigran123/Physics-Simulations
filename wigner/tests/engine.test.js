// The engine: a scene, a state and what carries it, as the page's workers will run it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine, create, TOLERANCE, MOST_STEPS } from '../js/physics/engine.js';
import { misfit, marginals } from '../js/physics/observables.js';
import { kinetic, Propagator } from '../js/physics/propagator.js';
import { Grid } from '../js/physics/grid.js';
import { make } from '../js/physics/states.js';
import { physical } from '../js/physics/scenes.js';
import { packetPsi, lineFor, evolve, wignerOf } from './schrodinger.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('a description is plain data, and the same description is the same engine', () => {
  const config = { scene: 'quartic', params: { k: 0.8, beta: 0.2 }, mass: 1, hbar: 0.8, c: null, quantum: true, n: 64, state: { kind: 'cat', x0: 2, p0: 0.5, sx: 0.6, phase: 1 } };
  const a = create(config), b = create(JSON.parse(JSON.stringify(a.config)));
  a.advance(20); b.advance(20);
  assert.equal(misfit(a.W, b.W), 0);
  assert.deepEqual(a.config, config);
  // Left to itself, a scene begins from its own packet at its own settings.
  const plain = create({ scene: 'harmonic' });
  assert.equal(plain.grid.nx, 256); assert.deepEqual(plain.state, { kind: 'packet', x0: 3, p0: 0, sx: Math.SQRT1_2 });
  close(plain.observe().energy, 5, 1e-6, 'its energy, ½·3² + ½');
});

test('time goes in pictures, forward and back', () => {
  const e = create({ scene: 'harmonic', n: 64 }), first = e.W.slice();
  assert.equal(e.t, 0); e.advance(3); close(e.t, 3 * e.dt, 1e-15, 't'); assert.equal(e.k, 3);
  e.advance(-5); assert.equal(e.k, -2); close(e.t, -2 * e.dt, 1e-15, 'before the beginning');
  e.advance(2);
  assert.ok(misfit(e.W, first) < 1e-13, 'and back at it');
  // A period is 128 pictures.
  e.advance(128); assert.ok(misfit(e.W, first) < 3e-3, `a period on: ${misfit(e.W, first)}`);
});

test('the steps to a picture are settled by halving, and the error shown is the error', () => {
  const e = create({ scene: 'quartic', params: { k: 1, beta: 0.5 }, n: 128 });
  const n = e.calibrate();
  assert.ok(n >= 2 && n <= MOST_STEPS, `${n} steps`); assert.ok(e.error < (4 / 3) * TOLERANCE, `error ${e.error}`);
  // Against a picture taken in very many steps.
  const truth = create(e.config); truth.steps = 32 * n; truth.advance(1);
  const mine = create(e.config); mine.steps = n; mine.advance(1);
  close(misfit(mine.W, truth.W) / e.error, 1, 0.1, 'the error as reckoned, against the error');
  // Asked again further on it does not go down, only up.
  e.advance(100); const before = e.steps;
  assert.ok(e.calibrate({ raise: true }) >= before);
  // The gentlest scenes take one step to a picture.
  for (const scene of ['free', 'harmonic', 'double', 'morse']) { const g = create({ scene, n: 64 }); assert.equal(g.calibrate(), 1, scene); }
});

test('Moyal\'s equation on the lattice is Schrödinger\'s equation, step for step', () => {
  // (The Morse well is the least true: a millionth of its packet gets free, and comes back round the box's edge.)
  for (const [scene, pictures, tol, extra] of [['harmonic', 256, 2e-6, {}], ['quartic', 512, 2e-6, {}], ['double', 1024, 5e-6, {}], ['morse', 512, 5e-3, {}], ['quartic', 200, 2e-6, { hbar: 0.7 }], ['relativistic', 100, 1e-11, { c: 1.5, n: 256 }]]) {
    const e = create({ scene, n: 128, ...extra }), hbar = extra.hbar ?? 1, kin = kinetic(1, extra.c ?? Infinity);
    const line = lineFor(e.grid, 4), psi = packetPsi(line.xs, e.state, hbar);
    e.advance(pictures);
    evolve(psi, line, { T: kin.T, U: e.scene.U, hbar }, e.dt, pictures);
    const d = misfit(e.W, wignerOf(psi, line, e.grid, hbar));
    assert.ok(d < tol, `${scene} ${JSON.stringify(extra)}, ${pictures} pictures: ${d}`);
    if (scene !== 'harmonic') assert.ok(e.observe().negative > 0.05, `${scene}: and by then it is far from classical`);
  }
});

test('through a hill: the part that passes is the packet\'s momenta weighed by the hill\'s transparency', () => {
  // For h/cosh²(x/w) the transparency is known: T(k) = sinh²(πkw) / (sinh²(πkw) + cosh²(½π√(8hw² − 1))),
  // in units where ħ = m = 1.  A lattice longer than the scene's, so that both parts get clear of the hill.
  const h = 2.5, w = 0.7, p0 = 2.2, sx = 1.6, sp = 1 / (2 * sx), scene = physical('barrier', { h, w });
  const grid = new Grid({ x: [-32, 32], p: [-4.5, 4.5], nx: 512, np: 128 });
  const prop = new Propagator(grid, { U: scene.U, dU: scene.dU }), W = make(grid, scene.packet);
  prop.setStep(0.02); prop.step(W, 450);                       // t = 9: the packet's middle would be at 12, well short of the end
  const { rho } = marginals(grid, W); let passed = 0;
  for (let i = 0; i < grid.nx; i++) if (grid.xs[i] > 0) passed += rho[i] * grid.dx;
  let expected = 0; const dk = 0.001, B = Math.cosh(0.5 * Math.PI * Math.sqrt(8 * h * w * w - 1)) ** 2;
  for (let k = dk / 2; k < 6; k += dk) {
    const A = Math.sinh(Math.PI * k * w) ** 2, weight = Math.exp(-((k - p0) ** 2) / (2 * sp * sp)) / Math.sqrt(2 * Math.PI * sp * sp);
    expected += weight * (A / (A + B)) * dk;
  }
  close(passed, expected, 2e-4, 'the part that passed');
  // Classically it is the part with p²/2 above h, and that is not the same.
  const c = create({ scene: 'barrier', params: { h, w }, n: 256, quantum: false }); c.advance(180);
  let over = 0; for (let i = 0; i < c.fw.length; i++) if (c.fx[i] > 0) over += c.fw[i];
  const erfc = (z) => { const t = 1 / (1 + 0.3275911 * z), y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))); return y * Math.exp(-z * z); };
  // (A sharp line through an ensemble laid out on a lattice is drawn no finer than the lattice's rows,
  // which here are a fourteenth of the packet's width apart: a part in a hundred.)
  close(over, 0.5 * erfc((Math.sqrt(2 * h) - p0) / (sp * Math.SQRT2)), 0.015, 'the classical part');
  assert.ok(Math.abs(passed - over) > 0.02, `quantum ${passed}, classical ${over}`);
});

test('in a Morse well a packet comes back to itself after 4πD/ω₀², exactly', () => {
  // Its levels are (n + ½)ω₀ − (n + ½)²ω₀²/4D: quadratic in n, so all the phases come round together.
  const e = create({ scene: 'morse', n: 128 }), first = e.W.slice();
  const D = 8, omega = 0.25 * Math.sqrt(2 * D), revival = (4 * Math.PI * D) / (omega * omega);
  close(revival / e.dt, 2048, 1e-9, 'which is 2048 pictures');
  e.advance(1024);
  assert.ok(misfit(e.W, first) > 0.5 && e.observe().negative > 0.1, 'half way there it is nothing like itself');
  e.advance(1024);
  assert.ok(misfit(e.W, first) < 0.02, `and then it is: ${misfit(e.W, first)}`);
  close(e.observe().negative, 0, 5e-3, 'with nothing negative left');
  // The classical packet does no such thing.
  const c = create({ scene: 'morse', n: 128, quantum: false }), was = c.W.slice(); c.advance(2048);
  assert.ok(misfit(c.W, was) > 0.5);
});

test('through the wall of a double well, where no classical particle goes', () => {
  const q = create({ scene: 'double', n: 128 }), c = create({ scene: 'double', n: 64, quantum: false });
  let most = 0;
  for (let k = 0; k < 40; k++) {
    q.advance(64);
    const { rho } = q.marginals(); let right = 0;
    for (let i = 0; i < q.grid.nx; i++) if (q.grid.xs[i] > 0) right += rho[i] * q.grid.dx;
    most = Math.max(most, right);
  }
  assert.ok(most > 0.5, `as much as ${most} of it gets to the other well`);
  // Classically only those go that have the energy to go over it, and they are to and fro,
  // so that about half of them are across at any moment.
  // (The lowest state of a well of frequency ω has energies spread as exp(−2E/ħω); here the wall is at ħω.)
  let over = 0; for (let i = 0; i < c.fw.length; i++) if (c.fp[i] ** 2 / 2 + c.scene.U(c.fx[i]) > 2) over += c.fw[i];
  close(over, Math.exp(-2), 0.01, 'the part with the energy to go over');
  let worst = 0;
  for (let k = 0; k < 40; k++) {
    c.advance(64);
    let right = 0; for (let i = 0; i < c.fw.length; i++) if (c.fx[i] > 0) right += c.fw[i];
    worst = Math.max(worst, right);
  }
  assert.ok(worst < over, `classically never more than ${worst} across`);
});

test('more steps are taken only while they help', () => {
  // In the Morse well a little of the packet gets away and comes round the box's edge: an error no step mends.
  // The steps to a picture stay as they were for two thousand pictures, and the revival is still exact.
  const e = create({ scene: 'morse', n: 128 });
  e.calibrate();
  for (let k = 0; k < 16; k++) { e.advance(128); assert.ok(e.calibrate({ raise: true }) <= 2, `at picture ${e.k}: ${e.steps} steps`); }
  assert.ok(Math.max(e.fineness().x, e.fineness().p) < 1e-5, 'nor has anything too fine for the lattice grown');
  // And all of it runs backward to where it began, to rounding: no step has thrown anything away.
  const first = create({ scene: 'morse', n: 128 }).W, steps = e.steps;
  e.steps = 1; e.advance(-2048); e.steps = steps;
  if (steps === 1) assert.ok(misfit(e.W, first) < 1e-10, `back at the beginning within ${misfit(e.W, first)}`);
  // Every scene's own state, at its ends of its sliders too, is settled in a few steps.
  for (const [scene, params] of [['quartic', { k: 1, beta: 0.5 }], ['double', { a: 1.5, h: 6 }], ['pendulum', { V: 40 }], ['morse', { D: 12, a: 0.4 }], ['barrier', { h: 6, w: 0.3 }]]) {
    for (const quantum of [true, false]) assert.ok(create({ scene, params, n: 64, quantum }).calibrate() <= 8, `${scene}, ${quantum ? 'quantum' : 'classical'}`);
  }
});
