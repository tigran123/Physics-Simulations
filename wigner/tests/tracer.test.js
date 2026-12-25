// The curve that Liouville's theorem is shown by: its area, kept.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Curve, MOST_POINTS } from '../js/physics/tracer.js';
import { create } from '../js/physics/engine.js';

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);

test('an ellipse: its area is π·rx·rp, to the square of the points\' spacing', () => {
  close(Curve.ellipse(1, -2, 1.4, 0.3, 256).area, Math.PI * 1.4 * 0.3 * (Math.sin((2 * Math.PI) / 256) / ((2 * Math.PI) / 256)), 1e-13, 'the polygon inscribed');
  close(Curve.ellipse(0, 0, 2, 1, 2048).area / (2 * Math.PI), 1, 2e-6, 'against the ellipse itself');
});

test('in a harmonic well the curve only turns, and no point is put in', () => {
  const c = Curve.ellipse(3, 0, 1, 1, 256), area = c.area;
  for (let k = 0; k < 300; k++) { c.advance(1, (x) => x, 0.05, 1); c.refine(16, 16); }
  assert.equal(c.n, 256);
  close(c.area, area, 1e-12, 'its area');
});

test('wound into a whorl, it is a hundred times as long and its area is the same', () => {
  // A well whose wider swings are the quicker: x²/2 + x⁴/40.  Twenty swings.
  const dU = (x) => x + 0.1 * x ** 3, c = Curve.ellipse(2.5, 0, 1.41, 1.41, 256), area = c.area;
  const length = () => { let s = 0; for (let i = 0, j = c.n - 1; i < c.n; j = i++) s += Math.hypot(c.x[i] - c.x[j], c.p[i] - c.p[j]); return s; };
  const first = length();
  let worst = 0;
  for (let k = 0; k < 2500; k++) {
    c.advance(1, dU, 0.04, 1); c.refine(14, 20);
    if (k % 50 === 0) worst = Math.max(worst, Math.abs(c.area / area - 1));
  }
  assert.ok(length() > 20 * first, `it is ${length() / first} times as long`);
  assert.ok(c.n > 5000 && c.n < MOST_POINTS && !c.full, `${c.n} points`);
  assert.ok(worst < 1e-4, `its area never differs by more than ${worst}`);
  // And without the points put in, the polygon's area would be nothing like it.
  const bare = Curve.ellipse(2.5, 0, 1.41, 1.41, 256);
  for (let k = 0; k < 2500; k++) bare.advance(1, dU, 0.04, 1);
  assert.ok(Math.abs(bare.area / area - 1) > 0.05, `the bare polygon: ${bare.area / area}`);
});

test('the classical engine carries one round its packet: at two widths, which for a minimum packet is one cell h', () => {
  const e = create({ scene: 'quartic', n: 64, quantum: false });
  close(e.observe().area, 2 * Math.PI, 2e-3, 'its area at first, 2πħ');
  e.calibrate();
  e.advance(600);
  close(e.observe().area, 2 * Math.PI, 2e-3, 'and after six hundred pictures');
  assert.ok(e.curve.n > 1000, 'though it is a whorl by then');
  const packed = e.curve.packed();
  assert.ok(packed instanceof Float32Array && packed.length === 2 * e.curve.n);
  // Back again, it is round the packet once more.
  e.advance(-600);
  let off = 0; for (let i = 0; i < e.curve.n; i++) off = Math.max(off, Math.abs(Math.hypot((e.curve.x[i] - 2.5) / (2 * Math.SQRT1_2), e.curve.p[i] / (2 * Math.SQRT1_2)) - 1));
  assert.ok(off < 1e-3, `back on its ellipse within ${off}`);
  // Half as much ħ, the same packet: two cells of the smaller h.
  close(create({ scene: 'quartic', n: 64, quantum: false, hbar: 0.5, state: { kind: 'packet', x0: 2.5, p0: 0, sx: Math.SQRT1_2, sp: Math.SQRT1_2 } }).observe().area, 2 * Math.PI, 2e-3, 'the same area whatever ħ');
  // A level of a well has no packet to draw round.
  assert.equal(create({ scene: 'harmonic', n: 64, quantum: false, state: { kind: 'number', n: 2, x0: 0, p0: 0 } }).observe().area, null);
  assert.equal(create({ scene: 'quartic', n: 64, quantum: true }).observe().area, undefined);
});

test('on a ring the curve goes round with the particles, and its area is kept there too', () => {
  const e = create({ scene: 'pendulum', n: 64, quantum: false, state: { kind: 'packet', x0: 2.6, p0: 0, sx: 0.3 } });
  const area = e.observe().area;
  e.advance(300);
  let reach = 0; for (let i = 0; i < e.curve.n; i++) reach = Math.max(reach, Math.abs(e.curve.x[i]));
  assert.ok(reach > 2 * Math.PI, 'part of it has gone over the top and round');
  close(e.observe().area / area, 1, 1e-3, 'its area');
});
