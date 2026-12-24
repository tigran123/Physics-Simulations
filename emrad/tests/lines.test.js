// The field lines drawn by lines.js are lines of the exact field.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { History, fillHistory, STEP } from '../js/physics/trajectory.js';
import { fieldLW, EVX, EVY, ERX, ERY } from '../js/physics/field.js';
import { FieldLines } from '../js/physics/lines.js';
import { lissajous, uniform } from './paths.js';
import { makeMotion, defaults } from '../js/physics/presets.js';

const out = new Float64Array(9);

/**
 * The greatest |sin| of the angle between a drawn line and the exact field, over the
 * lines of a fan of `count` and the points along them.  The line's direction is taken
 * from its neighbouring points, so it is only as good as the history's step is fine.
 */
function worstAngle(hist, lines, cm, count, skipNew, skipOld) {
  const t = hist.tLast, fan = FieldLines.fan(count);
  const a = [0, 0], b = [0, 0], p = [0, 0];
  let worst = 0;
  for (let k = 0; k < count; k++) {
    const cx = fan[2 * k], cy = fan[2 * k + 1];
    for (let j = skipOld; j < hist.n - skipNew; j += 7) {
      lines.point(cx, cy, j - 1, t, cm, a);
      lines.point(cx, cy, j + 1, t, cm, b);
      lines.point(cx, cy, j, t, cm, p);
      const tx = b[0] - a[0], ty = b[1] - a[1];
      fieldLW(hist, cm, p[0], p[1], t, out);
      const ex = out[EVX] + out[ERX], ey = out[EVY] + out[ERY];
      worst = Math.max(worst, Math.abs(tx * ey - ty * ex) / (Math.hypot(tx, ty) * Math.hypot(ex, ey)));
    }
  }
  return worst;
}

// The misfit measured this way is the differencing's own, which falls fourfold when the
// step is halved.  That it does fall so, and to little, is the proof: a line that was not
// the field's would leave a misfit that no finer step removes.
function converges(cm, count, limit, steps = [256, 512, 1024]) {
  const worst = steps.map((perUnit) => {
    const hist = fillHistory(new History(16384, 1 / perUnit), lissajous, 5, 20);
    const lines = new FieldLines(hist);
    lines.seed(cm);
    assert.ok(lines.valid);
    return worstAngle(hist, lines, cm, count, perUnit / 4, perUnit / 16);
  });
  assert.ok(worst[1] < worst[0] / 3 && worst[2] < worst[1] / 3, `not falling fourfold: ${worst}`);
  assert.ok(worst[2] < limit, `greatest |sin| of the angle between line and field: ${worst[2]}`);
}

test('lines of a charge on a twisting path follow the exact field', () => {
  converges(1, 12, 5e-5);
});

test('the same in a medium, below its light speed', () => {
  // The path's greatest speed is 0.81; in a medium of n = 1.15 that is 0.93 of its light speed.
  // The features are sharper there, and the fourfold fall sets in at a finer step.
  converges(1 / 1.15, 8, 1e-4, [512, 1024, 2048]);
});

test('at the simulator\'s own step the precession angle is that of a much finer one', () => {
  const coarse = fillHistory(new History(1024, STEP), lissajous, 5, 20);
  const fine = fillHistory(new History(8192, 1 / 512), lissajous, 5, 20);
  const a = new FieldLines(coarse), b = new FieldLines(fine);
  a.seed(1); b.seed(1);
  assert.ok(Math.abs(a.W - b.W) < 1e-9, `${a.W} against ${b.W}`);
  assert.ok(Math.abs(a.W) > 0.1, 'and the path does turn the frame');
});

test('carrying the angle on sample by sample gives what seeding the whole history gives', () => {
  const s = new Float64Array(6);
  const hist = new History(256, STEP);
  const live = new FieldLines(hist);
  hist.reset(5);
  for (let i = 0; i <= 255; i++) {
    lissajous(5 + i * STEP, s);
    hist.push(s[0], s[1], s[2], s[3], s[4], s[5]);
    live.append(1);
  }
  const batch = new FieldLines(hist);
  batch.seed(1);
  assert.equal(live.W, batch.W);
});

test('round a circle the rest frame turns by the Thomas angle, −2π(γ − 1) a turn', () => {
  const beta = 0.6, R = 1, om = beta / R, gamma = 1.25;
  const turn = 2 * Math.PI / om;
  const hist = fillHistory(new History(2048, turn / 1024), (t, s) => {
    const c = Math.cos(om * t), sn = Math.sin(om * t);
    s[0] = R * c; s[1] = R * sn; s[2] = -beta * sn; s[3] = beta * c;
    s[4] = -beta * om * c; s[5] = -beta * om * sn; return s;
  }, 0, turn);
  const lines = new FieldLines(hist);
  lines.seed(1);
  const d = lines.W + 2 * Math.PI * (gamma - 1);
  assert.ok(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < 1e-9, `W after one turn: ${lines.W}`);
});

test('uniform motion: the lines start evenly in the rest frame, so tan θ = γ tan θ′ in the lab', () => {
  const beta = 0.8, gamma = 1 / Math.sqrt(1 - beta * beta);
  const hist = fillHistory(new History(64, 1 / 32), uniform(beta, 0), 0, 1.5);
  const N = 16, fan = FieldLines.fan(N);
  const lines = new FieldLines(hist);
  lines.seed(1);
  const p = [0, 0], t = hist.tLast;
  for (let k = 0; k < N; k++) {
    // A point of the line, seen from where the charge is now.
    lines.point(fan[2 * k], fan[2 * k + 1], 3, t, 1, p);
    const lab = Math.atan2(p[1], p[0] - beta * t);
    const rest = (2 * Math.PI * (k + 0.5)) / N;
    const want = Math.atan2(gamma * Math.sin(rest), Math.cos(rest));
    const d = Math.atan2(Math.sin(lab - want), Math.cos(lab - want));
    assert.ok(Math.abs(d) < 1e-12, `line ${k}: ${lab} vs ${want}`);
  }
});

