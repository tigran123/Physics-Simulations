// A step back leaves everything exactly as it was, and a step forward from there gives exactly what there was.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, STEP, CAPACITY } from '../js/physics/trajectory.js';
import { FieldLines } from '../js/physics/lines.js';
import { ALL_IDS, PRESETS, defaults, makeMotion } from '../js/physics/presets.js';
import { Undo } from '../js/physics/undo.js';

/** A scene with its charges and an undo beside it, stepped as the page steps it. */
function begin(id, p = defaults(id)) {
  const scene = makeMotion(id, p);
  const charges = scene.parts.map(() => { const hist = new History(CAPACITY, STEP); return { hist, lines: new FieldLines(hist) }; });
  const hists = charges.map((c) => c.hist), undo = new Undo();
  const run = { scene, charges, undo, t: 0 };
  scene.start(hists, 0, p);
  for (const c of charges) c.lines.seed(1);
  undo.clear(charges.length);
  run.step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      undo.before(charges, scene);
      run.t += STEP;
      scene.step(hists, run.t, p);
      for (const c of charges) c.lines.append(1);
      undo.after(charges);
    }
    return run;
  };
  run.back = () => {
    const t0 = run.t;
    const n = undo.back(charges, scene, (again, undone) => { run.t = t0 - undone * STEP; run.step(again); });
    run.t = t0 - n * STEP;
    return n;
  };
  return run;
}
/** Everything there is to a scene at a moment, as plain numbers: the histories from oldest to newest, the lines with them, the motions. */
function picture(run) {
  return {
    t: run.t,
    charges: run.charges.map(({ hist, lines }) => {
      const samples = [], w = [];
      for (let j = 0; j < hist.n; j++) {
        const slot = hist.slotOf(j);
        samples.push(...hist.buf.subarray(6 * slot, 6 * slot + 6));
        w.push(lines.w[slot], lines.wd[slot], lines.rot[2 * slot], lines.rot[2 * slot + 1]);
      }
      return { samples, w, first: hist.first, tLast: hist.tLast, W: lines.W, rate: lines.rate, fast: lines.fastSerial };
    }),
    motions: JSON.stringify(run.scene.save(), (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)),
  };
}
const fullest = (id) => { const p = defaults(id); if (PRESETS[id].params.charges) p.charges = PRESETS[id].params.charges.max; return p; };

test('every motion: a step back leaves the histories, the lines and the motion as they were, to the last figure', () => {
  for (const id of ALL_IDS) {
    const run = begin(id, fullest(id));
    if (run.scene.pull) { run.scene.grab(run.charges.map((c) => c.hist), 0, 0); run.scene.pull(2.5, -1.5); }      // something to do, for those that only move when pulled
    run.step(8 * 40 + 3);                       // not at one of the kept moments
    const first = picture(run);
    const second = picture(run.step(8));
    run.step(8 * 6);
    const later = picture(run);
    // six steps back: where it was at `second`
    for (let k = 0; k < 6; k++) assert.equal(run.back(), 8, `${id}: a step is eight samples`);
    assert.deepEqual(picture(run), second, `${id}: six steps back`);
    assert.equal(run.back(), 8);
    assert.deepEqual(picture(run), first, `${id}: and one more`);
    // and forward again: what there was
    run.step(8 * 7);
    assert.deepEqual(picture(run), later, `${id}: forward again`);
    // one forward and one back, from wherever: where one began
    run.step(5);
    const here = picture(run);
    run.step(8); run.back();
    assert.deepEqual(picture(run), here, `${id}: a step forward and a step back`);
  }
});

test('there is an end to going back: the beginning, and no more than is kept', () => {
  const run = begin('circular').step(8 * 10 + 3);
  for (let k = 0; k < 10; k++) assert.equal(run.back(), 8);
  assert.equal(run.undo.count, 3);
  assert.equal(run.back(), 3, 'the last of it: less than a whole step');
  assert.equal(run.undo.count, 0);
  assert.equal(run.back(), 0, 'nothing before the beginning');
  // no farther back than is kept: 2048 samples
  const long = begin('harmonic').step(5000);
  let steps = 0;
  while (long.back()) steps++;
  assert.equal(steps, 2048 / 8, 'as many steps as are kept');
  assert.equal(long.undo.count, 5000 - 2048);
});

test('the atom, its electron fallen in, begins again: there is no going back past that', () => {
  const run = begin('atom');
  let first = run.charges[0].hist.epoch, fell = -1;
  for (let i = 0; i < 20000 && fell < 0; i++) { run.step(); if (run.charges[0].hist.epoch !== first) fell = run.undo.count; }
  assert.ok(fell > 0, 'the electron fell in');
  run.step(8 * 5 + 2);
  const here = run.undo.count;
  let steps = 0;
  while (run.back()) steps++;
  assert.ok(run.undo.count >= fell && run.undo.count < fell + 8, `went back from ${here} to ${run.undo.count}; the fall was at ${fell}`);
  assert.ok(steps >= 4 && steps <= 6);
});

test('a charge pulled by the pointer goes back to where it was, and forward again the way it went', () => {
  const run = begin('free');
  run.scene.pull(3, 1);
  run.step(8 * 30);
  const at = picture(run);
  run.scene.pull(-2, -2);                        // the pointer moves on
  run.step(8 * 4);
  const on = picture(run);
  for (let k = 0; k < 4; k++) run.back();
  // The charge and its past are as they were.  (Where the pointer is pulling is the reader's
  // doing, not the charge's: it is as it was when the charge next moved, which is what makes
  // the way forward the same again.)
  assert.deepEqual(picture(run).charges, at.charges);
  run.step(8 * 4);
  assert.deepEqual(picture(run), on, 'forward again: the same way');
});
