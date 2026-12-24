// Field lines followed through the summed field, against what is known in closed form.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory, STEP } from '../js/physics/trajectory.js';
import { fieldSum } from '../js/physics/field.js';
import { FieldLines } from '../js/physics/lines.js';
import { flux } from '../js/physics/flux.js';
import { traceLines, gridField, between } from '../js/physics/tracer.js';
import { lissajous } from './paths.js';

const T = 60, BOX = [-14, -8, 14, 8], TWO_PI = 2 * Math.PI;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);

/** A charge on the path state(t, s), with its history up to T and its own lines. */
function charge(state, sign = 1, cm = 1) {
  const hist = fillHistory(new History(4096, STEP), state, T - 4095 * STEP, T);
  const lines = new FieldLines(hist);
  lines.seed(cm);
  return { hist, lines, sign };
}
const rest = (x, y) => (t, s) => { s.fill(0); s[0] = x; s[1] = y; return s; };
/** Swinging along y about (x, mid): y = mid + amp sin(om t + phase). */
const swing = (x, mid, amp, om, phase = 0) => (t, s) => {
  const a = om * t + phase;
  s[0] = x; s[1] = mid + amp * Math.sin(a); s[2] = 0; s[3] = amp * om * Math.cos(a); s[4] = 0; s[5] = -amp * om * om * Math.sin(a);
  return s;
};
/** The exact summed field, as the tracer asks for it. */
function exact(charges, cm = 1) {
  const e = new Float64Array(4);
  return (x, y, out) => { fieldSum(charges, cm, x, y, T, e); out[0] = e[0]; out[1] = e[1]; };
}
const trace = (charges, count, field = exact(charges), cm = 1) => traceLines(charges, field, { cm, t: T, count, box: BOX });
const vertex = (line, k) => [line.p[4 * k], line.p[4 * k + 1]];
/** How far ψ strays along a line, where it was followed through the sum: not on the pieces that are a charge's own. */
function strays(line, charges, axis) {
  let low = Infinity, high = -Infinity;
  for (let k = line.head; k < line.n - line.tail; k++) {
    const [x, y] = vertex(line, k);
    if (x < BOX[0] || x > BOX[2] || y < BOX[1] || y > BOX[3]) continue;
    const psi = flux(charges, axis, 1, x, y, T);
    low = Math.min(low, psi); high = Math.max(high, psi);
  }
  return high - low;
}
/** A line as it is drawn: eight points to each stretch between vertices, on the curve through them. */
function drawn(line) {
  const poly = [], q = [0, 0];
  for (let k = 0; k + 1 < line.n; k++) for (let m = 0; m < 8; m++) { between(line, k, m / 8, q); poly.push(q[0], q[1]); }
  poly.push(...vertex(line, line.n - 1));
  return poly;
}
/** The distance from a point to a polyline given as [x, y, x, y, ...]. */
function apart(x, y, poly) {
  let best = Infinity;
  for (let j = 0; j + 3 < poly.length; j += 2) {
    const ax = poly[j], ay = poly[j + 1], bx = poly[j + 2] - ax, by = poly[j + 3] - ay, L = bx * bx + by * by;
    const u = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / L)) : 0;
    best = Math.min(best, Math.hypot(x - ax - u * bx, y - ay - u * by));
  }
  return best;
}

test('a plus and a minus at rest: the lines from the plus end on the minus, along curves of constant flux', () => {
  const pair = [charge(rest(-1, 0), 1), charge(rest(1, 0), -1)], axis = [0, 0, 1, 0];
  const lines = trace(pair, 16);
  // A line that leaves the plus at the angle a from the way that leads off from the minus
  // goes out to y = √(4/(1 − cos a)² − 1) abreast of the pair's middle before it turns back:
  // 105 for the two nearest that way and 11.7 for the next two, which is out of this box,
  // and 4.4 for the two after, which is not.  So four are lost to the box.  Of the minus's
  // own sixteen, sent backward, twelve end on the plus and are not drawn, being the twelve
  // the plus has drawn; the other four come in from beyond the box: the far ends of the lost four.
  const reached = lines.filter((l) => l.of === 0 && l.to === 1), lost = lines.filter((l) => l.of === 0 && l.to < 0), sent = lines.filter((l) => l.of === 1);
  assert.deepEqual([reached.length, lost.length, sent.length, lines.length], [12, 4, 4, 20]);
  for (const l of sent) assert.equal(l.along, -1);
  const out = [], inn = [];
  for (const line of lines) {
    assert.ok(strays(line, pair, axis) < 2e-3, `ψ strays by ${strays(line, pair, axis)} along a line`);
    // the directions kept with the vertices are of unit length and run the way the vertices do
    for (let k = 1; k < line.n - 1; k++) {
      const tx = line.p[4 * k + 2], ty = line.p[4 * k + 3];
      near(Math.hypot(tx, ty), 1, 1e-9, 'a direction\'s length');
      const dx = line.p[4 * k + 4] - line.p[4 * k - 4], dy = line.p[4 * k + 5] - line.p[4 * k - 3];
      assert.ok(tx * dx + ty * dy > 0, 'a direction runs the way the vertices do');
    }
  }
  for (const line of reached) {
    assert.equal(line.along, 1);
    assert.deepEqual(vertex(line, 0), [-1, 0], 'it begins on the plus');
    assert.deepEqual(vertex(line, line.n - 1), [1, 0], 'and ends on the minus');
    assert.ok(line.head > 2 && line.tail > 2, 'with a piece of each charge\'s own line at its ends');
    out.push(Math.atan2(line.p[5], line.p[4] + 1));
    const k = line.n - 2;
    inn.push(Math.atan2(line.p[4 * k + 1], line.p[4 * k] - 1));
  }
  // The picture is its own mirror image: a line that leaves at the angle a comes in at π − a.
  const mirrored = out.map((a) => Math.PI - a).map((a) => Math.atan2(Math.sin(a), Math.cos(a))).sort((p, q) => p - q);
  inn.sort((p, q) => p - q);
  // (To a degree or so: the last piece in is the minus's own straight line, which the true line there is only near.)
  inn.forEach((a, k) => near(a, mirrored[k], 0.02, `arrival ${k}`));
  // And what the minus sends back goes out on the side away from the plus, mirroring what was lost.
  for (const l of sent) assert.ok(l.p[4] > 1, 'sent from the far side of the minus');
});

