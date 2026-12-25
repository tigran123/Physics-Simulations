// The scenes: that each potential is what it says, that each box holds its state, and
// that a lattice of 256 serves each at ħ = 1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, SCENE_IDS, defaults, clampParam, physical } from '../js/physics/scenes.js';
import { create } from '../js/physics/engine.js';
import { Grid } from '../js/physics/grid.js';
import { WATCH, misfit } from '../js/physics/observables.js';
import { PARTICLES } from '../js/physics/units.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

/** A scene at its defaults and with every slider at one end, then at the other. */
function corners(id) {
  const P = SCENES[id].params, names = Object.keys(P), out = [defaults(id)];
  if (names.length) for (const end of ['min', 'max']) out.push(Object.fromEntries(names.map((n) => [n, P[n][end]])));
  return out;
}
const HELD = SCENE_IDS.filter((id) => !SCENES[id].open);

test('the list', () => {
  assert.deepEqual(SCENE_IDS, ['free', 'harmonic', 'quartic', 'double', 'pendulum', 'barrier', 'morse', 'relativistic']);
  assert.deepEqual(HELD, ['harmonic', 'quartic', 'double', 'pendulum', 'morse']);
  for (const id of SCENE_IDS) for (const [name, d] of Object.entries(SCENES[id].params)) {
    assert.ok(d.min < d.max && d.def >= d.min && d.def <= d.max && d.step > 0, `${id}.${name}`);
    assert.equal(clampParam(id, name, d.max + 1), d.max); assert.equal(clampParam(id, name, d.min - 1), d.min);
  }
});

test('every slope is the potential\'s derivative, and every closed difference the difference', () => {
  for (const id of SCENE_IDS) for (const params of corners(id)) {
    const s = SCENES[id].make(params), h = 1e-5;
    for (const x of [-2.3, -0.4, 0.7, 1.9, 3.1]) {
      const slope = (s.u(x + h) - s.u(x - h)) / (2 * h);
      close(s.du(x), slope, 1e-6 * (1 + Math.abs(slope)), `${id} ${JSON.stringify(params)}: u′(${x})`);
      if (s.diff) for (const d of [0.1, 1.7, 6]) {
        const plain = s.u(x + d) - s.u(x - d);
        close(s.diff(x, d), plain, 1e-11 * (1 + Math.abs(plain)), `${id}: u(${x} + ${d}) − u(${x} − ${d})`);
      }
    }
  }
});

test('a hill of 1/cosh² that cannot overflow', () => {
  const s = SCENES.barrier.make({ h: 2, w: 0.5 });
  close(s.u(0), 2, 0, 'its top'); close(s.u(0.5), 2 / Math.cosh(1) ** 2, 1e-15, 'a width out');
  assert.equal(s.u(1e4), 0); assert.equal(s.du(-1e4), 0);
  close(s.du(0.3), (-2 * 2 / 0.5) * Math.tanh(0.6) / Math.cosh(0.6) ** 2, 1e-14, 'its slope');
});

test('each box holds its packet out to five widths, and every orbit that starts there', () => {
  for (const id of HELD) for (const params of corners(id)) {
    const s = SCENES[id].make(params), { x0, p0, sx } = s.packet, sp = 1 / (2 * sx), [xa, xb] = s.box.x, [pa, pb] = s.box.p;
    const what = `${id} ${JSON.stringify(params)}`;
    if (!SCENES[id].wrap) assert.ok(xa < x0 - 5 * sx && x0 + 5 * sx < xb, `${what}: in x, ${xa}..${xb}`);
    assert.ok(pa < p0 - 5 * sp && p0 + 5 * sp < pb, `${what}: in p, ${pa}..${pb}`);
    // Energy p²/2 + u is kept along an orbit: none from the packet's outline can have more momentum than this.
    let E = -Infinity, floor = Infinity;
    for (let a = 0; a < 64; a++) { const x = x0 + 5 * sx * Math.cos(a / 10), p = p0 + 5 * sp * Math.sin(a / 10); E = Math.max(E, p * p / 2 + s.u(x)); }
    for (let x = xa; x <= xb; x += (xb - xa) / 500) floor = Math.min(floor, s.u(x));
    if (id !== 'morse') assert.ok(Math.sqrt(2 * (E - floor)) < pb, `${what}: the fastest, ${Math.sqrt(2 * (E - floor))}, against ${pb}`);
  }
});

