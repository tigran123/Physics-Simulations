// The scenes of several charges: what makeMotion puts together from the motions of one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, STEP, CAPACITY } from '../js/physics/trajectory.js';
import { PRESETS, PRESET_IDS, SCENE_IDS, ALL_IDS, MAX_CHARGES, defaults, makeMotion } from '../js/physics/presets.js';
import { fieldSum } from '../js/physics/field.js';
import { misfit } from './paths.js';

/** A scene begun at t = 0, with a history for each of its parts, and a way to step it. */
function begin(id, p = defaults(id)) {
  const scene = makeMotion(id, p);
  const hists = scene.parts.map(() => new History(CAPACITY, STEP));
  const run = { scene, hists, p, t: 0 };
  scene.start(hists, 0, p);
  run.step = (n = 1) => { for (let i = 0; i < n; i++) { run.t += STEP; scene.step(hists, run.t, p); } return run; };
  run.charges = () => hists.map((hist, i) => ({ hist, sign: scene.parts[i].sign }));
  return run;
}
/** The newest state of a history: [x, y, vx, vy, ax, ay]. */
const now = (hist) => { const o = hist.slotOf(hist.n - 1) * 6; return Array.from(hist.buf.subarray(o, o + 6)); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);
/** The sliders of a scene with as many charges as it can have. */
const fullest = (id) => {
  const p = defaults(id);
  if (PRESETS[id].params.charges) p.charges = PRESETS[id].params.charges.max;
  return p;
};

test('a motion of one charge is a scene of one part; no scene has more charges than the shader adds up', () => {
  for (const id of PRESET_IDS) {
    // (the atom alone: its nucleus is a charge too unless that is switched off)
    const scene = makeMotion(id, { ...defaults(id), nucleus: 0 });
    assert.equal(scene.parts.length, 1, id);
    assert.equal(scene.parts[0].sign, 1, id);
  }
  for (const id of SCENE_IDS) {
    const scene = makeMotion(id, fullest(id));
    assert.ok(scene.parts.length >= 2 && scene.parts.length <= MAX_CHARGES, `${id}: ${scene.parts.length} charges`);
    assert.equal(scene.parts[0].sign, 1, `${id}: the lead's sign is the one the others are told against`);
  }
  assert.equal(MAX_CHARGES, 4);
});

test('no slider has a name the address already uses for something else', () => {
  // A slider's name is its name in the address.  These are the address's own (main.js, readAddress):
  const taken = ['preset', 'lines', 'fronts', 'grid', 'follow', 'arrows', 'map', 'gain', 'count', 'particle', 'sign', 'dir', 'water', 'depth',
    'square', 'n', 'rate', 'paused', 'panel', 'view', 'units', 'scale', 'probe', 'bare', 'lang', 'theme', 'pond', 'trace'];
  for (const id of ALL_IDS) for (const name of Object.keys(PRESETS[id].params)) assert.ok(!taken.includes(name), `${id}: a slider named "${name}"`);
});

test('a slider for the number of charges makes that many, and says the scene must be made anew', () => {
  for (const id of ALL_IDS) {
    const count = PRESETS[id].params.charges;
    if (!count) continue;
    assert.equal(count.remake, true, id);
    for (let n = count.min; n <= count.max; n++) assert.equal(makeMotion(id, { ...defaults(id), charges: n }).parts.length, n, id);
  }
});

test('every scene: histories in step, every charge below light speed, its velocity and acceleration belonging to its path', () => {
  for (const id of SCENE_IDS) {
    const run = begin(id, fullest(id));
    for (const hist of run.hists) assert.ok(Math.abs(hist.tLast) < 1e-9 && hist.n === CAPACITY, `${id}: full, and ending at the start`);
    run.step(6000);
    run.hists.forEach((hist, i) => {
      assert.ok(Math.abs(hist.tLast - run.t) < 1e-9, `${id}, charge ${i}: one sample per step`);
      assert.equal(hist.n, CAPACITY);
      assert.ok(hist.maxSpeed() < 1, `${id}, charge ${i}: fastest ${hist.maxSpeed()}`);
      // The measure is Simpson's rule, whose own error goes as the fourth rate of change of
      // what it sums.  The pair takes up its speed in 0.4 of a time unit, and of that the
      // rule makes 6·10⁻⁶ (h⁴/180 times 0.6 · 840 / 0.4⁴); the steady motions leave it nothing.
      const [mv, ma] = misfit(hist), tv = id === 'pair' ? 2e-5 : 1e-6;
      assert.ok(mv < tv, `${id}, charge ${i}: velocity against the path: ${mv}`);
      assert.ok(ma < 1e-3, `${id}, charge ${i}: acceleration against the velocity: ${ma}`);
    });
  }
});

