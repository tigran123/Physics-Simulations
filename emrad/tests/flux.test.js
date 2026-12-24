// The flux function of charges on one axis, against the exact field and what is known in closed form.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory, STEP } from '../js/physics/trajectory.js';
import { fieldSum } from '../js/physics/field.js';
import { FieldLines } from '../js/physics/lines.js';
import { flux, fluxStep, nearestLine } from '../js/physics/flux.js';

const T = 60;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);

/**
 * A charge on the axis through (ax, ay) along (ux, uy), at the distance d(t) along it:
 * `along` gives [d, its rate, the rate of that].  Its history, up to the time T.
 */
function onAxis(axis, along, sign = 1) {
  const [ax, ay, ux, uy] = axis;
  const hist = fillHistory(new History(4096, STEP), (t, s) => {
    const [d, v, a] = along(t);
    s[0] = ax + ux * d; s[1] = ay + uy * d; s[2] = ux * v; s[3] = uy * v; s[4] = ux * a; s[5] = uy * a;
    return s;
  }, T - 4095 * STEP, T);
  return { hist, sign };
}
const swing = (mid, amp, om, phase = 0) => (t) => [mid + amp * Math.sin(om * t + phase), amp * om * Math.cos(om * t + phase), -amp * om * om * Math.sin(om * t + phase)];
const glide = (at, v) => (t) => [at + v * (t - T), v, 0];
const rest = (at) => () => [at, 0, 0];

// A fixed series of numbers from 0 to 1, for the places looked at.
function series(seed = 12345) { let z = seed; return () => (z = (z * 1103515245 + 12345) % 2147483648) / 2147483648; }

test('the field is tangent to the curves ψ = constant, and ∇ψ is the field turned a quarter turn, times ρ n²', () => {
  for (const [axis, cm] of [[[0, 0, 1, 0], 1], [[0, 0, 0, 1], 1], [[0.7, -0.4, 0.6, 0.8], 1], [[0, 0, 0, 1], 1 / 1.3]]) {
    // three charges on the axis, each on a motion of its own (speeds up to 0.65 c, or 0.85 of the medium's light)
    const charges = [onAxis(axis, swing(-1, 0.5, 1.3), 1), onAxis(axis, swing(1, 0.4, 0.9, 1), -1), onAxis(axis, glide(3, 0.3), 1)];
    const [ax, ay, ux, uy] = axis, wx = -uy, wy = ux, e = new Float64Array(4), rnd = series(), d = 1e-4;
    let tangent = 0, slope = 0;
    for (let k = 0; k < 1500; k++) {
      // a point up to 12 along the axis and from 0.2 to 9 off it, either side
      const along = -12 + 24 * rnd(), off = (0.2 + 9 * rnd()) * (rnd() < 0.5 ? -1 : 1);
      const px = ax + ux * along + wx * off, py = ay + uy * along + wy * off;
      const gx = (flux(charges, axis, cm, px + d, py, T) - flux(charges, axis, cm, px - d, py, T)) / (2 * d);
      const gy = (flux(charges, axis, cm, px, py + d, T) - flux(charges, axis, cm, px, py - d, T)) / (2 * d);
      fieldSum(charges, cm, px, py, T, e);
      const E = Math.hypot(e[0], e[1]);
      tangent = Math.max(tangent, Math.abs(e[0] * gx + e[1] * gy) / (E * Math.hypot(gx, gy)));
      // ∇ψ = ρ n² (E_u ŵ − E_w û): û along the axis, ŵ across it, ρ the distance along ŵ
      const eu = e[0] * ux + e[1] * uy, ew = e[0] * wx + e[1] * wy, k2 = off / (cm * cm);
      slope = Math.max(slope, Math.hypot(gx - k2 * (eu * wx - ew * ux), gy - k2 * (eu * wy - ew * uy)) / (Math.abs(k2) * E));
    }
    // (The slope is taken by differences over 2·10⁻⁴, which is good to about a millionth
    // where the field is smooth and a little less where a fast charge has sharpened it.)
    assert.ok(tangent < 1e-5, `axis ${axis}, cm ${cm}: the cosine of the angle between E and ∇ψ is ${tangent}`);
    assert.ok(slope < 1e-5, `axis ${axis}, cm ${cm}: ∇ψ against the field turned, by ${slope} of it`);
  }
});

test('one charge on a line: each line that lines.js draws is a curve of constant ψ, at 1 − cos of its angle to the axis', () => {
  for (const cm of [1, 1 / 1.2]) {
    // a hard swing along x: up to 0.8 c, which in the medium is 0.96 of its light
    const c = onAxis([0, 0, 1, 0], swing(0, 1, 0.8)), lines = new FieldLines(c.hist);
    lines.seed(cm);
    assert.ok(lines.valid);
    const count = 12, fan = FieldLines.fan(count), p = [0, 0];
    let worst = 0;
    for (let k = 0; k < count; k++) {
      for (let j = 200; j < c.hist.n - 20; j += 97) {
        lines.point(fan[2 * k], fan[2 * k + 1], j, T, cm, p);
        worst = Math.max(worst, Math.abs(flux([c], [0, 0, 1, 0], cm, p[0], p[1], T) - (1 - fan[2 * k])));
      }
    }
    assert.ok(worst < 1e-9, `cm ${cm}: ψ along a drawn line strays by ${worst}`);
  }
});