test('a lattice of 256 serves every scene at ħ = 1', () => {
  for (const id of SCENE_IDS) for (const params of corners(id)) {
    const s = SCENES[id].make(params), g = new Grid({ ...s.box, nx: 256 });
    assert.ok(g.hbarMin < 1.35, `${id} ${JSON.stringify(params)}: ${g.hbarMin}`);
  }
  // That least ħ is for a state as wide as the whole box, which no state here is: a held one keeps to
  // the middle, and an open scene is over when its state comes to the box's ends.
  for (const id of SCENE_IDS) { const least = new Grid({ ...SCENES[id].make(defaults(id)).box, nx: 256 }).hbarMin; assert.ok(least < 1.1, `${id}: ${least}`); }
});

test('the scenes that hold their particle keep it: nothing at the edges, nothing too fine, for four periods', () => {
  for (const id of HELD) {
    const e = create({ scene: id, quantum: true, n: 128 });
    e.calibrate();
    let edge = 0, fine = 0;
    for (let k = 0; k < 8; k++) {
      e.advance(64);
      const o = e.observe(), f = e.fineness();
      edge = Math.max(edge, o.edgeP, SCENES[id].wrap ? 0 : o.edgeX); fine = Math.max(fine, f.x, f.p);
    }
    const o = e.observe();
    assert.ok(edge < WATCH.edge, `${id}: at the edge, ${edge}`); assert.ok(fine < WATCH.fine, `${id}: too fine, ${fine}`);
    close(o.norm, 1, 1e-5, `${id}: the total`); close(o.purity, 1, 1e-5, `${id}: purity`);
  }
});

test('the open ones are over when the packet comes to the box\'s end, and the watch says when', () => {
  for (const id of ['free', 'barrier', 'relativistic']) {
    const e = create({ scene: id, quantum: true, n: 256, c: id === 'relativistic' ? 1.5 : null });
    assert.ok(e.observe().edgeX < WATCH.end, `${id}: not at the start`);
    let k = 0; while (e.observe().edgeX < WATCH.end && k < 2000) { e.advance(8); k += 8; }
    assert.ok(k > 60 && k < 400, `${id}: at picture ${k}`);
    assert.ok(Math.max(e.fineness().x, e.fineness().p) < WATCH.fine, `${id}: and until then the lattice has followed`);
  }
});

test('a heavier particle: the same picture, slower by the mass, in a well weaker by it', () => {
  const m = PARTICLES.muon.mass, light = physical('double'), heavy = physical('double', defaults('double'), m);
  close(heavy.U(1.3) * m, light.U(1.3), 1e-12, 'the potential'); close(heavy.dU(1.3) * m, light.dU(1.3), 1e-12, 'its slope');
  close(heavy.diff(1.3, 0.4) * m, light.diff(1.3, 0.4), 1e-12, 'its difference');
  close(heavy.dt / m, light.dt, 1e-15, 'the time between pictures'); assert.deepEqual(heavy.box, light.box);
  // And so it is: the same W, picture for picture.
  const a = create({ scene: 'double', n: 64 }), b = create({ scene: 'double', n: 64, mass: m });
  a.advance(200); b.advance(200);
  assert.ok(misfit(a.W, b.W) < 1e-9, `${misfit(a.W, b.W)}`);
  close(b.t / a.t, m, 1e-12, 'the time'); close(b.observe().energy * m, a.observe().energy, 1e-9, 'the energy');
  // But not when the energy is the relativistic one: the heavier is the less relativistic.
  const c = create({ scene: 'relativistic', n: 64, c: 1.5 }), d = create({ scene: 'relativistic', n: 64, c: 1.5, mass: 4 });
  c.advance(60); d.advance(60);
  assert.ok(misfit(c.W, d.W) > 0.1);
});

test('with the relativistic energy a well\'s box is taller, and holds its state as before', () => {
  const plain = physical('harmonic'), slow = physical('harmonic', defaults('harmonic'), 1, 2);
  close(slow.box.p[1] / plain.box.p[1], Math.sqrt(1 + (plain.box.p[1] / 4) ** 2), 1e-12, 'by √(1 + (P/2mc)²)');
  assert.deepEqual(slow.box.x, plain.box.x);
  assert.deepEqual(physical('barrier', defaults('barrier'), 1, 2).box, physical('barrier').box, 'where nothing holds the particle the box is as given');
  for (const [scene, c] of [['harmonic', 2], ['quartic', 3], ['double', 1.5]]) {
    const e = create({ scene, c, n: 128 });
    let edge = 0;
    for (let k = 0; k < 6; k++) { e.advance(64); const o = e.observe(); edge = Math.max(edge, o.edgeX, o.edgeP); }
    assert.ok(edge < WATCH.edge, `${scene} with c = ${c}: at the edge, ${edge}`);
  }
  // A heavier particle with the same mc: the same box, the same picture.
  assert.deepEqual(physical('harmonic', defaults('harmonic'), 4, 0.5).box, slow.box);
});
