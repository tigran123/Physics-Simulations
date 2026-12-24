// The history's interpolation, the dragged charge, and the preset motions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory, STEP, CAPACITY } from '../js/physics/trajectory.js';
import { DraggedCharge } from '../js/physics/dynamics.js';
import { PRESETS, PRESET_IDS, defaults, makeMotion } from '../js/physics/presets.js';
import { lissajous } from './paths.js';

test('between samples the history gives position, velocity and acceleration of the true path', () => {
  const hist = fillHistory(new History(512, 1 / 32), lissajous, 0, 10);
  const got = new Float64Array(6), want = new Float64Array(6);
  let worst = [0, 0, 0];
  for (let t = 0.013; t < 10; t += 0.0717) {
    hist.sample(t, got); lissajous(t, want);
    for (let c = 0; c < 6; c++) worst[c >> 1] = Math.max(worst[c >> 1], Math.abs(got[c] - want[c]));
  }
  // The step is 1/32; the errors go as its sixth, fourth and third powers.
  assert.ok(worst[0] < 1e-10, `position error ${worst[0]}`);
  assert.ok(worst[1] < 1e-7, `velocity error ${worst[1]}`);
  assert.ok(worst[2] < 1e-4, `acceleration error ${worst[2]}`);
});

test('a full history drops its oldest sample and keeps its times', () => {
  const hist = new History(8, 0.5);
  hist.reset(10);
  for (let i = 0; i < 20; i++) hist.push(i, 0, 1, 0, 0, 0);
  assert.equal(hist.n, 8);
  assert.equal(hist.tLast, 10 + 19 * 0.5);
  assert.equal(hist.tFirst, 10 + 12 * 0.5);
  assert.equal(hist.buf[hist.slotOf(0) * 6], 12);
  assert.equal(hist.buf[hist.slotOf(7) * 6], 19);
  // before the oldest: carried back uniformly
  const s = hist.sample(hist.tFirst - 2, new Float64Array(6));
  assert.equal(s[0], 12 - 2);
});

// Whether stored velocities and accelerations belong to the stored path, by Simpson's
// rule over two steps:  x₂ − x₀ = (h/3)(v₀ + 4v₁ + v₂), and the same for v from a.
// Returns the greatest misfit of each.
function misfit(hist) {
  const b = hist.buf, h = hist.h;
  let worstV = 0, worstA = 0;
  for (let j = 1; j < hist.n - 1; j++) {
    const o0 = hist.slotOf(j - 1) * 6, o1 = hist.slotOf(j) * 6, o2 = hist.slotOf(j + 1) * 6;
    for (let c = 0; c < 2; c++) {
      worstV = Math.max(worstV, Math.abs(b[o2 + c] - b[o0 + c] - (h / 3) * (b[o0 + 2 + c] + 4 * b[o1 + 2 + c] + b[o2 + 2 + c])));
      worstA = Math.max(worstA, Math.abs(b[o2 + 2 + c] - b[o0 + 2 + c] - (h / 3) * (b[o0 + 4 + c] + 4 * b[o1 + 4 + c] + b[o2 + 4 + c])));
    }
  }
  return [worstV / (2 * h), worstA / (2 * h)];
}

// A pointer that sweeps a wide figure several times faster than light, in jumps, as a
// real one moves, and now and then leaps across the screen.
function wildPointer(ch, t) {
  ch.tx = 6 * Math.sin(1.9 * t) + (Math.floor(t / 14) % 2 ? 5 : -5);
  ch.ty = 4 * Math.cos(2.3 * t);
}

test('a dragged charge never reaches light speed, however the pointer runs', () => {
  const ch = new DraggedCharge();
  ch.place(0, 0);
  const h = STEP, s = new Float64Array(6);
  let fastest = 0;
  for (let i = 0; i < 8000; i++) {
    if (i % 6 === 0) wildPointer(ch, i * h);
    ch.step(h);
    ch.state(s);
    fastest = Math.max(fastest, Math.hypot(s[2], s[3]));
  }
  assert.ok(fastest < 0.965, `fastest ${fastest}`);
  assert.ok(fastest > 0.9, `it should get near its limit when pulled hard: ${fastest}`);
});

