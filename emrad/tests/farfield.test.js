// What a group of charges sends far away, against what is known in closed form.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory, STEP } from '../js/physics/trajectory.js';
import { radiatedPower } from '../js/physics/field.js';
import { sentAt, abreast, farField, pattern, powers, Running } from '../js/physics/farfield.js';
import { lissajous } from './paths.js';

const T = 60;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);
const charge = (state, sign = 1, t1 = T) => ({ hist: fillHistory(new History(4096, STEP), state, t1 - 4095 * STEP, t1), sign });
/** Swinging along y about (x, mid): y = mid + amp sin(om t + phase). */
const swing = (x, mid, amp, om, phase = 0) => (t, s) => {
  const a = om * t + phase;
  s[0] = x; s[1] = mid + amp * Math.sin(a); s[2] = 0; s[3] = amp * om * Math.cos(a); s[4] = 0; s[5] = -amp * om * om * Math.sin(a);
  return s;
};
/** Round a circle of radius R at the speed v, from the angle a0. */
const round = (R, v, a0 = 0) => (t, s) => {
  const a = a0 + (v / R) * t, c = Math.cos(a), sn = Math.sin(a);
  s[0] = R * c; s[1] = R * sn; s[2] = -v * sn; s[3] = v * c; s[4] = (-v * v / R) * c; s[5] = (-v * v / R) * sn;
  return s;
};

test('the moment a charge sent what travels abreast of the rest satisfies its equation', () => {
  const { hist } = charge(lissajous), s = new Float64Array(6);
  for (const cm of [1, 1 / 1.15]) {
    for (const [nx, ny, u] of [[1, 0, 50], [0.6, -0.8, 41.3], [-0.28, 0.96, 55.5], [0.3, 0.2, 47]]) {
      const tp = sentAt(hist, cm, nx, ny, 0.2, -0.1, u, s);
      near(tp - (nx * (s[0] - 0.2) + ny * (s[1] + 0.1)) / cm, u, 1e-12, `cm ${cm}, towards (${nx}, ${ny})`);
    }
  }
});

test('one slow charge: sin² about the line of its swing, and Larmor\'s power', () => {
  // amplitude 0.001, ω = 1: a thousandth of the speed of light.  (At a hundredth the pattern of a
  // moment is already 6% lopsided, forward of the charge: κ to the sixth power.)
  const c = [charge(swing(0, 0, 0.001, 1))], f = new Float64Array(72), out = new Float64Array(4);
  const max = pattern(c, 1, T, f);
  // the swing is along y: the angle from it is 90° − i·5°
  for (let i = 0; i < 72; i++) near(f[i] / max, Math.cos((2 * Math.PI * i) / 72) ** 2, 0.03, `at ${5 * i}°`);
  // out of the plane the wave is as strong as across the swing in it: sin² of the angle from the swing, whichever way
  const { mid, u } = abreast(c, 1, T);
  near(farField(c, 1, 0, 0, 1, mid, u, out) / max, 1, 0.03, 'straight up out of the plane');
  near(farField(c, 1, 0, 0.6, 0.8, mid, u, out) / max, 0.64, 0.03, 'at 53° from the swing, out of the plane');
  // the whole: (2/3) a², with the acceleration of the moment it was sent
  const a = 0.001 * Math.sin(u), p = powers(c, 1, T);
  near(p.all, (2 / 3) * a * a, 0.03 * (2 / 3) * a * a, 'Larmor');
  near(p.each, p.all, 1e-15, 'one charge alone is all there is');
  // in a medium a slow charge radiates n times as much (field.js)
  const m = powers(c, 1 / 1.5, T), am = 0.001 * Math.sin(abreast(c, 1 / 1.5, T).u);
  near(m.all, 1.5 * (2 / 3) * am * am, 0.03 * am * am, 'Larmor in glass');
});

test('one fast charge on a circle: over a turn, what arrives far away is what Liénard\'s formula says leaves', () => {
  // 0.6 c on a circle of radius 1.5: Liénard's power is the same at every moment.  What a far
  // observer receives is not, moment by moment; over a turn it is.
  const R = 1.5, v = 0.6, period = (2 * Math.PI * R) / v;
  const c = [charge(round(R, v))], lienard = radiatedPower(0, v, -v * v / R, 0);
  let sum = 0, low = Infinity, high = 0;
  const N = 40;
  for (let k = 0; k < N; k++) { const p = powers(c, 1, T - (k * period) / N).all; sum += p; low = Math.min(low, p); high = Math.max(high, p); }
  near(sum / N, lienard, 0.005 * lienard, 'the average over a turn');
  // (a circle looks the same from every moment of the turn: here the far observers' total is steady too, to the rule's accuracy)
  assert.ok(high - low < 0.01 * lienard, `it swings by ${(high - low) / lienard} of itself over the turn`);
  // Reckoned from the charge itself, the far sphere moves with it, and the sum is of something else.
  const o = c[0].hist.slotOf(c[0].hist.n - 1) * 6, own = powers(c, 1, T, [c[0].hist.buf[o], c[0].hist.buf[o + 1]]).all;
  assert.ok(Math.abs(own - lienard) > 0.05 * lienard, 'the middle must be a fixed one');
});

