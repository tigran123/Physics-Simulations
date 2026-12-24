// The water of the pond, against what is known in closed form about waves on water.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FFT, FFT2 } from '../js/physics/fft.js';
import { WATER, SQUARES, omega2, phaseSpeed, groupSpeed, decayRate, slowestWave, waterSeconds, regime, propagator, Pond } from '../js/physics/water.js';

const close = (a, b, rel, what) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${what}: ${a} against ${b}`);
const { g, sigma, rho, nu } = WATER;
const DEEP = 1000;

/** A reproducible supply of numbers between −1 and 1. */
function noise(seed = 1) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; };
}

/**
 * The wavelength, between lo and hi, that is strongest in a profile sampled every dx:
 * the place of the greatest Fourier component, the profile's ends tapered.
 */
function strongest(seg, dx, lo, hi) {
  const N = seg.length, mean = seg.reduce((a, b) => a + b) / N;
  let best = 0, at = 0;
  for (let L = lo; L < hi; L *= 1.004) {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) {
      const w = Math.sin((Math.PI * (i + 0.5)) / N) ** 2 * (seg[i] - mean);
      re += w * Math.cos((2 * Math.PI * i * dx) / L); im += w * Math.sin((2 * Math.PI * i * dx) / L);
    }
    if (Math.hypot(re, im) > best) { best = Math.hypot(re, im); at = L; }
  }
  return at;
}

/** The greatest difference between two arrays, as a fraction of the greatest size in the second. */
function misfit(a, b) {
  let d = 0, big = 0;
  for (let i = 0; i < a.length; i++) { d = Math.max(d, Math.abs(a[i] - b[i])); big = Math.max(big, Math.abs(b[i])); }
  return d / big;
}

// --------------------------------------------------------------- the transform

test('a transform and its inverse give back what they were given', () => {
  const n = 64, f = new FFT(n), r = noise(7);
  const re = Float64Array.from({ length: n }, r), im = Float64Array.from({ length: n }, r);
  const re0 = re.slice(), im0 = im.slice();
  let before = 0; for (let i = 0; i < n; i++) before += re[i] ** 2 + im[i] ** 2;
  f.run(re, im);
  let after = 0; for (let i = 0; i < n; i++) after += re[i] ** 2 + im[i] ** 2;
  close(after, n * before, 1e-12, 'Parseval');
  f.run(re, im, true);
  for (let i = 0; i < n; i++) { assert.ok(Math.abs(re[i] - re0[i]) < 1e-13); assert.ok(Math.abs(im[i] - im0[i]) < 1e-13); }
  assert.throws(() => new FFT(48), /power of two/);
});

test('one wave is one component, in one dimension and in two', () => {
  const n = 32, f = new FFT(n);
  const re = Float64Array.from({ length: n }, (_, j) => Math.cos((2 * Math.PI * 5 * j) / n)), im = new Float64Array(n);
  f.run(re, im);
  for (let k = 0; k < n; k++) assert.ok(Math.abs(re[k] - (k === 5 || k === n - 5 ? n / 2 : 0)) < 1e-12 && Math.abs(im[k]) < 1e-12, `component ${k}`);

  const nx = 16, ny = 8, f2 = new FFT2(nx, ny);
  const a = new Float64Array(nx * ny), b = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const ph = 2 * Math.PI * ((3 * i) / nx + (2 * j) / ny);
    a[j * nx + i] = Math.cos(ph); b[j * nx + i] = Math.sin(ph);
  }
  f2.run(a, b);
  for (let m = 0; m < nx * ny; m++) assert.ok(Math.abs(a[m] - (m === 2 * nx + 3 ? nx * ny : 0)) < 1e-11 && Math.abs(b[m]) < 1e-11, `component ${m}`);
  f2.run(a, b, true);
  close(a[5 * nx + 7], Math.cos(2 * Math.PI * ((3 * 7) / nx + (2 * 5) / ny)), 1e-12, 'and back');
});

// ------------------------------------------------------------ how waves travel

test('the slowest wave on deep water: 23.1 cm/s, 1.71 cm long, and there a group keeps pace with its crests', () => {
  const s = slowestWave(DEEP);
  close(s.c, (4 * g * sigma / rho) ** 0.25, 1e-9, '(4gσ/ρ)^¼');
  close(s.c, 23.12, 1e-3, 'cm/s');
  close(s.length, 2 * Math.PI * Math.sqrt(sigma / (rho * g)), 1e-6, '2π√(σ/ρg)');
  close(s.length, 1.71, 2e-3, 'cm');
  close(groupSpeed(s.k, DEEP), s.c, 1e-6, 'group speed at the minimum');
  for (const k of [0.5, 2, 3.67, 6, 20]) assert.ok(phaseSpeed(k, DEEP) >= s.c - 1e-9, `no wave of k = ${k} is slower`);
});

test('long waves\' groups go at half the speed of their crests, ripples\' at three halves', () => {
  close(groupSpeed(0.02, DEEP) / phaseSpeed(0.02, DEEP), 0.5, 1e-3, 'gravity waves');
  close(groupSpeed(300, DEEP) / phaseSpeed(300, DEEP), 1.5, 1e-3, 'capillary waves');
  close(phaseSpeed(0.02, DEEP), Math.sqrt(g / 0.02), 1e-4, '√(g/k)');
  close(phaseSpeed(300, DEEP), Math.sqrt((sigma * 300) / rho), 1e-3, '√(σk/ρ)');
  // and the group speed is the slope of ω(k), at any depth
  for (const [k, h] of [[0.3, 2], [3, 0.5], [9, 0.3], [1, DEEP]]) {
    const slope = (Math.sqrt(omega2(k * 1.00001, h)) - Math.sqrt(omega2(k * 0.99999, h))) / (0.00002 * k);
    close(groupSpeed(k, h), slope, 1e-7, `dω/dk at k = ${k}, h = ${h}`);
  }
});

test('in shallow water long waves all go at √(gh)', () => {
  for (const h of [0.3, 1, 5]) {
    const k = 0.002 / h;
    close(phaseSpeed(k, h), Math.sqrt(g * h), 1e-5, `h = ${h}`);
    close(groupSpeed(k, h), Math.sqrt(g * h), 1e-5, `group, h = ${h}`);
  }
});

test('at a depth of 4.7 mm waves lose their dispersion: a ripple tank\'s depth', () => {
  const h0 = Math.sqrt((3 * sigma) / (rho * g));
  close(h0, 0.472, 1e-3, '√(3σ/ρg), cm');
  const speeds = (h) => [2, 3, 5, 10, 20, 40].map((L) => phaseSpeed((2 * Math.PI) / L, h));
  const spread = (c) => Math.max(...c) / Math.min(...c);
  assert.ok(spread(speeds(h0)) < 1.03, `from 2 cm to 40 cm the speeds differ by ${spread(speeds(h0))}`);
  close(speeds(h0)[3], Math.sqrt(g * h0), 2e-3, '√(gh)');
  assert.ok(spread(speeds(DEEP)) > 3, 'in deep water they differ threefold');
  // Shallower than that the longest waves are the slowest; deeper, a wave of a finite length is.
  const below = slowestWave(0.3), above = slowestWave(1);
  assert.equal(below.length, Infinity);
  close(below.c, Math.sqrt(g * 0.3), 1e-9, '√(gh)');
  assert.ok(above.length > 1.6 && above.length < 1.8, `at 1 cm the slowest is ${above.length} cm long`);
});

test('the two clocks: the finger is to the slowest wave as the charge is to light', () => {
  const square = 2, depth = DEEP;
  for (const n of [1, 1.33, 2.42]) {
    const tau = waterSeconds(square, depth, n);
    // A charge at β goes β squares in a unit of time; the finger, as many squares of water.
    for (const beta of [0.3, 0.95]) close((beta * square) / tau / slowestWave(depth).c, n * beta, 1e-12, `n = ${n}, β = ${beta}`);
  }
});

test('three kinds of water: one speed in the shallows, gravity\'s waves on a pond, ripples under a needle', () => {
  assert.equal(regime(2, 0.5), 'same');         // a finger in a ripple tank: what the page opens on
  assert.equal(regime(20, 0.5), 'same');
  assert.equal(regime(2, 30), 'deep');
  assert.equal(regime(20, 30), 'deep');
  assert.equal(regime(0.2, 30), 'ripples');
  assert.equal(regime(0.2, 0.5), 'ripples');    // five millimetres is deep, to a needle
  for (const square of SQUARES) for (const depth of [0.3, 0.5, 2, 30]) {
    assert.ok(['same', 'deep', 'ripples'].includes(regime(square, depth)), `${square} cm, ${depth} cm deep`);
  }
});

// -------------------------------------------------------------- one oscillator

test('an oscillator\'s matrix: two steps are one of twice the length, and it loses what damping takes', () => {
  for (const [om2, gamma] of [[40, 0.3], [40, 0], [1, 3], [9, 3], [9, 3 * (1 + 1e-9)], [0, 0]]) {
    const a = propagator(om2, gamma, 0.07), b = propagator(om2, gamma, 0.14);
    const twice = [a[0] * a[0] + a[1] * a[2], a[0] * a[1] + a[1] * a[3], a[2] * a[0] + a[3] * a[2], a[2] * a[1] + a[3] * a[3]];
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(twice[i] - b[i]) < 1e-12, `ω² = ${om2}, γ = ${gamma}: element ${i}`);
    close(a[0] * a[3] - a[1] * a[2], Math.exp(-2 * gamma * 0.07), 1e-12, 'determinant');
  }
  // critically damped is the limit of both its neighbours
  const lo = propagator(9 * (1 - 1e-7), 3, 0.2), mid = propagator(9, 3, 0.2), hi = propagator(9 * (1 + 1e-7), 3, 0.2);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(lo[i] - mid[i]) < 1e-6 && Math.abs(hi[i] - mid[i]) < 1e-6);
});

test('one component of the pond rings at ω and dies at 2νk², in one step or in a thousand', () => {
  const nx = 32, ny = 32, dx = 0.1, T = 0.5;
  const run = (steps) => {
    const p = new Pond(nx, ny, dx, { depth: 0.8 });
    const m = 2 * nx + 5;
    p.hr[m] = 1; p.vi[m] = -3;
    p.setStep(T / steps);
    for (let i = 0; i < steps; i++) p.step();
    return [p.hr[m], p.vi[m], p];
  };
  const [h1, v1, p] = run(1), [h1000] = run(1000);
  const k = Math.hypot(5 * p.qx, 2 * p.qy), om2 = omega2(k, 0.8), gam = decayRate(k), Om = Math.sqrt(om2 - gam * gam);
  close(gam, 2 * nu * k * k, 1e-12, '2νk²');
  close(h1, Math.exp(-gam * T) * (Math.cos(Om * T) + (gam / Om) * Math.sin(Om * T)), 1e-12, 'the height');
  close(v1, -3 * Math.exp(-gam * T) * (Math.cos(Om * T) - (gam / Om) * Math.sin(Om * T)), 1e-12, 'its rate, started apart');
  close(h1000, h1, 1e-10, 'a thousand steps against one');
});

// ------------------------------------------------------------------ the finger

test('a finger at rest holds a dimple and nothing moves', () => {
  const nx = 256, dx = 0.02, p = new Pond(nx, nx, dx, { depth: DEEP, patch: 0.05 });
  const mid = (nx / 2) * dx;
  p.reset(mid, mid);
  const before = p.heights().slice();
  p.setStep(0.003);
  for (let i = 0; i < 200; i++) p.step(mid, mid, mid, mid);
  const after = p.heights();
  assert.ok(misfit(after, before) < 1e-12, 'unchanged after 200 steps');
  let least = Infinity, where = 0, sum = 0;
  for (let m = 0; m < after.length; m++) { sum += after[m]; if (after[m] < least) { least = after[m]; where = m; } }
  close(least, -1, 1e-12, 'heights are counted in dimple depths');
  assert.equal(where, (nx / 2) * nx + nx / 2, 'deepest under the finger');
  // Far from the finger the surface is where it was (thirteen capillary lengths off, to
  // a millionth); the water pushed aside is over the horizon.
  assert.ok(Math.abs(after[3 * nx + 3]) < 1e-5 && sum < -1, `far away ${after[3 * nx + 3]}, in all ${sum}`);

  // Away from the patch the dimple is that of a point: K₀(r/ℓ), ℓ = √(σ/ρg), the capillary length.
  const K0 = (x) => { let s = 0; for (let i = 0; i < 4000; i++) s += Math.exp(-x * Math.cosh((i + 0.5) * 0.003)); return s * 0.003; };
  const lc = Math.sqrt(sigma / (rho * g)), at = (r) => after[(nx / 2) * nx + nx / 2 + Math.round(r / dx)];
  const far = 1.2;
  for (const [r1, r2] of [[0.3, 0.5], [0.5, 0.8]]) {
    close((at(r1) - at(far)) / (at(r2) - at(far)), (K0(r1 / lc) - K0(far / lc)) / (K0(r2 / lc) - K0(far / lc)), 1e-4, `the shape between ${r1} and ${r2} cm`);
  }
});

/** Water with something more taking its waves away, so that a box can hold a wake. */
const damped = (extra) => (k) => ({ om2: g * k + (sigma / rho) * k ** 3, gamma: decayRate(k) + extra });

test('a finger in uniform motion: the steps keep the steady pattern, the better the shorter they are', () => {
  for (const V of [15, 29]) {                  // below the slowest wave, and above it
    const errs = [];
    for (const sub of [1, 2, 4]) {
      const p = new Pond(256, 64, 0.05, { depth: DEEP, patch: 0.12, law: damped(3) });
      const dt = 0.004 / sub, steps = 40 * sub;
      p.setStep(dt);
      p.steady(4, 1.6, V, 0);
      for (let i = 0; i < steps; i++) p.step(4 + V * dt * i, 1.6, 4 + V * dt * (i + 1), 1.6);
      const got = p.heights().slice();
      p.steady(4 + V * dt * steps, 1.6, V, 0);
      errs.push(misfit(got, p.heights()));
    }
    assert.ok(errs[2] < 3e-3, `V = ${V}: misfit ${errs[2]}`);
    assert.ok(errs[1] < errs[0] / 2.8 && errs[2] < errs[1] / 3.4, `V = ${V}: second order, ${errs.map((e) => e.toExponential(2))}`);
  }
});

test('a wake that fades: what a pond is begun with', () => {
  const nx = 256, ny = 64, dx = 0.1, V = 35, fade = 6;
  const make = () => new Pond(nx, ny, dx, { depth: DEEP, patch: 0.25 });
  const a = make(), b = make();
  // No fading: the formula above.  A little: nearly the same water near the finger.
  a.steady(12, 3.2, 12, 0); b.steady(12, 3.2, 12, 0, 1e-9);
  assert.ok(misfit(a.heights(), b.heights().slice()) < 1e-6);
  // Faster than the slowest wave, with fading: a wake, but none far astern, and none come round the box.
  b.steady(20, 3.2, V, 0, fade);
  const h = b.heights(), at = (x) => Math.abs(h[32 * nx + Math.round((20 + x) / dx)]);
  let near = 0, far = 0;
  for (let x = 1; x < 4; x += dx) near = Math.max(near, at(-x));
  for (let x = 14; x < 19; x += dx) far = Math.max(far, at(-x));
  assert.ok(near > 0.05 && far < 0.02 * near, `the wake close behind ${near}, far behind ${far}`);
  // And it is a state of the true motion's kind: carried on by steps, the finger's push
  // still growing at that rate would keep it; here the push is steady, and the water
  // under the finger changes smoothly, without a splash.
  const before = h.slice();
  b.setStep(0.0005);
  b.step(20, 3.2, 20 + V * 0.0005, 3.2);
  assert.ok(misfit(b.heights(), before) < 0.05, 'one step on, the surface is nearly as it was');
});

test('Rayleigh\'s fishing line: faster than the slowest wave, ripples ahead and waves behind; slower, neither', () => {
  const nx = 1024, ny = 512, dx = 0.05, V = 29;        // wide enough that its copies to either side do not reach the track
  const fx = 0.7 * nx * dx, fy = 0.5 * ny * dx;
  const track = (p) => { const h = p.heights(); return (x) => h[Math.round(fy / dx) * nx + Math.round((fx + x) / dx)]; };
  const p = new Pond(nx, ny, dx, { depth: DEEP, patch: 0.12, law: damped(1) });
  p.steady(fx, fy, V, 0);
  const at = track(p);
  // The two waves that keep pace with the finger: ω/k = V, a quadratic in k.
  const d = Math.sqrt(V ** 4 - 4 * (sigma / rho) * g);
  const long = (2 * Math.PI * 2 * sigma) / (rho * (V * V - d)), short = (2 * Math.PI * 2 * sigma) / (rho * (V * V + d));
  close(long, 4.77, 2e-3, 'cm'); close(short, 0.614, 2e-3, 'cm');
  // Ahead: the ripples, counted between zeros.
  let zeros = 0, first = 0, last = 0;
  for (let x = 0.6; x < 3; x += dx) if (at(x) * at(x + dx) < 0) { if (!zeros) first = x; last = x; zeros++; }
  close((2 * (last - first)) / (zeros - 1), short, 0.03, 'the ripples ahead');
  // Behind: the strongest wavelength in the profile (smaller ripples ride on it).
  close(strongest(Array.from({ length: 400 }, (_, i) => at(-3 - i * dx)), dx, 2, 9), long, 0.04, 'the waves behind');
  assert.ok(Math.abs(at(1.2)) > 0.05 && Math.abs(at(-5.2)) > 0.05, 'and they are of a size to be seen');

  // At 15 cm/s no wave can keep pace: the water three centimetres from the finger is flat.
  const slow = new Pond(nx, ny, dx, { depth: DEEP, patch: 0.12, law: damped(1) });
  slow.steady(fx, fy, 15, 0);
  const calm = track(slow);
  let most = 0;
  for (let x = 3; x < 12; x += dx) most = Math.max(most, Math.abs(calm(x)), Math.abs(calm(-x)));
  assert.ok(most < 2e-3, `the surface away from a slow finger: ${most}`);
  // It still holds its dimple, and a deeper one than at rest: each component is driven
  // nearer to its own frequency.
  assert.ok(calm(0) < -1.05 && calm(0) > -1.6, `the dimple of a finger at 15 cm/s: ${calm(0)}`);
});

test('where every wave has one speed, a Mach cone: sin α = c/v, and still water ahead of it', () => {
  // Not water: ω = ck for every k, damped without being slowed, and no surface tension
  // to spread the finger's push beyond its patch.
  const c = 20, V = 50, nx = 512, ny = 256, dx = 0.1, damp = 12, patch = 0.25;
  const p = new Pond(nx, ny, dx, { patch, water: { ...WATER, sigma: 0 }, law: (k) => ({ om2: c * c * k * k + damp * damp, gamma: damp }) });
  const fx = 40, fy = 12.8;
  p.steady(fx, fy, V, 0);
  const h = p.heights(), at = (x, y) => h[Math.round(y / dx) * nx + Math.round(x / dx)];
  const tan = Math.tan(Math.asin(c / V));
  const ridge = (D) => { let best = 0, y0 = 0; for (let y = fy; y < 25; y += dx) if (Math.abs(at(fx - D, y)) > best) { best = Math.abs(at(fx - D, y)); y0 = y - fy; } return y0; };
  close((ridge(14) - ridge(5)) / 9, tan, 0.03, 'the cone\'s slope, c/√(v² − c²)');
  let big = 0, outside = 0;
  for (let x = 25; x < 51; x += dx) for (let y = 0.5; y < 25; y += dx) {
    const v = Math.abs(at(x, y));
    big = Math.max(big, v);
    if (Math.abs(y - fy) > Math.max(0, fx - x) * tan + 6 * patch) outside = Math.max(outside, v);
  }
  assert.ok(outside < 1e-4 * big, `outside the cone: ${outside / big} of the greatest height`);
});

test('deep water without surface tension: Kelvin\'s wedge, arcsin(1/3) = 19.47°, whatever the speed', () => {
  for (const V of [40, 50]) {
    const nx = 512, ny = 256, dx = 0.5, lambda = (2 * Math.PI * V * V) / g;
    const p = new Pond(nx, ny, dx, { patch: 1.2, water: { ...WATER, sigma: 0 }, law: (k) => ({ om2: g * k, gamma: 0.25 }) });
    const fx = 200, fy = 64;
    p.steady(fx, fy, V, 0);
    const h = p.heights(), at = (x, y) => h[Math.round(y / dx) * nx + Math.round(x / dx)];
    // How high the waves stand along a ray from the finger, at an angle from its track.
    const along = (deg) => {
      let s = 0, n = 0;
      for (let r = 40; r < 110; r += 0.5) { const v = at(fx - r * Math.cos((deg * Math.PI) / 180), fy + r * Math.sin((deg * Math.PI) / 180)); s += v * v * r; n++; }
      return Math.sqrt(s / n);
    };
    const rays = []; for (let deg = 8; deg <= 30; deg += 0.5) rays.push([deg, along(deg)]);
    const top = Math.max(...rays.map((q) => q[1])), peak = rays.find((q) => q[1] === top)[0];
    const edge = rays.filter((q) => q[0] > peak && q[1] > 0.5 * top).pop()[0];
    // Highest just inside the wedge's edge, as at any caustic; half that just outside; then nothing.
    assert.ok(peak >= 15.5 && peak <= 19.5, `V = ${V}: highest at ${peak}°`);
    assert.ok(Math.abs(edge - 19.47) < 2, `V = ${V}: fallen to half at ${edge}°`);
    assert.ok(along(26) < 0.15 * top && along(30) < 0.08 * top, `V = ${V}: beyond the wedge ${along(26) / top}, ${along(30) / top}`);
    // On the track, the waves that keep pace with the finger: 2πV²/g.
    const astern = Array.from({ length: 240 }, (_, i) => at(fx - 30 - i * dx, fy));
    close(strongest(astern, dx, 0.4 * lambda, 2.5 * lambda), lambda, 0.03, `V = ${V}: the wavelength astern`);
  }
});

// --------------------------------------------------------------------- the box

test('the sponge: a pulse that has left the middle is gone, and a dimple in the middle is not touched', () => {
  for (const depth of [0.5, DEEP]) {
    const nx = 128, ny = 64, square = 2, dx = (2 * 20 * square) / nx;        // a pane of 20 squares, in a box of 40
    const p = new Pond(nx, ny, dx, { depth, patch: Math.max(0.2 * square, 2.2 * dx), water: { ...WATER, nu: 0 } });
    const cx = (nx / 2) * dx, cy = (ny / 2) * dx, c = slowestWave(depth).c;
    p.reset(cx, cy);
    const dt = square / c / 16;                // four of the simulator's steps
    p.setStep(dt);
    for (let i = 0; i < 40; i++) { p.step(cx, cy, cx, cy); p.absorb(dt); }
    const held = p.heights().slice();
    p.reset(cx, cy);
    assert.ok(misfit(held, p.heights()) < 1e-9, `depth ${depth}: the dimple after forty passes of the sponge`);
    // Let go of it: it springs up and runs off as rings.
    const e0 = p.energy();
    const crossing = Math.round((nx * dx) / c / dt);
    for (let i = 0; i < 1.5 * crossing; i++) { p.step(); p.absorb(dt); }
    assert.ok(p.energy() < 1e-3 * e0, `depth ${depth}: ${p.energy() / e0} of the motion left`);
  }
  // With nothing to swallow, the sponge's two transforms change nothing.
  const p = new Pond(32, 16, 0.3, { depth: 2 });
  p.setStep(0.01); p.reset(4, 2);
  for (let i = 0; i < 30; i++) p.step(4 + 0.05 * i, 2, 4.05 + 0.05 * i, 2.02);
  const hr = p.hr.slice(), vi = p.vi.slice();
  p.swallow = 0; p.absorb(0.04);
  assert.ok(misfit(p.hr, hr) < 1e-12 && misfit(p.vi, vi) < 1e-12);
});

test('moving the box by whole cells moves nothing in the water', () => {
  const nx = 64, ny = 32, dx = 0.25, p = new Pond(nx, ny, dx, { depth: 3 });
  p.setStep(0.004); p.reset(7, 4);
  for (let i = 0; i < 60; i++) p.step(7 + 0.03 * i, 4 + 0.01 * i, 7.03 + 0.03 * i, 4.01 + 0.01 * i);
  const before = p.heights().slice();
  p.shift(5, -3);
  const after = p.heights();
  assert.deepEqual(p.at(0, 0), [5 * dx, -3 * dx]);
  let worst = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    // The point that is now (i, j) was (i + 5, j − 3).
    worst = Math.max(worst, Math.abs(after[j * nx + i] - before[((j - 3 + ny) % ny) * nx + ((i + 5) % nx)]));
  }
  assert.ok(worst < 1e-12, `the water under the same place: ${worst}`);
  // and the finger is still where it was, in the water: one more step does not start a splash
  p.step(8.8, 4.6, 8.83, 4.61);
  const next = p.heights();
  let jump = 0;
  for (let m = 0; m < next.length; m++) jump = Math.max(jump, Math.abs(next[m] - after[m]));
  assert.ok(jump < 0.3, `one step later the surface has changed by ${jump}`);
});

test('several fingers: the water is the sum of the waters each would make alone', () => {
  const nx = 64, ny = 32, dx = 0.25, dt = 0.004, make = () => { const p = new Pond(nx, ny, dx, { depth: 3 }); p.setStep(dt); return p; };
  // one finger pressing and going one way, another lifting and going another, each from a steady start
  const a = [5, 3, 6, 2], b = [10, 5, -3, -5];                 // x, y, vx, vy, in cm and cm/s
  const at = (f, i) => [f[0] + f[2] * dt * i, f[1] + f[3] * dt * i];
  const one = make(), other = make(), both = make();
  one.steady(a[0], a[1], a[2], a[3]);
  other.steady([[b[0], b[1], b[2], b[3], -1]]);
  both.steady([[...a, 1], [...b, -1]]);
  for (let i = 0; i < 80; i++) {
    const [ax0, ay0] = at(a, i), [ax1, ay1] = at(a, i + 1), [bx0, by0] = at(b, i), [bx1, by1] = at(b, i + 1);
    one.step(ax0, ay0, ax1, ay1);
    other.step([[bx0, by0, bx1, by1, -1]]);
    both.step([[ax0, ay0, ax1, ay1, 1], [bx0, by0, bx1, by1, -1]]);
    if (i % 16 === 15) for (const p of [one, other, both]) p.absorb(16 * dt);
  }
  const h1 = one.heights().slice(), h2 = other.heights().slice(), h = both.heights();
  let worst = 0, size = 0;
  for (let m = 0; m < h.length; m++) { worst = Math.max(worst, Math.abs(h[m] - h1[m] - h2[m])); size = Math.max(size, Math.abs(h[m])); }
  assert.ok(size > 0.5, 'there is something on the water');
  assert.ok(worst < 1e-12, `the sum is out by ${worst}`);
  // A finger that lifts makes the water of one that presses, upside down.
  const up = make(), down = make();
  up.reset([[7, 4, -1]]); down.reset(7, 4);
  for (let i = 0; i < 40; i++) { up.step([[7 + 0.02 * i, 4, 7.02 + 0.02 * i, 4, -1]]); down.step(7 + 0.02 * i, 4, 7.02 + 0.02 * i, 4); }
  const hu = up.heights().slice(), hd = down.heights();
  for (let m = 0; m < hu.length; m++) assert.ok(Math.abs(hu[m] + hd[m]) < 1e-12);
});

test('a finger that presses and one that lifts, in one place: still water, however they move together', () => {
  const p = new Pond(64, 32, 0.25, { depth: 3 });
  p.setStep(0.004);
  p.reset([[7, 4, 1], [7, 4, -1]]);
  for (let i = 0; i < 60; i++) p.step([[7 + 0.03 * i, 4, 7.03 + 0.03 * i, 4, 1], [7 + 0.03 * i, 4, 7.03 + 0.03 * i, 4, -1]]);
  let worst = 0;
  for (const v of p.heights()) worst = Math.max(worst, Math.abs(v));
  assert.ok(worst < 1e-12, `the water is off the level by ${worst}`);
  // and apart, they are a dimple and a mound: the level between them, by symmetry, is nothing
  p.reset([[6, 4, 1], [10, 4, -1]]);
  const h = p.heights(), mid = 16 * 64 + 32;                    // the point (8, 4)
  assert.ok(Math.abs(h[mid]) < 1e-12 && h[16 * 64 + 24] < -0.9 && h[16 * 64 + 40] > 0.9, `${h[16 * 64 + 24]}, ${h[mid]}, ${h[16 * 64 + 40]}`);
});