test('lines are declared invalid while the history holds a speed at or above the medium\'s light', () => {
  // Along x at 0.5, with one smooth surge to 0.7; the medium's light goes at 0.667.
  const cm = 1 / 1.5, h = 1 / 128, t1 = 1, w = 0.5;
  const state = (t) => {
    const u = Math.min(Math.max(t - t1, 0), w);
    const inside = t > t1 && t < t1 + w;
    const v = 0.5 + (inside ? 0.2 * Math.sin(Math.PI * u / w) ** 2 : 0);
    const a = inside ? 0.2 * (Math.PI / w) * Math.sin(2 * Math.PI * u / w) : 0;
    const x = 0.5 * t + 0.2 * (u / 2 - (w / (4 * Math.PI)) * Math.sin(2 * Math.PI * u / w));
    return [x, v, a];
  };
  const hist = new History(256, h);
  const lines = new FieldLines(hist);
  hist.reset(0);
  let lastFast = -1, sawInvalid = false;
  for (let i = 0; i < 800; i++) {
    const [x, v, a] = state(i * h);
    hist.push(x, 0, v, 0, a, 0);
    lines.append(cm);
    if (v >= 0.995 * cm) lastFast = i;
    // Invalid from the first too-fast sample until the last of them has left the history.
    assert.equal(lines.valid, lastFast < hist.first, `at sample ${i}`);
    sawInvalid ||= !lines.valid;
  }
  assert.ok(sawInvalid && lines.valid);
  // On a straight path nothing turns the frame, surge or no surge.
  assert.equal(lines.W, 0);
});

test('between samples a line\'s points are still on a line of the field', () => {
  const hist = fillHistory(new History(1024, STEP), lissajous, 5, 20);
  const lines = new FieldLines(hist);
  lines.seed(1);
  const t = hist.tLast, fan = FieldLines.fan(10);
  const a = [0, 0], b = [0, 0], p = [0, 0];
  let worst = 0;
  for (let k = 0; k < 10; k++) {
    const cx = fan[2 * k], cy = fan[2 * k + 1];
    // at a sample, the same point as the sample's own
    lines.pointAt(cx, cy, hist.timeOf(400), t, 1, a);
    lines.point(cx, cy, 400, t, 1, b);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-12);
    for (let tp = 6.003; tp < 19.5; tp += 0.0937) {
      lines.pointAt(cx, cy, tp - 1e-4, t, 1, a);
      lines.pointAt(cx, cy, tp + 1e-4, t, 1, b);
      lines.pointAt(cx, cy, tp, t, 1, p);
      fieldLW(hist, 1, p[0], p[1], t, out);
      const ex = out[EVX] + out[ERX], ey = out[EVY] + out[ERY];
      const tx = b[0] - a[0], ty = b[1] - a[1];
      worst = Math.max(worst, Math.abs(tx * ey - ty * ex) / (Math.hypot(tx, ty) * Math.hypot(ex, ey)));
    }
  }
  assert.ok(worst < 1e-4, `greatest |sin| of the angle between line and field: ${worst}`);
});

test('a motion that begins itself again (the atom, its electron fallen in) has its lines begun again too', () => {
  // The angle W is kept sample by sample beside the history.  A history emptied and
  // filled anew is another path, and the angles of the old one are no lines of its field.
  const hist = new History(4096, STEP), lines = new FieldLines(hist);
  const atom = makeMotion('atom').lead, p = defaults('atom');
  let t = 0, falls = 0, first = hist.first;
  atom.start(hist, t, p);
  lines.seed(1);
  assert.ok(worstAngle(hist, lines, 1, 12, 16, 16) < 2e-3, 'before any fall');
  for (let i = 0; i < 20000 && falls < 2; i++) {
    t += STEP;
    atom.step(hist, t, p);
    lines.append(1);
    if (hist.first < first) {
      falls++;
      const w = worstAngle(hist, lines, 1, 12, 16, 16);
      assert.ok(w < 2e-3, `after fall ${falls}, at t = ${t.toFixed(1)}: |sin| of the angle between line and field ${w}`);
    }
    first = hist.first;
  }
  assert.equal(falls, 2, 'the electron fell in twice');
});

test('angleOf is pointAt the other way round: it names the line that passes through a point', () => {
  for (const cm of [1, 1 / 1.15]) {
    const hist = fillHistory(new History(2048, STEP), lissajous, 5, 30), lines = new FieldLines(hist);
    lines.seed(cm);
    const p = [0, 0], when = [0];
    let worst = 0, late = 0;
    for (const alpha of [0.1, 1.3, 2.9, 4.4, 6.1]) {
      for (const tp of [29.9, 27.123, 21.5, 12.0417, 6]) {
        lines.pointAt(Math.cos(alpha), Math.sin(alpha), tp, 30, cm, p);
        const got = lines.angleOf(p[0], p[1], 30, cm, when);
        worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(got - alpha), Math.cos(got - alpha))));
        late = Math.max(late, Math.abs(when[0] - tp));
      }
    }
    assert.ok(worst < 1e-9, `cm ${cm}: the angle comes back wrong by ${worst}`);
    assert.ok(late < 1e-9, `cm ${cm}: the moment it left comes back wrong by ${late}`);
  }
});