test('Hertz\'s pair sends twice what its two charges would alone; two like charges swinging together too', () => {
  // ±1 swinging against each other along y, slowly: the moment 2qy, the wave of each doubled
  const pair = [charge(swing(0, 0, 0.01, 1), 1), charge(swing(0, 0, -0.01, 1), -1)];
  const p = powers(pair, 1, T), a = 0.01 * Math.sin(abreast(pair, 1, T).u);
  near(p.each, 2 * (2 / 3) * a * a, 0.03 * a * a, 'each alone, added up: two Larmors');
  near(p.all / p.each, 2, 0.01, 'together: twice that');
  // The same two with one sign, swinging against each other: nothing, to the order of their size over the wavelength.
  const like = [charge(swing(0, 0, 0.01, 1), 1), charge(swing(0, 0, -0.01, 1), 1)];
  const q = powers(like, 1, T);
  assert.ok(q.all < 1e-3 * q.each, `two like charges swinging against each other send ${q.all / q.each} of what they would alone`);
});

test('two sources in step, a wavelength and a half apart: nothing where their waves are half a wave out', () => {
  // along y, 3 apart, ω = π: the wavelength is 2, so they are a wavelength and a half apart
  const d = 3, om = Math.PI, two = [charge(swing(0, -d / 2, 0.002, om)), charge(swing(0, d / 2, 0.002, om))];
  const f = new Float64Array(720), max = pattern(two, 1, T, f);
  // the angle from the row is Θ; nulls where (kd/2) cos Θ is an odd number of quarter turns: cos Θ = 1/3 and 1
  const at = (cosT) => f[Math.round((720 * (Math.PI / 2 - Math.acos(cosT))) / (2 * Math.PI) + 720) % 720] / max;
  assert.ok(at(1 / 3) < 2e-3, `at cos Θ = 1/3: ${at(1 / 3)}`);
  // and in step again a whole wave out: cos Θ = 2/3, less only by sin²Θ = 5/9
  near(at(2 / 3), 5 / 9, 0.02, 'the side lobe at cos Θ = 2/3');
  near(at(0), 1, 1e-9, 'the strongest is straight across the row');
  // Together, at one moment, anything from nothing to twice what they would send alone: it swings with the wave.
  // Over a period: 1 + 3 (sin a − a cos a)/a³ with a = kd = 3π, which is 1 + 1/(3π²): some directions gain, some lose.
  const run = new Running(2), period = 2;
  let low = Infinity, high = 0;
  for (let k = 40; k >= 0; k--) {
    const p = powers(two, 1, T - (k * period) / 40);
    if (k < 40) run.add(T - (k * period) / 40, [p.all, p.each]);
    low = Math.min(low, p.all / p.each); high = Math.max(high, p.all / p.each);
  }
  assert.ok(low < 0.1 && high > 1.9, `moment by moment the ratio runs from ${low} to ${high}`);
  const [all, each] = run.mean(period);
  near(all / each, 1 + 1 / (3 * Math.PI ** 2), 0.005, 'averaged over a period');
});

test('two charges across a circle: alike they all but cancel, unlike they are a dipole and send twice their sum', () => {
  const v = 0.02;
  const like = [charge(round(1, v), 1), charge(round(1, v, Math.PI), 1)], unlike = [charge(round(1, v), 1), charge(round(1, v, Math.PI), -1)];
  const a = powers(like, 1, T), b = powers(unlike, 1, T);
  near(a.each, 2 * radiatedPower(0, v, -v * v, 0), 0.01 * a.each, 'each alone: Liénard\'s power, twice');
  near(b.each, a.each, 1e-12 * a.each, 'the same whatever their signs');
  near(b.all / b.each, 2, 0.01, 'unlike');
  assert.ok(a.all / a.each < 0.01, `alike: ${a.all / a.each} of their sum`);
});

test('the 256 directions of the page\'s rule give the power of a fast, turning dipole to a hundredth', () => {
  // two unlike charges across a circle at 0.6 c: a beam that sweeps round, as hard a case as the page meets
  const v = 0.6, c = [charge(round(1.5, v), 1), charge(round(1.5, v, Math.PI), -1)], out = new Float64Array(4);
  const { mid, u } = abreast(c, 1, T);
  let all = 0, each = 0;
  const NZ = 200, NA = 400;
  for (let i = 0; i < NZ; i++) {
    const z = (i + 0.5) / NZ, rho = Math.sqrt(1 - z * z);
    for (let j = 0; j < NA; j++) { const a = (2 * Math.PI * (j + 0.5)) / NA; all += farField(c, 1, rho * Math.cos(a), rho * Math.sin(a), z, mid, u, out); each += out[3]; }
  }
  const front = (2 / (4 * Math.PI)) * (1 / NZ) * ((2 * Math.PI) / NA), p = powers(c, 1, T);
  near(p.all, front * all, 0.01 * front * all, 'together');
  near(p.each, front * each, 0.01 * front * each, 'each alone');
});

test('a running average: over the stretch asked for, and the newest alone if none is', () => {
  const run = new Running(2);
  assert.deepEqual([...run.mean(1)], [0, 0], 'nothing kept yet');
  for (let i = 0; i <= 20; i++) run.add(i * 0.1, [i, 2 * i]);
  assert.deepEqual([...run.mean(0)], [20, 40], 'the newest');
  // the last half unit: the values at 1.6, 1.7, 1.8, 1.9, 2.0
  const m = run.mean(0.45);
  near(m[0], 18, 1e-12, 'the mean of 16 to 20'); near(m[1], 36, 1e-12, 'and of their doubles');
  run.add(2.0, [99, 99]);
  assert.deepEqual([...run.mean(0)], [20, 40], 'the same moment twice is one moment');
  run.add(0.5, [7, 7]);
  assert.deepEqual([...run.mean(5)], [7, 7], 'time gone back is another run');
});