test('a plus and a minus at rest: ψ = cos θ₋ − cos θ₊; and far from a small dipole, p sin²θ / r', () => {
  const axis = [0, 0, 0, 1], pair = [onAxis(axis, rest(1), 1), onAxis(axis, rest(-1), -1)];
  for (const [x, y] of [[2, 0.5], [-3, 4], [0.3, -2], [5, 0]]) {
    const plus = (y - 1) / Math.hypot(x, y - 1), minus = (y + 1) / Math.hypot(x, y + 1);
    near(flux(pair, axis, 1, x, y, T), minus - plus, 1e-12, `at (${x}, ${y})`);
  }
  // On the axis beyond either charge both cones are shut, or both open: no flux through a point.
  near(flux(pair, axis, 1, 0, 7, T), 0, 1e-12, 'on the axis above');
  near(flux(pair, axis, 1, 0, -7, T), 0, 1e-12, 'on the axis below');
  // Between them the disc is crossed by every line there is: the whole charge, 2.
  near(flux(pair, axis, 1, 1e-9, 0, T), 2, 1e-8, 'between the two');
  const small = [onAxis(axis, rest(0.005), 1), onAxis(axis, rest(-0.005), -1)];
  for (const [r, th] of [[3, 0.4], [8, 1.2], [5, Math.PI / 2]]) {
    near(flux(small, axis, 1, r * Math.sin(th), r * Math.cos(th), T), (0.01 * Math.sin(th) ** 2) / r, 1e-7, `a dipole of moment 0.01 at r = ${r}`);
  }
});

test('Hertz\'s dipole: for a small slow one ψ is Hertz\'s own formula, sin²θ [p(t − r)/r + ṗ(t − r)]', () => {
  // ±1 at ±A sin ωt: the moment is p = 2A sin ωt.  A = 0.005 and ω = 2: a hundredth of light speed.
  const axis = [0, 0, 0, 1], A = 0.005, om = 2;
  const dipole = [onAxis(axis, swing(0, A, om), 1), onAxis(axis, swing(0, -A, om), -1)];
  let worst = 0;
  for (const r of [0.5, 1.3, 2.9, 4.4, 7, 11.5]) {
    for (const th of [0.3, 0.9, Math.PI / 2, 2.2]) {
      const p = 2 * A * Math.sin(om * (T - r)), pd = 2 * A * om * Math.cos(om * (T - r));
      const hertz = Math.sin(th) ** 2 * (p / r + pd);
      worst = Math.max(worst, Math.abs(flux(dipole, axis, 1, r * Math.sin(th), r * Math.cos(th), T) - hertz));
    }
  }
  // what it has to be told against: the far field's ψ, 2Aω = 0.02; the misfit is of the order of v/c = 0.01 of that
  assert.ok(worst < 0.02 * 0.02, `greatest misfit ${worst}`);
});

test('ahead of all the charges ψ is nothing, behind them twice their whole charge, however they move', () => {
  const axis = [0.7, -0.4, 0.6, 0.8];
  const charges = [onAxis(axis, swing(-1, 0.5, 1.3), 1), onAxis(axis, swing(1, 0.4, 0.9, 1), -1), onAxis(axis, glide(3, 0.3), 1)];
  near(flux(charges, axis, 1, 0.7 + 0.6 * 40, -0.4 + 0.8 * 40, T), 0, 1e-12, 'far ahead on the axis');
  near(flux(charges, axis, 1, 0.7 - 0.6 * 40, -0.4 - 0.8 * 40, T), 2, 1e-12, 'far behind: charges +1, −1, +1');
});

test('lines at equal steps of ψ: a charge sends as many as it is asked for, and between neighbours the same flux', () => {
  assert.equal(fluxStep(24), 4 / 24);
  const off = { d: 0 };
  assert.equal(nearestLine(0.5 * fluxStep(24), fluxStep(24), off), 0);
  near(off.d, 0, 1e-15, 'on the line itself');
  assert.equal(nearestLine(2.49 * fluxStep(24), fluxStep(24), off), 2);
  near(off.d, -0.01 * fluxStep(24), 1e-12, 'a hundredth of a step short of line 2');
  assert.equal(nearestLine(-0.4 * fluxStep(24), fluxStep(24)), -1);
  // Round a charge at rest, count the lines a circle crosses.
  const axis = [0, 0, 0, 1], one = [onAxis(axis, rest(0), 1)];
  for (const count of [8, 24, 64]) {
    const step = fluxStep(count);
    let crossings = 0, last = null;
    for (let i = 0; i <= 7200; i++) {
      const a = (2 * Math.PI * i) / 7200;
      const side = Math.floor(flux(one, axis, 1, 3 * Math.sin(a), 3 * Math.cos(a), T) / step - 0.5);
      if (last !== null && side !== last) crossings++;
      last = side;
    }
    assert.equal(crossings, count, `${count} lines asked for`);
  }
});