test('the simulator\'s step is fine enough for the dragged charge: sixteen times finer gives the same path', () => {
  const coarse = new DraggedCharge(), fine = new DraggedCharge();
  coarse.place(0, 0); fine.place(0, 0);
  const h = STEP, a = new Float64Array(6), b = new Float64Array(6);
  let worst = 0;
  for (let i = 0; i < 4000; i++) {
    if (i % 6 === 0) { wildPointer(coarse, i * h); wildPointer(fine, i * h); }
    coarse.step(h);
    for (let k = 0; k < 16; k++) fine.step(h / 16);
    coarse.state(a); fine.state(b);
    worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(a[2] - b[2], a[3] - b[3]));
  }
  assert.ok(worst < 1e-4, `greatest difference in position or velocity: ${worst}`);
});

test('the dragged charge\'s acceleration is the rate of change of its velocity', () => {
  const ch = new DraggedCharge();
  ch.place(0, 0);
  const a = new Float64Array(6), b = new Float64Array(6), c = new Float64Array(6);
  for (let i = 0; i < 300; i++) {
    if (i % 3 === 0) wildPointer(ch, i / 32);
    ch.step(1 / 32);
    if (i % 25 !== 24) continue;
    // a short step on from here, the pointer held still
    const twin = new DraggedCharge();
    twin.q.set(ch.q); twin.tx = ch.tx; twin.ty = ch.ty;
    const e = 1e-5;
    ch.state(a); twin.step(e); twin.state(b); twin.step(e); twin.state(c);
    const scale = 1 + Math.hypot(b[4], b[5]);
    assert.ok(Math.hypot((c[2] - a[2]) / (2 * e) - b[4], (c[3] - a[3]) / (2 * e) - b[5]) < 1e-5 * scale,
      `at step ${i}: slope ${(c[2] - a[2]) / (2 * e)}, ${(c[3] - a[3]) / (2 * e)} against a = ${b[4]}, ${b[5]}`);
  }
});

test('a dragged charge comes to rest at the pointer', () => {
  const ch = new DraggedCharge();
  ch.place(0, 0);
  ch.tx = 3; ch.ty = -2;
  for (let i = 0; i < 2000; i++) ch.step(1 / 32);
  const s = ch.state(new Float64Array(6));
  assert.ok(Math.hypot(s[0] - 3, s[1] + 2) < 1e-6);
  assert.ok(Math.hypot(s[2], s[3]) < 1e-6);
});

test('every preset: below light speed, and its stored velocity and acceleration belong to its path', () => {
  for (const id of PRESET_IDS) {
    const hist = new History(CAPACITY, STEP);
    const motion = makeMotion(id), p = defaults(id);
    let t = 100;
    motion.start(hist, t, p);
    assert.ok(Math.abs(hist.tLast - t) < 1e-9, `${id}: the history ends at the starting time`);
    for (let i = 0; i < 6000; i++) { t += hist.h; motion.step(hist, t, p); }
    assert.ok(Math.abs(hist.tLast - t) < 1e-9, `${id}: one sample per step`);
    assert.ok(hist.maxSpeed() < 1, `${id}: fastest ${hist.maxSpeed()}`);
    // The shuttle's wanted speed changes at a stroke, which Simpson's rule, the measure
    // here, reads as a misfit of its own; the steady motions have no such moment.
    const [mv, ma] = misfit(hist);
    // So does the pointer of the random motion, in leaps across the screen (that the
    // charge's path is nonetheless rightly computed at this step has its own test above);
    // and the atom's history is begun afresh each time it falls in.
    const [tv, ta] = id === 'random' ? [1e-3, 0.5] : ['kink', 'atom'].includes(id) ? [1e-3, 0.1] : [1e-6, 1e-3];
    assert.ok(mv < tv, `${id}: velocity against the path: ${mv}`);
    assert.ok(ma < ta, `${id}: acceleration against the velocity: ${ma}`);
  }
});

test('the shuttle comes back to where it started', () => {
  const hist = new History(CAPACITY, STEP);
  const motion = makeMotion('kink'), p = defaults('kink');
  let t = 0;
  motion.start(hist, t, p);
  const x0 = hist.buf[hist.slotOf(hist.n - 1) * 6];
  const cycle = 2 * (7 / p.beta + 7);
  const steps = Math.round(cycle / hist.h);
  let far = -Infinity;
  for (let i = 0; i < steps; i++) {
    t += hist.h;
    const slot = motion.step(hist, t, p);
    far = Math.max(far, hist.buf[slot * 6]);
  }
  const x1 = hist.buf[hist.slotOf(hist.n - 1) * 6];
  assert.ok(Math.abs(x1 - x0) < 0.02, `after one cycle: ${x1} against ${x0}`);
  assert.ok(far > 3 && far < 4, `turns round near +3.5: ${far}`);
});

