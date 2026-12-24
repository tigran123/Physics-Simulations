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
    this.fastSerial = -1;   // serial number of the newest sample no line can pass
    this.sm = new Float64Array(6);
  }

  /** False while some sample in the history is at or above light speed in the medium. */
  get valid() { return this.fastSerial < this.hist.first; }

  /** Starts W at zero at the oldest sample and carries it through the whole history. */
  seed(cm) {
    const hist = this.hist;
    this.fastSerial = -1;
    this.W = 0;
    if (hist.n === 0) return;
    const o = hist.head * 6;
    if (Math.hypot(hist.buf[o + VX], hist.buf[o + VY]) >= LIMIT * cm) this.fastSerial = hist.first;
    this.store(hist.head);
    for (let j = 1; j < hist.n; j++) this.advance(j, cm);
  }

  /** Call after every hist.push: carries W on to the new sample. */
  append(cm) {
    if (this.hist.n === 1) this.seed(cm);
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
    if (s1 >= lim) {
      // The new sample is too fast: no line can pass it.
      this.fastSerial = hist.first + j;
    } else if (s0 >= lim || sm >= lim) {
      // The new sample is slow enough but the way to it was not.  Lines cannot be carried
      // across; from here on they are good again, with W started wherever it stands.
      this.fastSerial = Math.max(this.fastSerial, hist.first + j - 1);
    } else {
      const r0 = rate(b0x, b0y, b[o0 + AX] / cm, b[o0 + AY] / cm, s0);
      const rm = rate(bmx, bmy, m[AX] / cm, m[AY] / cm, sm);
      const r1 = rate(b1x, b1y, b[o1 + AX] / cm, b[o1 + AY] / cm, s1);
      this.W = (this.W - (h / 6) * (r0 + 4 * rm + r1)) % TWO_PI;
    }
    this.store(hist.slotOf(j));
  }

  store(slot) {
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
    // n̂′: the fan direction turned by W
    const nx = cx * cw - cy * sw, ny = cx * sw + cy * cw;
    const bx = hist.buf[o + VX] / cm, by = hist.buf[o + VY] / cm;
    const b2 = bx * bx + by * by;
    const ig = Math.sqrt(Math.max(0, 1 - b2));        // 1/γ
    const bn = bx * nx + by * ny;
    const f = 1 + bn / (1 + ig);                       // 1 + γ/(γ+1) β·n̂′
    const d = 1 / (1 + bn);
    out[0] = (nx * ig + bx * f) * d;
    out[1] = (ny * ig + by * f) * d;
    return out;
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
}
