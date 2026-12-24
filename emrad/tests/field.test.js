// The field against what is known in closed form.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory } from '../js/physics/trajectory.js';
import { retardedTime } from '../js/physics/retarded.js';
import { fieldLW, fieldIntegral, fieldSum, fieldIntegralSum, radiatedPower, EVX, EVY, ERX, ERY, BV, BR, TRET, DIST } from '../js/physics/field.js';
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
  const beta = 1.5, hstep = 1 / 512;
  const hist = fillHistory(new History(24000, hstep), uniform(beta, 0), -45, 0);
  const e = new Float64Array(3);
  // Inside the cone E = −2(β² − 1) R / s³, s² = x² − (β² − 1) y²: toward the charge.
  // The integral gives that field smoothed, so the misfit falls fourfold when the bell is
  // halved, and to little.
  const inside = [[-4, 0.5], [-4, 1.5], [-3, 0], [-5, 2.5], [-2, 0.8], [-6, -3]];
  const misfit = (sigma) => Math.max(...inside.map(([x, y]) => {
    const s2 = x * x - (beta * beta - 1) * y * y;
    assert.ok(s2 > 0);
    const k = -2 * (beta * beta - 1) / Math.pow(s2, 1.5);
    fieldIntegral(hist, 1, x, y, 0, sigma, e);
    return Math.hypot(e[0] - k * x, e[1] - k * y) / (Math.abs(k) * Math.hypot(x, y));
  }));
  const wide = misfit(0.06), narrow = misfit(0.03);
  assert.ok(narrow < wide / 3, `not falling fourfold: ${wide}, ${narrow}`);
  assert.ok(narrow < 5e-3, `misfit inside the cone: ${narrow}`);
  // Outside, nothing at all: the bell has an end, and the cone is farther off than that.
  for (const [x, y] of [[1, 0.5], [3, 0], [-2, 4], [-1, 2], [0, 3], [-4, 5]]) {
    fieldIntegral(hist, 1, x, y, 0, 0.03, e);
    assert.equal(Math.hypot(e[0], e[1]), 0, `outside the cone at (${x}, ${y})`);
  }
});

test('the history integral skips what cannot matter and loses nothing by it', () => {
  // The same sum taken the slow way, every sample, against the one that skips blocks.
  const hist = fillHistory(new History(4096, 1 / 64), lissajous, 0, 60);
  const cm = 1 / 1.33, sigma = 0.12, t = hist.tLast, w = Math.sqrt(11) * sigma;
  const e = new Float64Array(3);
  for (const [px, py] of [[0.2, 0.1], [3, 1], [-7, 4], [12, -9], [0.56, 0.31]]) {
    let ex = 0, ey = 0, bz = 0;
    for (let j = 0; j < hist.n; j++) {
      const o = hist.slotOf(j) * 6, b = hist.buf;
      const rx = px - b[o], ry = py - b[o + 1], R = Math.hypot(rx, ry);
      const q = (t - hist.timeOf(j) - R / cm) / w, p = 1 - q * q;
      if (p <= 0) continue;
      const g = p ** 4, gp = -8 * q * p ** 3 / w;
      const nx = rx / R, ny = ry / R, bx = b[o + 2] / cm, by = b[o + 3] / cm;
      ex += g * nx / (R * R) + gp * (nx - bx) / (cm * R);
      ey += g * ny / (R * R) + gp * (ny - by) / (cm * R);
      bz += (g / (R * R) + gp / (cm * R)) * (bx * ny - by * nx);
    }
    const norm = cm * cm * hist.h * 315 / (256 * w);
    fieldIntegral(hist, cm, px, py, t, sigma, e);
    // (the point 0.2, 0.1 is nearer the charge than the bell is wide: there the function
    // also counts the charge carried on past the newest sample, which this sum does not)
    if (Math.hypot(px, py) < 1) continue;
    near(e[0], norm * ex, 1e-12 * Math.abs(norm * ex) + 1e-15, `Ex at (${px}, ${py})`);
    near(e[1], norm * ey, 1e-12 * Math.abs(norm * ey) + 1e-15, `Ey at (${px}, ${py})`);
    near(e[2], norm * bz, 1e-12 * Math.abs(norm * bz) + 1e-15, `B at (${px}, ${py})`);
  }
});

test('in a medium, below its light speed, the history integral is the exact field smoothed', () => {
  const cm = 1 / 1.15;
  const hist = fillHistory(new History(8192, 1 / 256), lissajous, 20, 50);
  const e = new Float64Array(3);
  let worst = 0;
  for (const [px, py] of [[3, 1], [-4, 2.5], [1.5, -5], [6, 6]]) {
    fieldLW(hist, cm, px, py, 50, out);
    fieldIntegral(hist, cm, px, py, 50, 0.03, e);
    const ex = out[EVX] + out[ERX], ey = out[EVY] + out[ERY], bz = out[BV] + out[BR];
    worst = Math.max(worst, Math.hypot(e[0] - ex, e[1] - ey) / Math.hypot(ex, ey), Math.abs(e[2] - bz) / Math.hypot(ex, ey));
  }
  assert.ok(worst < 0.03, `greatest misfit: ${worst}`);
});