test('the speed slider slammed over mid-flight: the charge speeds up smoothly and stays below light', () => {
  const hist = new History(CAPACITY, STEP);
  const motion = makeMotion('uniform'), p = defaults('uniform');
  assert.equal(motion.restartOnChange, false);
  let t = 0;
  motion.start(hist, t, p);
  for (let i = 0; i < 100; i++) { t += hist.h; motion.step(hist, t, p); }
  p.beta = PRESETS.uniform.params.beta.max;
  for (let i = 0; i < 400; i++) { t += hist.h; motion.step(hist, t, p); }
  const o = hist.slotOf(hist.n - 1) * 6;
  assert.ok(Math.abs(hist.buf[o + 2] - p.beta) < 1e-3, `it gets there: ${hist.buf[o + 2]}`);
  assert.ok(hist.maxSpeed() < 1, `fastest ${hist.maxSpeed()}`);
  const [mv, ma] = misfit(hist);
  assert.ok(mv < 1e-4 && ma < 0.05, `stored velocity and acceleration against the path: ${mv}, ${ma}`);
});

test('a steady oscillation told a new amplitude is rewritten whole, its phase kept', () => {
  for (const id of ['harmonic', 'circular']) {
    const hist = new History(CAPACITY, STEP);
    const motion = makeMotion(id), p = defaults(id);
    assert.equal(motion.restartOnChange, true);
    let t = 0;
    motion.start(hist, t, p);
    for (let i = 0; i < 137; i++) { t += hist.h; motion.step(hist, t, p); }
    const theta = motion.theta;
    for (const name of Object.keys(p)) p[name] = PRESETS[id].params[name].max;
    motion.start(hist, t, p);
    assert.equal(motion.theta, theta);
    assert.ok(Math.abs(hist.tLast - t) < 1e-9);
    for (let i = 0; i < 50; i++) { t += hist.h; motion.step(hist, t, p); }
    const fastest = hist.maxSpeed();
    assert.ok(fastest <= p.beta + 1e-12 && fastest > p.beta - 1e-4, `${id}: its speed is the slider's: ${fastest}`);
    const [mv, ma] = misfit(hist);
    assert.ok(mv < 1e-6 && ma < 1e-3, `${id}: no seam where the new history meets the steps after it: ${mv}, ${ma}`);
  }
});

test('a charge on a circle told to turn round slows, stops and goes back, on its circle all the while', () => {
  const hist = new History(CAPACITY, STEP);
  const motion = makeMotion('circular'), p = { beta: 0.9, radius: 1.5 };
  // x v_y − y v_x: the speed along the circle times its radius, anticlockwise positive.
  const spin = () => { const o = hist.slotOf(hist.n - 1) * 6, b = hist.buf; return b[o] * b[o + 3] - b[o + 1] * b[o + 2]; };
  const off = () => { const o = hist.slotOf(hist.n - 1) * 6; return Math.abs(Math.hypot(hist.buf[o], hist.buf[o + 1]) - p.radius); };
  let t = 0;
  motion.start(hist, t, p);
  for (let i = 0; i < 200; i++) { t += hist.h; motion.step(hist, t, p); }
  assert.ok(Math.abs(spin() - p.beta * p.radius) < 1e-12, 'anticlockwise at first');

  for (const [dir, way] of [[-1, 'clockwise'], [1, 'anticlockwise again']]) {
    motion.turn(dir);
    let last = spin(), stops = 0, worst = 0;
    for (let i = 0; i < 1400; i++) {
      t += hist.h; motion.step(hist, t, p);
      const now = spin();
      assert.ok(dir * (now - last) >= -1e-12, `${way}: the speed along the circle goes one way only, and does not overshoot`);
      if (now * last < 0) stops++;
      worst = Math.max(worst, off());
      last = now;
    }
    assert.equal(stops, 1, `${way}: the charge stops once`);
    assert.ok(worst < 1e-12, `${way}: it left the circle by ${worst}`);
    assert.ok(Math.abs(spin() - dir * p.beta * p.radius) < 1e-12, `${way}: at the slider's speed in the end`);
    assert.ok(motion.etaDot === 0, `${way}: and steady, exactly`);
  }
  assert.ok(hist.maxSpeed() <= p.beta + 1e-12, `never faster than the slider says: ${hist.maxSpeed()}`);
  // Stored velocity and acceleration belong to the path through both turns.  (The pull
  // of the spring begins at a stroke, as the shuttle's does: the acceleration is
  // continuous and its rate of change is not, which Simpson's rule reads as a misfit.)
  const [mv, ma] = misfit(hist);
  assert.ok(mv < 1e-6 && ma < 1e-2, `velocity against the path ${mv}, acceleration against the velocity ${ma}`);

  // Told to turn again and again before it has finished: still on the circle, still below β.
  for (let k = 0; k < 40; k++) {
    motion.turn(k % 2 ? 1 : -1);
    for (let i = 0; i < 7 + 5 * (k % 3); i++) {
      t += hist.h; motion.step(hist, t, p);
      assert.ok(off() < 1e-12 && Math.abs(spin()) <= p.beta * p.radius + 1e-12, `turn ${k}`);
    }
  }
});

