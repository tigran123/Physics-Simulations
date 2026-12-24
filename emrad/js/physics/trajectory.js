// The path of the charge, as the field needs it: what it was doing at any past moment.
//
// Units throughout the simulator: c = 1 (light in vacuum), so a time is also the distance
// light goes in it; the charge is ±1 with q/(4πε₀) = 1.  In a medium of refractive index n
// signals travel at c_m = 1/n; the charge's own speed limit stays 1.
//
// A state is six numbers: x, y, vx, vy, ax, ay.

export const X = 0, Y = 1, VX = 2, VY = 3, AX = 4, AY = 5;

// The simulator's own history: a sample every 1/64 of a time unit, and 4096 of them,
// 64 time units, which is the light-crossing time of the widest view in the densest
// medium on offer.  The step is also the finest thing the history can hold: a motion that
// changes in less than a handful of steps is not kept faithfully, and nothing in
// presets.js or dynamics.js is allowed to change that fast.
export const STEP = 1 / 64;
export const CAPACITY = 4096;

/**
 * The last `capacity` states, one every `h` of time.  Between two samples the position is
 * the quintic that matches position, velocity and acceleration at both; the velocity is
 * the cubic that matches velocity and acceleration at both, and the acceleration is that
 * cubic's slope.  For a smooth motion the cubic and the quintic's own derivative agree to
 * the fourth power of the step.  They are not made one and the same because the shader
 * (render/shaders.js) cannot: in its 32-bit floats, differentiating a position twice over
 * a step this short turns rounding into acceleration.  And the shader and this must give
 * the same numbers, so both do it the shader's way.
 * Before the oldest sample, and after the newest, the motion is taken as uniform.
 */
export class History {
  constructor(capacity, h) {
    this.cap = capacity;
    this.h = h;
    this.buf = new Float64Array(capacity * 6);
    this.epoch = 0;     // how many times it has been emptied: what is kept beside it (lines.js) goes by this
    this.reset(0);
  }

  /** Empties it; the next push is the state at time tStart. */
  reset(tStart = 0) {
    this.epoch++;
    this.tStart = tStart;
    this.head = 0;      // slot of the oldest sample
    this.n = 0;         // samples held
    this.first = 0;     // how many samples have been dropped since the reset
  }

  get tFirst() { return this.tStart + this.first * this.h; }
  get tLast() { return this.tStart + (this.first + this.n - 1) * this.h; }
  /** Time of sample j, 0 being the oldest held. */
  timeOf(j) { return this.tStart + (this.first + j) * this.h; }
  /** Slot of sample j; its numbers are at buf[6*slot ...]. */
  slotOf(j) { return (this.head + j) % this.cap; }
  /** Number of the newest sample counted from the reset; grows by one with every push. */
  get serial() { return this.first + this.n - 1; }

  /** Appends the state one step after the newest; returns the slot it went to. */
  push(x, y, vx, vy, ax, ay) {
    let slot;
    if (this.n < this.cap) {
      slot = (this.head + this.n) % this.cap;
      this.n++;
    } else {
      slot = this.head;
      this.head = (this.head + 1) % this.cap;
      this.first++;
    }
    const b = this.buf, o = slot * 6;
    b[o] = x; b[o + 1] = y; b[o + 2] = vx; b[o + 3] = vy; b[o + 4] = ax; b[o + 5] = ay;
    return slot;
  }

  /**
   * Takes the newest sample away again: push, undone.  If that push dropped the oldest
   * sample to make room (the history was full), `old` holds it, six numbers from `at`
   * on, and it is put back where it was.
   */
  unpush(old = null, at = 0) {
    if (this.n === this.cap && old) {
      // full before the push and full now: the newest sits where the oldest was
      this.head = (this.head - 1 + this.cap) % this.cap;
      this.first--;
      const b = this.buf, o = this.head * 6;
      for (let k = 0; k < 6; k++) b[o + k] = old[at + k];
    } else if (this.n > 0) this.n--;
  }

  /** The state at time t into out[0..5]. */
  sample(t, out) {
    const b = this.buf, h = this.h;
    const s = (t - this.tFirst) / h;
    if (s <= 0 || this.n === 1) {
      const o = this.head * 6, dt = t - this.tFirst;
      out[0] = b[o] + b[o + 2] * dt; out[1] = b[o + 1] + b[o + 3] * dt;
      out[2] = b[o + 2]; out[3] = b[o + 3]; out[4] = 0; out[5] = 0;
      return out;
    }
    if (s >= this.n - 1) {
      const o = this.slotOf(this.n - 1) * 6, dt = t - this.tLast;
      out[0] = b[o] + b[o + 2] * dt; out[1] = b[o + 1] + b[o + 3] * dt;
      out[2] = b[o + 2]; out[3] = b[o + 3]; out[4] = 0; out[5] = 0;
      return out;
    }
    const j = Math.floor(s), f = s - j;
    const o0 = this.slotOf(j) * 6, o1 = this.slotOf(j + 1) * 6;
    const h2 = h * h;
    for (let c = 0; c < 2; c++) {
      const p0 = b[o0 + c], p1 = b[o1 + c];
      const V0 = b[o0 + 2 + c] * h, V1 = b[o1 + 2 + c] * h;
      const A0 = b[o0 + 4 + c] * h2, A1 = b[o1 + 4 + c] * h2;
      const D = p1 - p0;
      const c3 = 10 * D - 6 * V0 - 4 * V1 - 1.5 * A0 + 0.5 * A1;
      const c4 = -15 * D + 8 * V0 + 7 * V1 + 1.5 * A0 - A1;
      const c5 = 6 * D - 3 * V0 - 3 * V1 - 0.5 * A0 + 0.5 * A1;
      out[c] = p0 + f * (V0 + f * (0.5 * A0 + f * (c3 + f * (c4 + f * c5))));
      const v0 = b[o0 + 2 + c], dv = b[o1 + 2 + c] - v0;
      const m0 = b[o0 + 4 + c] * h, m1 = b[o1 + 4 + c] * h;
      const q2 = 3 * dv - 2 * m0 - m1, q3 = m0 + m1 - 2 * dv;
      out[2 + c] = v0 + f * (m0 + f * (q2 + f * q3));
      out[4 + c] = (m0 + f * (2 * q2 + f * 3 * q3)) / h;
    }
    return out;
  }

  /** The largest speed among the samples held. */
  maxSpeed() {
    let m = 0;
    for (let j = 0; j < this.n; j++) {
      const o = this.slotOf(j) * 6;
      const v2 = this.buf[o + 2] ** 2 + this.buf[o + 3] ** 2;
      if (v2 > m) m = v2;
    }
    return Math.sqrt(m);
  }
}

/**
 * Fills a history from a function of time, state(t, out), for the times t0, t0+h, ...
 * up to and including t1 (as near as whole steps reach).
 */
export function fillHistory(hist, state, t0, t1) {
  const s = new Float64Array(6);
  hist.reset(t0);
  const steps = Math.round((t1 - t0) / hist.h);
  for (let i = 0; i <= steps; i++) {
    state(t0 + i * hist.h, s);
    hist.push(s[0], s[1], s[2], s[3], s[4], s[5]);
  }
  return hist;
}
