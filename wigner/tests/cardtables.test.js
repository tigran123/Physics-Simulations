// What the graphics card is handed (physics/cardtables.js) against what JavaScript itself
// turns and sums by: the card's arithmetic is checked in a browser (tools/check-wigner.mjs),
// and what it is given, here.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../js/physics/engine.js';
import { sums, observe } from '../js/physics/observables.js';
import { paired, unpaired, table, first, cardSums, shears, turnOf, roots, chords } from '../js/physics/cardtables.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const engine = () => new Engine({ scene: 'quartic', n: 32, state: { kind: 'cat', x0: 1.5, p0: 0.5, sx: 0.6 } });

test('a state goes to the card as pairs of rows, and comes back as it went', () => {
  const e = engine(), { nx, np } = e.grid, pairs = paired(e.W, nx, np);
  assert.equal(pairs.length, nx * np);
  for (const [i, j] of [[0, 0], [5, 0], [5, 1], [31, 30], [17, 31]]) {
    assert.equal(pairs[2 * ((j >> 1) * nx + i) + (j & 1)], Math.fround(e.W[j * nx + i]), `the value at place ${i}, momentum ${j}`);
  }
  assert.deepEqual(unpaired(pairs, nx, np), new Float32Array(e.W));
  // The card gives back four numbers to a texel, of which the first two are the pair.
  const four = new Float32Array(2 * nx * np);
  for (let m = 0; m < nx * np / 2; m++) { four[4 * m] = pairs[2 * m]; four[4 * m + 1] = pairs[2 * m + 1]; }
  assert.deepEqual(unpaired(four, nx, np, 4), new Float32Array(e.W));
});

test('a turn handed to the card is that turn, and is undone exactly by its shears backwards', () => {
  const out = new Float32Array(2);
  // Three shears with the two numbers as they are in single precision, and half a turn where they say so.
  const rot = ([u, v], [t, s], way) => {
    const half = t * s > 0;
    t *= way; s *= way * (half ? -1 : 1);
    u += t * v; v += s * u; u += t * v;
    return half ? [-u, -v] : [u, v];
  };
  for (const theta of [0, 1e-9, 0.3, -0.3, 1.5, Math.PI / 2, -Math.PI / 2, 1.6, -1.6, 3, -3, Math.PI, -Math.PI, 7, -40, 1234.5]) {
    shears(theta, out, 0);
    const [t, s] = out, [c, sn] = turnOf(t, s);
    close(c, Math.cos(theta), 2e-7, `the cosine of a turn by ${theta}`);
    close(sn, Math.sin(theta), 2e-7, `the sine of a turn by ${theta}`);
    assert.ok(Math.abs(t) <= 1 && Math.abs(s) <= 1, `a turn by ${theta} is handed over as ${t}, ${s}`);
    const z = [0.37, -1.21], there = rot(z, [t, s], 1), back = rot(there, [t, s], -1);
    close(there[0], z[0] * Math.cos(theta) - z[1] * Math.sin(theta), 5e-7, `a point turned by ${theta}`);
    close(there[1], z[0] * Math.sin(theta) + z[1] * Math.cos(theta), 5e-7, `a point turned by ${theta}`);
    // Undone to the rounding of double, though the two numbers are good to seven figures only.
    close(back[0], z[0], 1e-15, `turned by ${theta} and back`);
    close(back[1], z[1], 1e-15, `turned by ${theta} and back`);
  }
  const r = roots(16);
  assert.equal(r.length, 16);
  for (let j = 0; j < 8; j++) {
    const [c, sn] = turnOf(r[2 * j], r[2 * j + 1]);
    close(c, Math.cos((2 * Math.PI * j) / 16), 2e-7, `the transform's root ${j}`);
    close(sn, Math.sin((2 * Math.PI * j) / 16), 2e-7, `the transform's root ${j}`);
  }
});

