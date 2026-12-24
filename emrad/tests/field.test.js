// The field against what is known in closed form.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory } from '../js/physics/trajectory.js';
import { retardedTime } from '../js/physics/retarded.js';
import { fieldLW, fieldIntegral, radiatedPower, EVX, EVY, ERX, ERY, BV, BR, TRET, DIST } from '../js/physics/field.js';
import { lissajous, uniform } from './paths.js';

const H = 1 / 32;
const out = new Float64Array(9);
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (tolerance ${tol})`);


test('a charge at rest has Coulomb\'s field, arriving late by the distance', () => {
  const hist = fillHistory(new History(64, H), (t, s) => { s.fill(0); s[0] = 1; s[1] = -2; return s; }, 0, 1);
  fieldLW(hist, 1, 4, 2, 1, out);
  near(out[DIST], 5, 1e-12, 'distance');
  near(out[TRET], 1 - 5, 1e-12, 'retarded time');
  near(out[EVX], (3 / 5) / 25, 1e-14, 'Ex');
  near(out[EVY], (4 / 5) / 25, 1e-14, 'Ey');
  near(out[ERX], 0, 1e-15, 'no radiation');
  near(out[BV], 0, 1e-15, 'no B');
});

test('the retarded time satisfies its equation, inside the history and before it', () => {
  const hist = fillHistory(new History(2048, H), lissajous, 0, 40);
  const s = new Float64Array(6);
  for (const [px, py] of [[0.3, 0.1], [3, -2], [-7, 5], [20, 1], [60, -45]]) {
    const tp = retardedTime(hist, 1, px, py, 40, s);
    near(40 - tp, Math.hypot(px - s[0], py - s[1]), 1e-10, `light time to (${px}, ${py})`);
  }
  // In glass the signal is slower and so left earlier.
  const slow = fillHistory(new History(2048, H), uniform(0.3, 0.1), 0, 40);
  const tp = retardedTime(slow, 1 / 1.5, 5, 3, 40, s);
  near((40 - tp) / 1.5, Math.hypot(5 - s[0], 3 - s[1]), 1e-10, 'light time in glass');
});

// A charge in uniform motion: the field points from where the charge is NOW and is
// squeezed toward the plane across the motion,
//     E = (1 − β²) R̂ / ( R² (1 − β² sin²θ)^{3/2} ),   θ between R and v.
function uniformField(px, py, x, y, bx, by, cm = 1) {
  const rx = px - x, ry = py - y, R2 = rx * rx + ry * ry;
  const b2 = (bx * bx + by * by) / (cm * cm);
  const cross = (rx * by - ry * bx) / cm;            // R β sinθ
  const f = cm * cm * (1 - b2) / Math.pow(R2 - cross * cross, 1.5);
  return [f * rx, f * ry];
}

test('uniform motion: the squeezed field, pointing from the present position', () => {
  for (const [vx, vy] of [[0.5, 0], [0.9, 0], [0.99, 0], [-0.6, 0.7]]) {
    const hist = fillHistory(new History(512, H), uniform(vx, vy), 0, 10);
    for (const [px, py] of [[vx * 10 + 2, vy * 10 + 1], [vx * 10 - 3, vy * 10 + 0.5], [vx * 10, vy * 10 - 4], [vx * 10 + 30, vy * 10 + 2]]) {
      fieldLW(hist, 1, px, py, 10, out);
      const [ex, ey] = uniformField(px, py, vx * 10, vy * 10, vx, vy);
      const scale = Math.hypot(ex, ey);
      near(out[EVX], ex, 1e-9 * scale, `Ex at v = (${vx}, ${vy})`);
      near(out[EVY], ey, 1e-9 * scale, `Ey at v = (${vx}, ${vy})`);
      near(out[ERX], 0, 1e-9 * scale, 'no radiation without acceleration');
      // B = v × E
      near(out[BV], vx * ey - vy * ex, 1e-9 * scale, 'B');
    }
  }
});

test('uniform motion in a medium below its light speed: the same with c/n for c, and 1/n² in front', () => {
  const n = 1.5, cm = 1 / n, vx = 0.5;                 // 0.75 of the light speed in the glass
  const hist = fillHistory(new History(512, H), uniform(vx, 0), 0, 10);
  for (const [px, py] of [[6, 1], [3, -2], [5, 4]]) {
    fieldLW(hist, cm, px, py, 10, out);
    const [ex, ey] = uniformField(px, py, 5, 0, vx, 0, cm);
    near(out[EVX], ex, 1e-9, 'Ex');
    near(out[EVY], ey, 1e-9, 'Ey');
  }
});

test('a slow oscillating charge radiates as a dipole: E = −a⊥/R far away', () => {
  // y = A sin ωt with a greatest speed of 0.01: wavelength 2π/ω = 6.28, and R = 40 is far.
  const A = 0.01, om = 1;
  const hist = fillHistory(new History(4096, H), (t, s) => {
    s[0] = 0; s[1] = A * Math.sin(om * t); s[2] = 0; s[3] = A * om * Math.cos(om * t);
    s[4] = 0; s[5] = -A * om * om * Math.sin(om * t); return s;
  }, 0, 100);
  const t = 100, R = 40;
  for (const deg of [0, 30, 60, 90]) {
    const th = deg * Math.PI / 180;                    // from the x axis; the charge moves along y
    const px = R * Math.cos(th), py = R * Math.sin(th);
    fieldLW(hist, 1, px, py, t, out);
    const ay = -A * om * om * Math.sin(om * out[TRET]);
    // a⊥ is the part of a across the line of sight: ay cosθ along the direction (−sinθ, cosθ)
    const want = -ay * Math.cos(th) / R;
    const got = -out[ERX] * Math.sin(th) + out[ERY] * Math.cos(th);
    near(got, want, 0.03 * A / R + 1e-9, `transverse E at ${deg}°`);
    // The radiation is across the line of sight from where the charge WAS, which is off
    // the line from the origin by no more than A/R; and its B is as large as its E.
    near(out[ERX] * Math.cos(th) + out[ERY] * Math.sin(th), 0, (A / R) * Math.hypot(out[ERX], out[ERY]) + 1e-18, 'radial part');
    near(Math.abs(out[BR]), Math.hypot(out[ERX], out[ERY]), 1e-15, '|B| = |E|');
  }
});

test('the history integral tends to the exact field as its bell narrows', () => {
  const hist = fillHistory(new History(4096, 1 / 256), lissajous, 20, 36);
  const pts = [[3, 1], [-4, 2.5], [1.5, -5], [6, 6], [-2, -2]];
  let last = Infinity;
  const e = new Float64Array(3);
  for (const sigma of [0.08, 0.04, 0.02]) {
    let worst = 0;
    for (const [px, py] of pts) {
      fieldLW(hist, 1, px, py, 36, out);
      fieldIntegral(hist, 1, px, py, 36, sigma, e);
      const ex = out[EVX] + out[ERX], ey = out[EVY] + out[ERY], bz = out[BV] + out[BR];
      const scale = Math.hypot(ex, ey);
      worst = Math.max(worst, Math.hypot(e[0] - ex, e[1] - ey) / scale, Math.abs(e[2] - bz) / scale);
    }
    assert.ok(worst < last / 3, `error at sigma ${sigma} is ${worst}, was ${last}: should fall about fourfold`);
    last = worst;
  }
  assert.ok(last < 0.02, `error at the narrowest bell: ${last}`);
});

test('Cherenkov: faster than light in the medium, the known field inside the cone and none outside', () => {
  // Units of the medium here (cm = 1): the charge at 1.5 along x, at the origin at t = 0.
  const beta = 1.5, hstep = 1 / 512, sigma = 0.01;
  const hist = fillHistory(new History(24000, hstep), uniform(beta, 0), -45, 0);
  const e = new Float64Array(3);
  // Inside the cone E = −2(β² − 1) R / s³, s² = x² − (β² − 1) y²: toward the charge.
  for (const [x, y] of [[-4, 0.5], [-4, 1.5], [-3, 0], [-5, 2.5], [-2, 0.8], [-6, -3]]) {
    const s2 = x * x - (beta * beta - 1) * y * y;
    assert.ok(s2 > 0);
    const k = -2 * (beta * beta - 1) / Math.pow(s2, 1.5);
    fieldIntegral(hist, 1, x, y, 0, sigma, e);
    const scale = Math.abs(k) * Math.hypot(x, y);
    near(e[0], k * x, 2e-3 * scale, `Ex at (${x}, ${y})`);
    near(e[1], k * y, 2e-3 * scale, `Ey at (${x}, ${y})`);
  }
  for (const [x, y] of [[1, 0.5], [3, 0], [-2, 4], [-1, 2], [0, 3], [-4, 5]]) {
    fieldIntegral(hist, 1, x, y, 0, sigma, e);
    near(Math.hypot(e[0], e[1]), 0, 1e-12, `outside the cone at (${x}, ${y})`);
  }
});

test('Liénard\'s power: Larmor\'s at low speed, γ⁶ along the motion and γ⁴ across it', () => {
  near(radiatedPower(0, 0, 0.3, 0.4), (2 / 3) * 0.25, 1e-15, 'Larmor');
  const g = 1 / Math.sqrt(1 - 0.64);
  near(radiatedPower(0.8, 0, 1, 0), (2 / 3) * g ** 6, 1e-12, 'a along v');
  near(radiatedPower(0.8, 0, 0, 1), (2 / 3) * g ** 4, 1e-12, 'a across v');
});