test('two like charges at rest: their lines part, keep their flux, and none ends on a charge', () => {
  const axis = [0, 0, 1, 0];
  for (const sign of [1, -1]) {
    const two = [charge(rest(-1.5, 0), sign), charge(rest(1.5, 0), sign)];
    const lines = trace(two, 12);
    assert.equal(lines.length, 24);
    for (const line of lines) {
      assert.equal(line.to, -1);
      assert.equal(line.along, sign, 'a minus is drawn against the field, from the charge outward');
      const [x, y] = vertex(line, line.n - 1);
      assert.ok(x < BOX[0] || x > BOX[2] || y < BOX[1] || y > BOX[3], `a line stopped short, at (${x}, ${y})`);
      assert.ok(strays(line, two, axis) < 2e-3, `ψ strays by ${strays(line, two, axis)}`);
    }
  }
});

test('one charge on a twisting path: the lines followed step by step are the lines lines.js draws', () => {
  const c = charge(lissajous), p = [0, 0];
  const lines = trace([c], 12);
  assert.equal(lines.length, 12);
  let worst = 0;
  lines.forEach((line, k) => {
    // The same line from the formula.  Eight points to a sample: where the line runs
    // across the line of sight the points of neighbouring samples lie far apart on it.
    const a = (TWO_PI * (k + 0.5)) / 12, poly = [];
    for (let j = 8 * (c.hist.n - 1); j >= 0; j--) { c.lines.pointAt(Math.cos(a), Math.sin(a), c.hist.tFirst + (j * STEP) / 8, T, 1, p); poly.push(p[0], p[1]); }
    // every point of the line as drawn, between its vertices too
    const mine = drawn(line);
    for (let v = 0; v < mine.length; v += 2) {
      const x = mine[v], y = mine[v + 1];
      if (x < BOX[0] + 1 || x > BOX[2] - 1 || y < BOX[1] + 1 || y > BOX[3] - 1) continue;
      worst = Math.max(worst, apart(x, y, poly));
    }
  });
  assert.ok(worst < 5e-3, `a followed line, as drawn, is ${worst} from the true one`);
});

test('two charges swinging on one axis: every line followed keeps its flux', () => {
  // like charges 3 apart, up to 0.45 c, a third of a turn out of step
  const two = [charge(swing(0, -1.5, 0.5, 0.9)), charge(swing(0, 1.5, 0.5, 0.9, 2))], axis = [0, 0, 0, 1];
  const lines = trace(two, 12);
  assert.equal(lines.length, 24);
  let worst = 0;
  for (const line of lines) worst = Math.max(worst, strays(line, two, axis));
  assert.ok(worst < 5e-3, `ψ strays by ${worst} along a line`);
});