test("the card's tables are the propagator's own turns, entry for entry", () => {
  const e = engine(), { nx, np } = e.grid, dt = 0.013;
  e.prop.setStep(dt);
  const { whole, half, pot } = e.prop.tables, wx = nx / 2 + 1, wp = np / 2 + 1;
  for (const [made, mine] of [[table(e.prop, 'T', dt), whole], [table(e.prop, 'T', dt / 2), half]]) {
    assert.deepEqual([made.width, made.height, made.data.length], [wx, np / 2, 4 * wx * (np / 2)]);
    for (let j = 0; j < np; j++) for (let k = 0; k < wx; k++) {
      const o = 4 * ((j >> 1) * wx + k) + 2 * (j & 1), [c, sn] = turnOf(made.data[o], made.data[o + 1]);
      close(c, mine.cos[j * wx + k], 2e-7, `the cosine for wave ${k} of row ${j}`);
      close(sn, mine.sin[j * wx + k], 2e-7, `the sine for wave ${k} of row ${j}`);
    }
  }
  const made = table(e.prop, 'U', dt);
  assert.deepEqual([made.width, made.height, made.data.length], [nx / 2, wp, 4 * (nx / 2) * wp]);
  for (let i = 0; i < nx; i++) for (let l = 0; l < wp; l++) {
    const o = 4 * (l * (nx / 2) + (i >> 1)) + 2 * (i & 1), [c, sn] = turnOf(made.data[o], made.data[o + 1]);
    close(c, pot.cos[i * wp + l], 2e-7, `the cosine for wave ${l} of column ${i}`);
    close(sn, pot.sin[i * wp + l], 2e-7, `the sine for wave ${l} of column ${i}`);
  }
  // A wave that is not turned (the one at nothing, and the lattice's highest) is handed no turn at all.
  assert.ok(made.data[0] === 0 && made.data[1] === 0, `the wave at nothing is turned by ${made.data[0]}, ${made.data[1]}`);
});

test("the card's sums, made as the card makes them, give the numbers JavaScript gives", () => {
  const e = engine(), { grid, W } = e, { nx, np } = grid, energies = { T: e.prop.kin.T, U: e.scene.U, hbar: 1 };
  // As the card sums: every row's ΣW, ΣW·ξ, ΣW², Σ|W| with ξ counted from the middle, every column's ΣW.
  const rows = new Float64Array(4 * np), cols = new Float64Array(4 * nx);
  for (let j = 0; j < np; j++) for (let i = 0; i < nx; i++) {
    const w = W[j * nx + i];
    rows[4 * j] += w; rows[4 * j + 1] += w * (i - nx / 2); rows[4 * j + 2] += w * w; rows[4 * j + 3] += Math.abs(w);
    cols[4 * i] += w;
  }
  const mine = cardSums(grid, rows, cols), theirs = sums(grid, W);
  for (const name of ['row', 'rowX', 'squares', 'absolute', 'col']) {
    for (let m = 0; m < mine[name].length; m++) close(mine[name][m], theirs[name][m], 1e-12, `${name}[${m}]`);
  }
  const o = observe(grid, W, energies), f = first(e);
  for (const name of Object.keys(o)) close(f.obs[name], o[name], 1e-12, `the beginning's ${name}`);
  let top = 0;
  for (const w of W) top = Math.max(top, Math.abs(w));
  assert.equal(f.top, top);
  assert.deepEqual([f.n, f.dt, f.W.length, f.rho.length, f.eta.length], [nx, e.dt, nx * np, nx, np]);
});

test("the current's chords go to the card as they are, the half of them that is not a repetition", () => {
  const e = engine(), { nx, np } = e.grid, flow = e.flowing();
  const u = chords(flow, 'JU');
  assert.deepEqual([u.kind, u.factor, u.per, u.width, u.height, u.data.length], ['JU', 0, 2, nx / 2, np / 2 + 1, 2 * (nx / 2) * (np / 2 + 1)]);
  for (let i = 0; i < nx; i++) for (let l = 0; l <= np / 2; l++) {
    assert.equal(u.data[2 * (l * (nx / 2) + (i >> 1)) + (i & 1)], Math.fround(flow.chordU[i * np + l]), `the chord for wave ${l} of column ${i}`);
    // (Even in the wave's number: the other half says nothing more.)
    if (l > 0 && l < np / 2) assert.equal(flow.chordU[i * np + l], flow.chordU[i * np + np - l]);
  }
  assert.equal(chords(flow, 'JT'), null, 'with p²/2m the current along x wants no table');
  // With the relativistic energy it has chords of its own.
  const rel = new Engine({ scene: 'harmonic', n: 32, c: 2 }), rf = rel.flowing(), t = chords(rf, 'JT');
  assert.deepEqual([t.width, t.height, t.per], [nx / 2 + 1, np / 2, 2]);
  for (let j = 0; j < np; j++) for (let k = 0; k <= nx / 2; k++) assert.equal(t.data[2 * ((j >> 1) * (nx / 2 + 1) + k) + (j & 1)], Math.fround(rf.chordT[j * nx + k]), `the chord for wave ${k} of row ${j}`);
});