test('a circle begun clockwise is the mirror image of one begun anticlockwise', () => {
  const run = (dir) => {
    const hist = new History(CAPACITY, STEP), motion = makeMotion('circular'), p = defaults('circular');
    motion.dir = dir;
    let t = 0;
    motion.start(hist, t, p);
    for (let i = 0; i < 300; i++) { t += hist.h; motion.step(hist, t, p); }
    return hist;
  };
  const a = run(1), c = run(-1);
  for (let j = 0; j < a.n; j += 37) {
    const oa = a.slotOf(j) * 6, oc = c.slotOf(j) * 6;
    for (const [k, mirror] of [[0, 1], [1, -1], [2, 1], [3, -1], [4, 1], [5, -1]]) {
      assert.ok(Math.abs(a.buf[oa + k] - mirror * c.buf[oc + k]) < 1e-12, `sample ${j}, component ${k}`);
    }
  }
});

test('the classical atom spirals in, losing the energy Liénard\'s formula says it radiates', () => {
  const hist = new History(CAPACITY, STEP);
  const atom = makeMotion('atom'), p = defaults('atom');
  let t = 0;
  atom.start(hist, t, p);
  const K = atom.constructor.K, LOSS = atom.constructor.LOSS;
  const energy = () => Math.sqrt(1 + atom.q[2] ** 2 + atom.q[3] ** 2) - K / Math.hypot(atom.q[0], atom.q[1]);
  const radius = () => Math.hypot(atom.q[0], atom.q[1]);
  const r0 = radius(), e0 = energy();
  // the energy lost over a stretch against the power radiated over it
  let radiated = 0;
  for (let i = 0; i < 1500; i++) {
    const o = hist.slotOf(hist.n - 1) * 6, b = hist.buf;
    const g2 = 1 / (1 - b[o + 2] ** 2 - b[o + 3] ** 2);
    const cross = b[o + 2] * b[o + 5] - b[o + 3] * b[o + 4];
    radiated += LOSS * p.loss * (2 / 3) * g2 ** 3 * (b[o + 4] ** 2 + b[o + 5] ** 2 - cross * cross) * STEP;
    t += STEP; atom.step(hist, t, p);
  }
  assert.ok(radius() < r0 - 0.05, `it has come in: ${r0} to ${radius()}`);
  const lost = e0 - energy();
  assert.ok(Math.abs(lost - radiated) < 0.02 * lost, `energy lost ${lost} against energy radiated ${radiated}`);
  // and with no loss it keeps its circle
  const still = makeMotion('atom');
  const hist2 = new History(CAPACITY, STEP);
  still.start(hist2, 0, { loss: 0 });
  for (let i = 0; i < 4000; i++) still.step(hist2, (i + 1) * STEP, { loss: 0 });
  assert.ok(Math.abs(Math.hypot(still.q[0], still.q[1]) - r0) < 1e-6, 'without loss the orbit is a circle');
});

