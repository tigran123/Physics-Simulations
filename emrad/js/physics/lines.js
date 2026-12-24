// The electric field lines of the moving charge, exactly and cheaply.
//
// A field line at time t is the set of points
//
//     P(t′) = r(t′) + cm (t − t′) n̂(t′),        t′ from now back into the past,
//
// that is, points riding outward at light speed from where the charge was at t′, each in
// its own direction n̂(t′).  That such a curve is everywhere along the exact field holds
// when n̂ turns as
//
//     dφ/dt′ = [ (n̂ − β) × β̇ ]_z / (1 − β²),        n̂ = (cos φ, sin φ),  β = v/cm,
//
// which follows from differentiating P and comparing with the Liénard–Wiechert E.
//
// That equation has a solution that needs no solving.  In the charge's own rest frame the
// lines are those of a charge at rest: straight, and evenly spread.  Seen from the lab,
// a direction n̂′ of that frame is aberrated by the charge's velocity, exactly as light is:
//
//     n̂ = [ n̂′/γ + β (1 + γ/(γ+1) β·n̂′) ] / (1 + β·n̂′).
//
// And the rest frame itself, carried along a curved path without being turned, comes back
// turned all the same, by the Thomas precession: every n̂′ rotates together at the rate
//
//     dW/dt′ = − γ²/(γ+1) (β × β̇)_z.
//
// So one angle W per moment of the history serves all the lines, and line k of N is the
// rest-frame direction at angle 2π(k + ½)/N + W, aberrated.  tests/lines.test.js checks
// the result against the exact field.
//
// For a charge at rest the lines are straight.  For uniform motion each n̂ is constant,
// but the points sent earlier have gone farther, and the line they make is straight from
// where the charge is NOW, crowded toward the plane across the motion.  Acceleration
// changes n̂, and the change rides outward as a kink: that is the radiation.
//
// All of it needs v < cm.  At and above the light speed of the medium there is no rest
// frame, γ is not a number, and these are not the field's lines (see field.js).

import { VX, VY, AX, AY } from './trajectory.js';
import { retardedTime } from './retarded.js';

const LIMIT = 0.995;     // of cm; at and above it the lines are declared invalid
const TWO_PI = 2 * Math.PI;

/** γ²/(γ+1) (β × β̇)_z, for β² = b2 < 1. */
function rate(bx, by, dx, dy, b2) {
  const g = 1 / Math.sqrt(1 - b2);
  return (g * g / (g + 1)) * (bx * dy - by * dx);
}

export class FieldLines {
  constructor(hist) {
    this.hist = hist;
    this.W = 0;                                     // the angle at the newest sample
    this.rot = new Float64Array(hist.cap * 2);      // cos W, sin W for each slot
    this.w = new Float64Array(hist.cap);            // and W itself, for the moments between,
    this.wd = new Float64Array(hist.cap);           // with its rate of change there
    this.rate = 0;
    this.fastSerial = -1;   // serial number of the newest sample no line can pass
    this.epoch = -1;        // the history's, when W was last carried through the whole of it
    this.sm = new Float64Array(6);
  }

  /** False while some sample in the history is at or above light speed in the medium. */
  get valid() { return this.fastSerial < this.hist.first; }

  /** Starts W at zero at the oldest sample and carries it through the whole history. */
  seed(cm) {
    const hist = this.hist;
    this.epoch = hist.epoch;
    this.fastSerial = -1;
    this.W = 0;
    if (hist.n === 0) return;
    const b = hist.buf, o = hist.head * 6;
    const bx = b[o + VX] / cm, by = b[o + VY] / cm, b2 = bx * bx + by * by;
    this.rate = 0;
    if (b2 >= LIMIT * LIMIT) this.fastSerial = hist.first;
    else this.rate = -rate(bx, by, b[o + AX] / cm, b[o + AY] / cm, b2);
    this.store(hist.head);
    for (let j = 1; j < hist.n; j++) this.advance(j, cm);
  }

