// The current of W, against the equation it is the current of.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grid } from '../js/physics/grid.js';
import { Propagator } from '../js/physics/propagator.js';
import { Current, STEEP, divergence, stagnation } from '../js/physics/current.js';
import { make, sample } from '../js/physics/states.js';
import { misfit } from '../js/physics/observables.js';
import { create } from '../js/physics/engine.js';

const grid = new Grid({ x: [-8, 8], p: [-8, 8], nx: 128 });
const well = { U: (x) => 0.5 * x * x, dU: (x) => x };
const quartic = { U: (x) => 0.5 * x * x + 0.025 * x ** 4, dU: (x) => x + 0.1 * x ** 3 };
const size = (a) => { let s = 0; for (const v of a) s += Math.abs(v); return s; };

/** ∂W/∂t at the state W, by a step forward and a step back, against −div J there. */
function continuity(setup, W, dt = 1e-4) {
  const prop = new Propagator(grid, setup), J = new Current(grid, setup).compute(W);
  const on = W.slice(), back = W.slice();
  prop.setStep(dt); prop.step(on); prop.step(back, 1, true);
  const rate = on.map((v, g) => (v - back[g]) / (2 * dt)), div = divergence(grid, J.Jx, J.Jp);
  let off = 0; for (let g = 0; g < rate.length; g++) off += Math.abs(rate[g] + div[g]);
  return off / size(rate);
}

test('W is neither made nor lost: ∂W/∂t = −div J, for both mechanics', () => {
  // A cat and a moving packet in the anharmonic well.  (States written down, not states that have been run:
  // a run leaves in the lattice's finest waves a trace too small to see, which the potential turns too fast
  // for a difference of two steps to be a derivative.)
  for (const spec of [{ kind: 'cat', x0: 2, p0: 1, sx: 0.8 }, { x0: -1.5, p0: 2, sx: 0.6 }]) for (const quantum of [true, false]) {
    const off = continuity({ ...quartic, quantum }, make(grid, spec));
    assert.ok(off < 1e-5, `${spec.kind || 'packet'}, ${quantum ? 'quantum' : 'classical'}: ∂W/∂t + div J is ${off} of ∂W/∂t`);
  }
  // And with the relativistic energy, where the current along x is no longer W·p/m.
  for (const quantum of [true, false]) {
    const off = continuity({ ...well, quantum, c: 2 }, make(grid, { kind: 'cat', x0: 2, p0: 1, sx: 0.8 }));
    assert.ok(off < 1e-5, `relativistic, ${quantum ? 'quantum' : 'classical'}: ${off}`);
  }
});

test('classically the current is W times the velocity', () => {
  const W = make(grid, { kind: 'cat', x0: 2, p0: 1, sx: 0.8 }), { Jx, Jp } = new Current(grid, { ...quartic, quantum: false }).compute(W);
  for (const [i, j] of [[40, 50], [64, 64], [80, 30], [70, 90]]) {
    const g = j * grid.nx + i;
    assert.equal(Jx[g], grid.ps[j] * W[g]); assert.equal(Jp[g], -quartic.dU(grid.xs[i]) * W[g]);
  }
});

test('in a harmonic well, and for a free particle, the quantum current is the classical one', () => {
  const W = make(grid, { kind: 'cat', x0: 2, p0: 1, sx: 0.8 });
  for (const setup of [well, { U: () => 0, dU: () => 0 }]) {
    const q = new Current(grid, { ...setup, quantum: true }).compute(W), c = new Current(grid, { ...setup, quantum: false }).compute(W);
    assert.ok(misfit(q.Jp, c.Jp) < 1e-12 || size(c.Jp) === 0 && size(q.Jp) < 1e-12, `Jp: ${misfit(q.Jp, c.Jp)}`);
    assert.equal(misfit(q.Jx, c.Jx), 0);
  }
});