test('the classical atom falls in, and begins again', () => {
  const hist = new History(CAPACITY, STEP);
  const atom = makeMotion('atom'), p = defaults('atom');
  let t = 0, falls = 0, turns = 0, lastAngle = 0, firstFall = 0;
  atom.start(hist, t, p);
  for (let i = 0; i < 40000 && falls < 2; i++) {
    const before = Math.hypot(atom.q[0], atom.q[1]);
    t += STEP; atom.step(hist, t, p);
    const angle = Math.atan2(atom.q[1], atom.q[0]);
    if (lastAngle < 0 && angle >= 0 && Math.abs(angle) < 1) turns++;
    lastAngle = angle;
    if (Math.hypot(atom.q[0], atom.q[1]) > before + 0.5) { falls++; if (!firstFall) firstFall = t; }
  }
  assert.equal(falls, 2, 'it fell in twice in the time allowed');
  assert.ok(firstFall > 20 && firstFall < 200, `the first fall took ${firstFall}`);
  assert.ok(hist.maxSpeed() < 0.95);
});

test('hyperbolic motion: while the force acts, the acceleration the charge feels is the same', () => {
  for (const accel of [0.1, 0.4, 2]) {
    const hist = new History(CAPACITY, STEP);
    const motion = makeMotion('hyperbolic'), p = { accel };
    let t = 0, pushed = 0, coasting = 0;
    motion.start(hist, t, p);
    // to a little past the turn, with the way in still in the history
    for (let i = 0; i < Math.round((motion.T + 3) / STEP); i++) { t += STEP; motion.step(hist, t, p); }
    const b = hist.buf;
    for (let j = 0; j < hist.n; j += 7) {
      const o = hist.slotOf(j) * 6, g = 1 / Math.sqrt(1 - b[o + 2] ** 2);
      if (b[o + 4] === 0) { coasting++; continue; }      // before or after the force: uniform
      pushed++;
      assert.ok(Math.abs(g ** 3 * b[o + 4] - accel) < 1e-9, `g = ${accel}, sample ${j}: ${g ** 3 * b[o + 4]}`);   // γ³a
    }
    assert.ok(pushed > 50, `the force acts on the screen (g = ${accel})`);
    assert.ok(hist.maxSpeed() <= 0.985 + 1e-12, `it never exceeds its top speed: ${hist.maxSpeed()}`);
    // (the force comes on at a stroke, which Simpson's rule reads as a small misfit)
    const [mv] = misfit(hist);
    assert.ok(mv < 1e-4, `g = ${accel}: velocity against the path: ${mv}`);
  }
});

test('one jolt: away and back to rest at the same place, never faster than its slider says', () => {
  const hist = new History(CAPACITY, STEP);
  const motion = makeMotion('bump'), p = defaults('bump');
  let t = 0, top = 0, far = 0;
  motion.start(hist, t, p);
  for (let i = 0; i < 2 * Math.ceil(motion.every / STEP); i++) {
    t += STEP;
    const o = motion.step(hist, t, p) * 6;
    top = Math.max(top, Math.abs(hist.buf[o + 3]));
    far = Math.max(far, hist.buf[o + 1]);
  }
  assert.ok(Math.abs(top - p.beta) < 1e-3, `greatest speed ${top}`);
  assert.ok(Math.abs(far - p.amp) < 1e-3, `farthest ${far}`);
  // and at the slowest and widest its slider allows, it still completes the move
  const slow = makeMotion('bump'), q = { beta: 0.05, amp: 2 };
  slow.start(hist, 0, q);
  let farthest = 0;
  for (let i = 0; i < Math.ceil(slow.every / STEP) + 64; i++) farthest = Math.max(farthest, hist.buf[slow.step(hist, i * STEP, q) * 6 + 1]);
  assert.ok(Math.abs(farthest - 2) < 1e-3, `farthest ${farthest}`);
});

test('the random motion is the same every time', () => {
  const run = () => {
    const hist = new History(CAPACITY, STEP);
    const motion = makeMotion('random'), p = defaults('random');
    motion.start(hist, 0, p);
    for (let i = 0; i < 3000; i++) motion.step(hist, (i + 1) * STEP, p);
    const o = hist.slotOf(hist.n - 1) * 6;
    return [hist.buf[o], hist.buf[o + 1], hist.maxSpeed()];
  };
  const a = run(), b = run();
  assert.deepEqual(a, b);
  assert.ok(a[2] > 0.3 && a[2] <= 0.7 + 1e-9, `it moves, and not faster than its slider says: ${a[2]}`);
});