test('Liénard\'s power: Larmor\'s at low speed, γ⁶ along the motion and γ⁴ across it', () => {
  near(radiatedPower(0, 0, 0.3, 0.4), (2 / 3) * 0.25, 1e-15, 'Larmor');
  const g = 1 / Math.sqrt(1 - 0.64);
  near(radiatedPower(0.8, 0, 1, 0), (2 / 3) * g ** 6, 1e-12, 'a along v');
  near(radiatedPower(0.8, 0, 0, 1), (2 / 3) * g ** 4, 1e-12, 'a across v');
  // In a medium a slow charge radiates n times as much; a charge faster than its light has no such number.
  near(radiatedPower(0, 0, 0.3, 0.4, 1 / 1.5), 1.5 * (2 / 3) * 0.25, 1e-15, 'Larmor in glass');
  assert.ok(Number.isNaN(radiatedPower(0.8, 0, 0, 1, 1 / 1.5)));
});

test('several charges: the field is the sum of each one\'s, with its sign', () => {
  const a = fillHistory(new History(2048, H), lissajous, 0, 40);
  const b = fillHistory(new History(2048, H), uniform(0.3, -0.2), 0, 40);
  const c = fillHistory(new History(2048, H), (t, s) => { s.fill(0); s[0] = -2; s[1] = 1; return s; }, 0, 40);
  const charges = [{ hist: a, sign: 1 }, { hist: b, sign: -1 }, { hist: c, sign: -1 }];
  const sum = new Float64Array(4), e = new Float64Array(3);
  for (const [px, py] of [[3, 1], [-4, 2.5], [1.5, -5], [20, 14]]) {
    let ex = 0, ey = 0, bz = 0, br = 0;
    for (const { hist, sign } of charges) {
      fieldLW(hist, 1, px, py, 40, out);
      ex += sign * (out[EVX] + out[ERX]); ey += sign * (out[EVY] + out[ERY]); bz += sign * (out[BV] + out[BR]); br += sign * out[BR];
    }
    fieldSum(charges, 1, px, py, 40, sum);
    assert.deepEqual([...sum], [ex, ey, bz, br], `at (${px}, ${py})`);
    // and the history integral's sum likewise
    let ix = 0, iy = 0, ib = 0;
    for (const { hist, sign } of charges) { fieldIntegral(hist, 1 / 1.2, px, py, 40, 0.1, e); ix += sign * e[0]; iy += sign * e[1]; ib += sign * e[2]; }
    fieldIntegralSum(charges, 1 / 1.2, px, py, 40, 0.1, e);
    assert.deepEqual([...e], [ix, iy, ib], `the integral at (${px}, ${py})`);
  }
});

test('a plus and a minus at rest: a dipole\'s field, and nothing at all when they are in one place', () => {
  const rest = (x, y) => fillHistory(new History(64, H), (t, s) => { s.fill(0); s[0] = x; s[1] = y; return s; }, 0, 1);
  const sum = new Float64Array(4);
  // + at (−1, 0), − at (1, 0).  On the line midway between them the field is along x: 2/(1 + y²)^(3/2).
  const pair = [{ hist: rest(-1, 0), sign: 1 }, { hist: rest(1, 0), sign: -1 }];
  for (const y of [0, 0.5, 2, 7]) {
    fieldSum(pair, 1, 0, y, 1, sum);
    near(sum[0], 2 / (1 + y * y) ** 1.5, 1e-14, `Ex at (0, ${y})`);
    near(sum[1], 0, 1e-15, `Ey at (0, ${y})`);
    near(sum[2], 0, 1e-15, 'no B');
  }
  // Far off along the axis it falls as the cube of the distance: 2p/r³ with p = 2.
  fieldSum(pair, 1, 200, 0, 1, sum);
  near(sum[0] * 200 ** 3, -4, 1e-3, 'on the axis, far away');
  // In one place the two cancel to the last figure: there is no field.
  const none = [{ hist: rest(0.3, -0.7), sign: 1 }, { hist: rest(0.3, -0.7), sign: -1 }];
  for (const [px, py] of [[0.4, -0.7], [3, 2], [-40, 9]]) {
    fieldSum(none, 1, px, py, 1, sum);
    assert.deepEqual([...sum], [0, 0, 0, 0]);
  }
});