  /**
   * Call after every hist.push: carries W on to the new sample.  A history emptied and
   * filled again since (a motion that begins itself again does that: the atom, when its
   * electron has fallen in) is another path, and W is carried through the whole of it.
   */
  append(cm) {
    if (this.hist.n === 1 || this.hist.epoch !== this.epoch) this.seed(cm);
    else this.advance(this.hist.n - 1, cm);
  }

  /** From sample j−1 to sample j, by Simpson's rule on the precession rate. */
  advance(j, cm) {
    const hist = this.hist, b = hist.buf, h = hist.h;
    const o0 = hist.slotOf(j - 1) * 6, o1 = hist.slotOf(j) * 6;
    const m = hist.sample(hist.timeOf(j - 1) + 0.5 * h, this.sm);
    const b0x = b[o0 + VX] / cm, b0y = b[o0 + VY] / cm;
    const bmx = m[VX] / cm, bmy = m[VY] / cm;
    const b1x = b[o1 + VX] / cm, b1y = b[o1 + VY] / cm;
    const s0 = b0x * b0x + b0y * b0y, sm = bmx * bmx + bmy * bmy, s1 = b1x * b1x + b1y * b1y;
    const lim = LIMIT * LIMIT;
    this.rate = 0;
    if (s1 >= lim) {
      // The new sample is too fast: no line can pass it.
      this.fastSerial = hist.first + j;
    } else {
      const r1 = rate(b1x, b1y, b[o1 + AX] / cm, b[o1 + AY] / cm, s1);
      this.rate = -r1;
      if (s0 >= lim || sm >= lim) {
        // The new sample is slow enough but the way to it was not.  Lines cannot be
        // carried across; from here on they are good again, with W wherever it stands.
        this.fastSerial = Math.max(this.fastSerial, hist.first + j - 1);
      } else {
        const r0 = rate(b0x, b0y, b[o0 + AX] / cm, b[o0 + AY] / cm, s0);
        const rm = rate(bmx, bmy, m[AX] / cm, m[AY] / cm, sm);
        this.W = (this.W - (h / 6) * (r0 + 4 * rm + r1)) % TWO_PI;
      }
    }
    this.store(hist.slotOf(j));
  }

  store(slot) {
    this.w[slot] = this.W;
    this.wd[slot] = this.rate;
    this.rot[slot * 2] = Math.cos(this.W);
    this.rot[slot * 2 + 1] = Math.sin(this.W);
  }

  /**
   * The lines' directions in the rest frame before the precession: cos and sin of
   * 2π(k + ½)/N for k = 0..N−1.  The half keeps a line off the axis of the motion, where
   * at high speed one line alone would stand for a whole crowd.
   */
  static fan(count) {
    const f = new Float64Array(count * 2);
    for (let k = 0; k < count; k++) {
      const a = (TWO_PI * (k + 0.5)) / count;
      f[2 * k] = Math.cos(a); f[2 * k + 1] = Math.sin(a);
    }
    return f;
  }

  /**
   * The direction n̂ in which the point of the line with rest-frame direction (cx, cy)
   * left the charge at sample j: into out[0..1].
   */
  direction(cx, cy, j, cm, out) {
    const hist = this.hist, slot = hist.slotOf(j), o = slot * 6;
    const cw = this.rot[slot * 2], sw = this.rot[slot * 2 + 1];
    return aberrate(cx * cw - cy * sw, cx * sw + cy * cw, hist.buf[o + VX] / cm, hist.buf[o + VY] / cm, out);
  }

  /** The point of that line that left the charge at sample j, as seen at time t: into out[0..1]. */
  point(cx, cy, j, t, cm, out) {
    const hist = this.hist, o = hist.slotOf(j) * 6;
    this.direction(cx, cy, j, cm, out);
    const reach = cm * (t - hist.timeOf(j));
    out[0] = hist.buf[o] + reach * out[0];
    out[1] = hist.buf[o + 1] + reach * out[1];
    return out;
  }