test('a plus between two minuses: every line has its own place in its own charge\'s fan, whatever the others do', () => {
  const three = [charge(rest(0, 0), 1), charge(rest(2, 0.5), -1), charge(rest(-1.5, -1.5), -1)];
  const count = 24, lines = trace(three, count), even = TWO_PI / count;
  const from = lines.filter((l) => l.of === 0);
  assert.equal(from.length, count, 'the plus draws all its lines');
  assert.deepEqual(from.map((l) => l.slot), Array.from({ length: count }, (x, k) => k));
  // the plus's fan is turned to the nearer minus, the one at (2, 0.5): its lines are evenly either side of that direction
  from.forEach((l) => { const a = Math.atan2(l.p[5], l.p[4]), want = Math.atan2(0.5, 2) + (l.slot + 0.5) * even; near(Math.atan2(Math.sin(a - want), Math.cos(a - want)), 0, 1e-9, `a line of the plus, in place ${l.slot}`); });
  for (const j of [1, 2]) {
    const came = from.filter((l) => l.to === j), own = lines.filter((l) => l.of === j);
    assert.ok(came.length >= 4 && came.length < count, `${came.length} lines of the plus reach minus ${j}`);
    assert.ok(own.length >= 4 && own.length < count, `${own.length} of minus ${j}'s own lines are drawn`);
    // what a minus has drawn at it: the plus's lines that reach it, and its own that come from far away; near enough its count
    assert.ok(Math.abs(came.length + own.length - count) <= 3, `minus ${j} has ${came.length} + ${own.length} lines for its ${count}`);
    for (const l of own) {
      assert.equal(l.along, -1);
      assert.equal(l.to, -1, 'a minus\'s line that is drawn does not end on a charge');
      // It leaves the charge in the direction of its place in the fan, which is turned to the plus
      // (the charge is at rest: no aberration, no precession).
      const [qx, qy] = three[j].hist.buf, a = Math.atan2(l.p[5] - qy, l.p[4] - qx), want = Math.atan2(-qy, -qx) + (l.slot + 0.5) * even;
      near(Math.atan2(Math.sin(a - want), Math.cos(a - want)), 0, 1e-9, `a line of minus ${j}, in place ${l.slot}`);
    }
  }
  // Take a minus away: the plus's lines move (the field has changed), but each is still in its place at the plus,
  // and the other minus's own lines are still in theirs.
  const two = trace(three.slice(0, 2), count);
  two.filter((l) => l.of === 0).forEach((l, k) => {
    assert.equal(l.slot, k);
    near(l.p[4], from[k].p[4], 1e-12, 'a line of the plus sets out as it did'); near(l.p[5], from[k].p[5], 1e-12, 'a line of the plus sets out as it did');
  });
});

test('a grid of the field stands in for the field: the same lines to a hundredth of a unit', () => {
  const two = [charge(swing(-1.5, 0, 0.5, 0.8)), charge(swing(1.5, 0, 0.5, 0.8))], field = exact(two);
  // the grid a graphics card would hand back: 32-bit numbers, 0.05 apart, four to a point
  const dx = 0.05, x0 = -16, y0 = -10, nx = 641, ny = 401, data = new Float32Array(4 * nx * ny), e = [0, 0];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { field(x0 + i * dx, y0 + j * dx, e); data[4 * (j * nx + i)] = e[0]; data[4 * (j * nx + i) + 1] = e[1]; }
  const look = gridField({ data, nx, ny, x0, y0, dx }, two, 1, T);
  // at a point of the grid, the number kept there; between points, near enough; off the grid, the exact sum;
  // and for use by a charge, where a grid cannot say, the exact sum beside it
  const a = [0, 0], b = [0, 0];
  look(x0 + 100 * dx, y0 + 300 * dx, a);
  assert.deepEqual(a, [data[4 * (300 * nx + 100)], data[4 * (300 * nx + 100) + 1]]);
  for (const [x, y] of [[3.33, 1.27], [-6.02, -4.4], [0.011, 5.5], [9.9, -7.03]]) {
    look(x, y, a); field(x, y, b);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01 * Math.hypot(b[0], b[1]), `between points at (${x}, ${y}): ${a} vs ${b}`);
  }
  for (const [x, y] of [[30, 2], [0, -11]]) {
    look(x, y, a); field(x, y, b);
    assert.deepEqual(a, b, `off the grid, the exact sum at (${x}, ${y})`);
  }
  assert.equal(look.near, 0.25, 'four cells of 0.05 are less than the least it is');
  look.exact(-1.4, -0.2, a); field(-1.4, -0.2, b);
  assert.deepEqual(a, b, 'the exact sum, kept beside it');
  const coarse = trace(two, 16, look), fine = trace(two, 16);
  assert.equal(coarse.length, fine.length);
  const off = coarse.map((line, k) => {
    const poly = drawn(fine[k]);
    let worst = 0;
    for (let v = 0; v < line.n; v++) {
      const [x, y] = vertex(line, v);
      if (x < BOX[0] + 1 || x > BOX[2] - 1 || y < BOX[1] + 1 || y > BOX[3] - 1) continue;
      worst = Math.max(worst, apart(x, y, poly));
    }
    return worst;
  }).sort((p, q) => p - q);
  assert.ok(off[off.length - 1] < 0.02 && off[off.length >> 1] < 0.01, `lines through the grid are off by ${off[off.length >> 1]} (the middle one) to ${off[off.length - 1]} (the worst)`);
});