test('in a well that is not harmonic it is not, and the difference goes as ħ²', () => {
  const W = make(grid, { x0: 2, p0: 0, sx: 0.72, sp: 0.72 });
  const classical = new Current(grid, { ...quartic, quantum: false }).compute(W).Jp;
  const off = (hbar) => misfit(new Current(grid, { ...quartic, quantum: true, hbar }).compute(W).Jp, classical);
  const one = off(1), half = off(0.5);
  assert.ok(one > 1e-3, `at ħ = 1: ${one}`);
  assert.ok(Math.abs(one / half - 4) < 0.05, `halving ħ quarters it: ${one / half}`);
  // The first term of the difference is +(ħ²/24)·U‴·∂²W/∂p² (its slope in p, with the sign changed, is the
  // term −(ħ²/24)·U‴·∂³W/∂p³ of the equation of motion), and here U‴ = 0.6x; for a Gaussian in p of width
  // σp, ∂²W/∂p² = W·((p − p0)² − σp²)/σp⁴.  This well has no derivative beyond the fourth, so it is all of it.
  const J = new Current(grid, { ...quartic, quantum: true, hbar: 0.25 }).compute(W).Jp;
  for (const [i, j] of [[80, 64], [84, 70], [76, 58]]) {
    const g = j * grid.nx + i, x = grid.xs[i], p = grid.ps[j];
    const first = ((0.25 ** 2) / 24) * 0.6 * x * W[g] * ((p * p - 0.72 ** 2) / 0.72 ** 4);
    assert.ok(Math.abs((J[g] - classical[g]) / first - 1) < 1e-6, `at (${x}, ${p}): ${(J[g] - classical[g]) / first}`);
  }
});

test('where a current stands still, and how it turns about the place', () => {
  // Three made-up currents with one standing place each, off the lattice's points.
  // (Each under a bell, so that it is greatest near its standing place, as a state's current is.)
  const bell = (x, p) => Math.exp(-(x * x + p * p) / 8);
  const at = (f) => { const Jx = sample(grid, (x, p) => bell(x - 1.03, p + 2.02) * f(x - 1.03, p + 2.02)[0]), Jp = sample(grid, (x, p) => bell(x - 1.03, p + 2.02) * f(x - 1.03, p + 2.02)[1]); return stagnation(grid, Jx, Jp); };
  for (const [name, f, turns] of [['a centre', (x, p) => [p, -x], 1], ['a source', (x, p) => [x, p], 1], ['a saddle', (x, p) => [x, -p], -1]]) {
    const found = at(f);
    assert.equal(found.length, 1, `${name}: ${found.length} found`);
    assert.equal(found[0].turns, turns, name);
    assert.ok(Math.abs(found[0].x - 1.03) < grid.dx && Math.abs(found[0].p + 2.02) < grid.dp, `${name}: at (${found[0].x}, ${found[0].p})`);
  }
  // A packet in a harmonic well: the current goes round the well's bottom, where the packet is not. Nothing found.
  const W = make(grid, { x0: 5, p0: 0, sx: Math.SQRT1_2 }), J = new Current(grid, { ...well }).compute(W);
  assert.equal(stagnation(grid, J.Jx, J.Jp).length, 0);
  // A packet resting a little off the bottom: one centre, at the bottom.
  const rest = new Current(grid, { ...well }).compute(make(grid, { x0: 0.3, p0: 0.2, sx: Math.SQRT1_2 }));
  const still = stagnation(grid, rest.Jx, rest.Jp);
  assert.ok(still.length === 1 && still[0].turns === 1 && Math.hypot(still[0].x, still[0].p) < 0.2, JSON.stringify(still));
  // And one resting exactly on it, where the lattice has a point: still one, though the place is on a corner.
  const exact = new Current(grid, { ...well }).compute(make(grid, { x0: 0, p0: 0, sx: Math.SQRT1_2 }));
  const on = stagnation(grid, exact.Jx, exact.Jp);
  assert.ok(on.reduce((n, s) => n + s.turns, 0) === 1 && on.every((s) => Math.hypot(s.x, s.p) < 0.2), JSON.stringify(on));
});