  /**
   * The same for any moment tp, between samples or before the oldest.  Where a line runs
   * across the line of sight, which is where the radiation is, the points of neighbouring
   * samples lie far apart on it, and a smooth curve needs the ones between.
   */
  pointAt(cx, cy, tp, t, cm, out) {
    const hist = this.hist, s = hist.sample(tp, this.sm);
    const W = this.angleAt(tp);
    const cw = Math.cos(W), sw = Math.sin(W);
    aberrate(cx * cw - cy * sw, cx * sw + cy * cw, s[VX] / cm, s[VY] / cm, out);
    const reach = cm * (t - tp);
    out[0] = s[0] + reach * out[0];
    out[1] = s[1] + reach * out[1];
    return out;
  }
}

/**
 * What is kept for one slot of the history, and for the lines as a whole, into `out`
 * from `at`: five numbers.  With retake() below, for going back a step (undo.js).
 */
FieldLines.prototype.take = function take(slot, out, at) {
  out[at] = this.w[slot]; out[at + 1] = this.wd[slot]; out[at + 2] = this.rot[2 * slot]; out[at + 3] = this.rot[2 * slot + 1];
  out[at + 4] = this.fastSerial;
};
/** Puts back what take() kept for `slot`; the history has had its newest sample taken away already. */
FieldLines.prototype.retake = function retake(slot, from, at) {
  this.w[slot] = from[at]; this.wd[slot] = from[at + 1]; this.rot[2 * slot] = from[at + 2]; this.rot[2 * slot + 1] = from[at + 3];
  this.fastSerial = from[at + 4];
  const newest = this.hist.slotOf(this.hist.n - 1);
  this.W = this.w[newest]; this.rate = this.wd[newest];
};

FieldLines.prototype.angleAt = function angleAt(tp) {
  // The angle W at any moment, between samples or beyond them.
  const hist = this.hist, f = (tp - hist.tFirst) / hist.h;
  if (f <= 0) return this.w[hist.head];
  if (f >= hist.n - 1) return this.w[hist.slotOf(hist.n - 1)];
  // The cubic through W and its rate at the two samples: a straight run between them
  // would put the points in the right places but leave corners in the line, and at a
  // distance a corner in direction is a visible one.
  const j = Math.floor(f), u = f - j, h = hist.h;
  const a = hist.slotOf(j), b = hist.slotOf(j + 1);
  let dw = this.w[b] - this.w[a];                   // W is kept within a turn: unwrap
  if (dw > Math.PI) dw -= TWO_PI; else if (dw < -Math.PI) dw += TWO_PI;
  const d0 = this.wd[a] * h, d1 = this.wd[b] * h;
  return this.w[a] + u * (d0 + u * ((3 * dw - 2 * d0 - d1) + u * (d0 + d1 - 2 * dw)));
};

/**
 * pointAt the other way round: which of this charge's own lines passes through the point
 * (px, py) at time t.  Returns the angle α of that line's rest-frame direction,
 * (cos α, sin α), as point and pointAt take it; out[0], if given, gets the moment the
 * point of the line left the charge.  (The direction from where the charge then was is
 * turned back into its rest frame, which is the aberration with the velocity reversed,
 * and the precession is taken off.)  `from` is as in retardedTime.
 */
FieldLines.prototype.angleOf = function angleOf(px, py, t, cm, out = null, from = 0) {
  const s = this.sm, tp = retardedTime(this.hist, cm, px, py, t, s, from);
  const rx = px - s[0], ry = py - s[1], R = Math.hypot(rx, ry);
  aberrate(rx / R, ry / R, -s[VX] / cm, -s[VY] / cm, back);
  if (out) out[0] = tp;
  return Math.atan2(back[1], back[0]) - this.angleAt(tp);
};
const back = [0, 0];

/**
 * The direction (nx, ny) of the charge's rest frame as the lab sees it when the charge
 * moves at β = (bx, by):   n̂ = [ n̂′/γ + β (1 + γ/(γ+1) β·n̂′) ] / (1 + β·n̂′).
 */
function aberrate(nx, ny, bx, by, out) {
  const ig = Math.sqrt(Math.max(0, 1 - bx * bx - by * by));     // 1/γ
  const bn = bx * nx + by * ny;
  const f = 1 + bn / (1 + ig);                                   // 1 + γ/(γ+1) β·n̂′
  const d = 1 / (1 + bn);
  out[0] = (nx * ig + bx * f) * d;
  out[1] = (ny * ig + by * f) * d;
  return out;
}