test('the pair: mirror images, apart by the reach, never faster than the slider, and together again exactly', () => {
  for (const p of [defaults('pair'), { beta: 0.95, tau: 3 }, { beta: 0.1, tau: 0.2 }]) {
    const run = begin('pair', p), [a, b] = run.hists;
    assert.deepEqual(run.scene.parts.map((x) => x.sign), [1, -1]);
    assert.deepEqual(run.scene.axis, [0, 0, 1, 0], 'they stay on the x axis');
    const lead = run.scene.lead, cycle = Math.round(lead.total / STEP);
    let far = 0, top = 0, home = 0;
    for (let i = 0; i < 2 * cycle + 200; i++) {
      run.step();
      const s = now(a), m = now(b);
      assert.deepEqual(m.map((x) => x + 0), [-s[0], 0, -s[2], 0, -s[4], 0].map((x) => x + 0), 'the minus is the plus mirrored');
      assert.equal(s[1], 0);
      far = Math.max(far, s[0]); top = Math.max(top, Math.abs(s[2]));
      assert.ok(s[0] >= 0 && s[0] <= 3, `between home and the reach: ${s[0]}`);
      if (s[0] === 0 && s[2] === 0 && s[4] === 0) home++;
    }
    assert.equal(far, 3, 'it reaches the reach, exactly');
    near(top, p.beta, 1e-12, 'its full speed is the slider\'s');
    assert.ok(home > 2 * Math.round(7 / STEP) - 4, `at home, exactly, at rest, for the whole of each rest: ${home} samples`);
  }
});

test('the pair: together, no field at all; and after they have met and the news has gone, none again', () => {
  const run = begin('pair'), sum = new Float64Array(4), lead = run.scene.lead;
  const points = [[0.4, 0.3], [2, -1], [-3, 2.5], [0, 4]];
  for (const [x, y] of points) assert.deepEqual([...fieldSum(run.charges(), 1, x, y, run.t, sum)], [0, 0, 0, 0], 'before they part');
  // out, and at rest apart: a dipole's field, the plus on the right
  run.step(Math.round((1 + lead.go + 6.5) / STEP));
  fieldSum(run.charges(), 1, 0, 1, run.t, sum);
  near(sum[0], -2 * 3 / (9 + 1) ** 1.5, 1e-12, 'apart, the field midway is the dipole\'s');
  // back, and all but the whole rest at home: within the distance light has gone since they met, nothing
  run.step(Math.round((0.5 + lead.go + 6) / STEP));
  assert.deepEqual(now(run.hists[0]), [0, 0, 0, 0, 0, 0]);
  for (const [x, y] of points) assert.deepEqual([...fieldSum(run.charges(), 1, x, y, run.t, sum)], [0, 0, 0, 0], 'after they have met');
  // farther off the old field is still on its way out
  fieldSum(run.charges(), 1, 0, 9, run.t, sum);
  assert.ok(Math.hypot(sum[0], sum[1]) > 1e-4, 'beyond that the old field is still leaving');
});

test('Hertz\'s dipole: the minus is the plus mirrored in the x axis, gap or no gap', () => {
  for (const gap of [0, 1.5]) {
    const p = { ...defaults('hertz'), gap }, run = begin('hertz', p), [a, b] = run.hists;
    assert.deepEqual(run.scene.parts.map((x) => x.sign), [1, -1]);
    assert.deepEqual(run.scene.axis, [0, 0, 0, 1], 'they stay on the y axis');
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < 900; i++) {
      run.step();
      const s = now(a), m = now(b);
      assert.deepEqual(m.map((x) => x + 0), [0, -s[1], 0, -s[3], 0, -s[5]].map((x) => x + 0));
      low = Math.min(low, s[1]); high = Math.max(high, s[1]);
    }
    near(low, gap / 2 - p.amp, 1e-4, 'the plus swings about half the gap, lowest');
    near(high, gap / 2 + p.amp, 1e-4, 'and highest');
    near(run.hists[0].maxSpeed(), p.beta, 1e-4, 'its greatest speed is the slider\'s');
  }
});