test('a quantum state has standing places of its own, of both turns', () => {
  // The packet a swing on in the anharmonic well: striped, and its current with it.
  const W = make(grid, { x0: 2, p0: 0, sx: Math.SQRT1_2 });
  const prop = new Propagator(grid, { ...quartic }); prop.setStep(0.02); prop.step(W, 400);
  const q = new Current(grid, { ...quartic, quantum: true }).compute(W), found = stagnation(grid, q.Jx, q.Jp, 0.05);
  const plus = found.filter((s) => s.turns > 0).length, minus = found.filter((s) => s.turns < 0).length;
  assert.ok(found.length >= 4, `${found.length} standing places`);
  assert.ok(plus > 0 && minus > 0, `${plus} of one turn and ${minus} of the other`);
  // The same packet carried classically for as long has at most one: the well's bottom, if any of it is there.
  // (A classical current is W times the velocity: it stands still where a particle would, and nowhere else
  // that W is not nothing.)
  const e = create({ scene: 'quartic', n: 128, quantum: false });      // the same well, by characteristics: W nowhere below nothing
  e.advance(180);
  const c = e.current(), classical = stagnation(e.grid, c.Jx, c.Jp, 0.05);
  assert.ok(classical.length <= 1, `classically ${classical.length}`);
  // And the quantum engine's own current is this module's.
  const eq = create({ scene: 'quartic', n: 128 }); eq.advance(180);
  const mine = eq.current(), direct = new Current(eq.grid, { U: eq.scene.U, dU: eq.scene.dU, diff: eq.scene.diff }).compute(eq.W);
  assert.equal(misfit(mine.Jp, direct.Jp), 0);
  assert.ok(stagnation(eq.grid, mine.Jx, mine.Jp, 0.05).length > classical.length);
  // Against the velocity where W is below nothing: Jx = W·p/m there too.
  let against = 0; for (let g = 0; g < W.length; g++) if (W[g] < -1e-3 && q.Jx[g] * grid.ps[Math.floor(g / grid.nx)] < 0) against++;
  assert.ok(against > 100, `${against} lattice places where the current runs against the velocity`);
});

test('a chord that runs up a wall is not taken, and a fine lattice has the current a coarse one has', () => {
  // The Morse well's wall is steep beyond all sense a little way outside the box, and a fine lattice has waves
  // whose chords reach there.  Taken, they made of the rounding in W a current of 10¹² on a lattice of 512.
  const fine = create({ scene: 'morse', n: 512 }), coarse = create({ scene: 'morse', n: 128 });
  let steepest = 0, top = 0;
  for (const x of fine.grid.xs) steepest = Math.max(steepest, Math.abs(fine.scene.dU(x)));
  for (const q of fine.flowing().chordU) top = Math.max(top, Math.abs(q));
  assert.ok(top <= STEEP * steepest && top > steepest, `the steepest chord kept is ${top}, the potential's steepest in the box ${steepest}`);
  fine.advance(12); coarse.advance(12);
  const f = fine.current(), c = coarse.current();
  const greatest = (a) => { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; };
  assert.ok(Math.abs(greatest(f.Jp) / greatest(c.Jp) - 1) < 0.02, `the greatest current along p is ${greatest(f.Jp)} on the fine lattice and ${greatest(c.Jp)} on the coarse`);
  // And the same place on both lattices has the same current.
  for (const [i, j] of [[40, 64], [50, 70], [64, 60], [70, 50]]) {
    const a = c.Jp[j * 128 + i], b = f.Jp[4 * j * 512 + 4 * i];
    assert.ok(Math.abs(a - b) < 2e-3 * greatest(c.Jp), `at place ${i}, momentum ${j}: ${a} and ${b}`);
  }
  // In a harmonic well every chord's slope is the potential's own, and none is touched.
  const well = new Current(grid, { U: (x) => 0.5 * x * x, dU: (x) => x });
  for (let i = 0; i < grid.nx; i += 7) for (let l = 0; l < grid.np; l += 5) assert.ok(Math.abs(well.chordU[i * grid.np + l] - grid.xs[i]) < 1e-9);
});