test('the row of sources: evenly spaced along y, each a phase step behind the one below it', () => {
  const p = { charges: 4, beta: 0.45, amp: 0.15, sep: 1.5, phase: 60 }, run = begin('sources', p).step(700);
  assert.deepEqual(run.scene.axis, [0, 0, 0, 1]);
  assert.ok(run.scene.parts.every((x) => x.sign === 1), 'like charges');
  const om = p.beta / p.amp;
  const check = (what) => run.hists.forEach((hist, i) => {
    const [x, y, , vy] = now(hist), middle = (i - 1.5) * p.sep;
    assert.equal(x, 0);
    // the lead's swing, a phase i·φ behind
    const th = run.scene.lead.theta - (i * p.phase * Math.PI) / 180;
    near(y - middle, p.amp * Math.sin(th), 1e-12, `${what}: source ${i}, displacement`);
    near(vy, p.amp * om * Math.cos(th), 1e-12, `${what}: source ${i}, velocity`);
  });
  check('running');
  // A slider moved: the row is rewritten whole, the lead's phase kept, the others' told against it.
  const theta = run.scene.lead.theta;
  p.sep = 2.5; p.phase = -90;
  run.scene.start(run.hists, run.t, p);
  assert.equal(run.scene.lead.theta, theta);
  run.step(50);
  check('after a slider moved');
});

test('the ring: charges evenly round one circle, and turning round together', () => {
  const p = { charges: 4, beta: 0.6, radius: 1.2 }, run = begin('ring', p).step(500);
  assert.ok(run.scene.turn, 'a ring can be turned round');
  const even = (dir) => {
    const [x0, y0, vx0, vy0] = now(run.hists[0]);
    near(Math.hypot(x0, y0), p.radius, 1e-12, 'on the circle');
    run.hists.forEach((hist, i) => {
      const a = (Math.PI / 2) * i, c = Math.cos(a), s = Math.sin(a), [x, y, vx, vy] = now(hist);
      near(x, c * x0 - s * y0, 1e-12, `charge ${i} is the lead turned by ${90 * i}°: x`);
      near(y, s * x0 + c * y0, 1e-12, `charge ${i}: y`);
      near(vx, c * vx0 - s * vy0, 1e-12, `charge ${i}: vx`);
      assert.ok(dir * (x * vy - y * vx) > 0, `charge ${i} goes ${dir > 0 ? 'anticlockwise' : 'clockwise'}`);
    });
  };
  even(1);
  run.scene.turn(-1);
  run.step(400);                       // long enough for the turn to be over
  even(-1);
  near(run.hists[2].maxSpeed(), p.beta, 1e-9, 'none is ever faster than the slider says');
  // begun clockwise
  const cw = makeMotion('ring', p);
  cw.dir = -1;
  const hists = cw.parts.map(() => new History(CAPACITY, STEP));
  cw.start(hists, 0, p);
  for (const hist of hists) { const [x, y, vx, vy] = now(hist); assert.ok(x * vy - y * vx < 0); }
});

test('the dipole: a plus and a minus two units apart; the pointer takes the nearer and leaves the other at rest', () => {
  const run = begin('dipole');
  assert.deepEqual(run.scene.parts.map((x) => x.sign), [1, -1]);
  assert.deepEqual(now(run.hists[0]).slice(0, 2), [-1, 0]);
  assert.deepEqual(now(run.hists[1]).slice(0, 2), [1, 0]);
  assert.ok(run.scene.pull, 'it can be pulled');
  assert.equal(run.scene.grab(run.hists, 0.8, 0.3), 1, 'the pointer is nearer the minus');
  run.scene.pull(3, 2);
  run.step(600);
  near(now(run.hists[1])[0], 3, 1e-3, 'the minus has gone where it was pulled: x');
  near(now(run.hists[1])[1], 2, 1e-3, 'y');
  assert.deepEqual(now(run.hists[0]), [-1, 0, 0, 0, 0, 0], 'the plus has not stirred');
  assert.equal(run.scene.grab(run.hists, 0.5, 0.5), 0, 'and now the plus is the nearer');
  run.scene.pull(-2, -2);
  run.step(600);
  near(now(run.hists[0])[1], -2, 1e-3, 'the plus follows in its turn');
  near(now(run.hists[1])[0], 3, 1e-3, 'and the minus stays');
  assert.ok(Math.max(...run.hists.map((h) => h.maxSpeed())) < 1);
});

test('a row and a ring have charges of one sign, or, by their switch, plus and minus by turns', () => {
  for (const id of ['sources', 'ring']) {
    assert.equal(PRESETS[id].params.alt.flag && PRESETS[id].params.alt.remake, true, id);
    const like = makeMotion(id, { ...defaults(id), charges: 4 }), turns = makeMotion(id, { ...defaults(id), charges: 4, alt: 1 });
    assert.deepEqual(like.parts.map((x) => x.sign), [1, 1, 1, 1], id);
    assert.deepEqual(turns.parts.map((x) => x.sign), [1, -1, 1, -1], id);
    assert.deepEqual(makeMotion(id, { ...defaults(id), charges: 3, alt: 1 }).parts.map((x) => x.sign), [1, -1, 1], id);
  }
  // The motions are the same either way: only the signs differ.
  const a = begin('ring', { ...defaults('ring'), charges: 2 }).step(300), b = begin('ring', { ...defaults('ring'), charges: 2, alt: 1 }).step(300);
  assert.deepEqual(now(a.hists[1]), now(b.hists[1]));
  // Two opposite charges across a circle are a dipole: far off, their field is twice one charge's, where two like ones' cancels.
  // (40 units off: what arrives there now left 40 units of time ago, which the history, 64 long, still holds)
  const sum = new Float64Array(4), far = [0, 40];
  const size = (run) => { fieldSum(run.charges(), 1, far[0], far[1], run.t, sum); return Math.abs(sum[3]); };
  // At 0.005 c: one charge's wave at a point has a part of the order of v/c of the whole, which for the pair cancels.
  const slow = { ...defaults('ring'), beta: 0.005 };
  const one = begin('ring', { ...slow, charges: 1 }).step(4000);
  const like = begin('ring', { ...slow, charges: 2 }).step(4000), unlike = begin('ring', { ...slow, charges: 2, alt: 1 }).step(4000);
  // (the radiation part of B at one far point and one moment; one charge's is not at a zero there)
  assert.ok(size(one) > 1e-9, `one charge sends ${size(one)}`);
  near(size(unlike) / size(one), 2, 0.05, 'a plus and a minus across the circle: twice the wave of one');
  assert.ok(size(like) < 0.12 * size(one), `two like charges across the circle: ${size(like) / size(one)} of the wave of one`);
});

test('a scene of one charge can do what its motion can, and only that', () => {
  assert.ok(makeMotion('free').pull && !makeMotion('free').turn);
  assert.ok(makeMotion('circular').turn && !makeMotion('circular').pull);
  // The atom's nucleus: a charge of the other sign at rest in the middle, or, switched off, a dot to be drawn.
  const whole = begin('atom').step(300), bare = makeMotion('atom', { loss: 1, nucleus: 0 });
  assert.deepEqual(whole.scene.parts.map((x) => x.sign), [1, -1]);
  assert.ok(!whole.scene.nucleus && bare.nucleus && bare.parts.length === 1);
  assert.deepEqual(now(whole.hists[1]), [0, 0, 0, 0, 0, 0], 'the nucleus is at rest in the middle');
  assert.ok(Math.hypot(...now(whole.hists[0]).slice(0, 2)) > 0.2, 'and the electron goes round it');
  assert.equal(PRESETS.atom.params.nucleus.flag && PRESETS.atom.params.nucleus.remake, true);
  assert.ok(!makeMotion('harmonic').pull && !makeMotion('harmonic').turn && !makeMotion('harmonic').nucleus);
  assert.ok(begin('harmonic').scene.om > 0 && begin('uniform').scene.om === undefined, 'what repeats has a frequency');
  assert.equal(makeMotion('uniform').axis, null);
});
