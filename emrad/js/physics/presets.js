// The motions on offer.  Each is a small object that knows how to fill the history up to
// a starting moment (`start`) and how to add the state one step later (`step`).
//
// What a slider does depends on the motion.  The speed of the straight-line motions is a
// thing the charge can change, so it changes it, smoothly, and radiates as it does.  The
// amplitude or radius of a steady oscillation is not: there the history is rewritten as
// if the new value had always held (`start` again, the phase kept), and the picture is
// at once the steady one for it.  What never happens is a jump of position or velocity
// inside one history: that would be a kick of infinite force, and the field would show it.
//
// Speeds are fractions of c, the light speed in vacuum; lengths and times are in the
// simulator's units, where c = 1.

import { DraggedCharge } from './dynamics.js';

const TWO_PI = 2 * Math.PI;

// Every motion fills the whole history at its start, even with a charge that has only
// stood still.  The exact field does not need it (before the oldest sample it takes the
// motion as uniform), but the history integral of field.js knows no more of the past
// than the history holds.
function atRest(hist, t, x, y) {
  const n = hist.cap;
  hist.reset(t - (n - 1) * hist.h);
  for (let i = 0; i < n; i++) hist.push(x, y, 0, 0, 0, 0);
}

/** What each motion can be told, with its range and where it starts. */
export const PRESETS = {
  free:     { params: {} },
  uniform:  { params: { beta: { min: 0, max: 0.99, step: 0.01, def: 0.8 } }, follow: true },
  // Uniform motion again, in a medium where it is faster than light: see main.js for
  // what choosing it sets besides the motion.
  cherenkov: { params: { beta: { min: 0, max: 0.99, step: 0.01, def: 0.95 } }, follow: true,
               medium: 1.33, show: { fronts: true, map: 'b' } },
  kink:     { params: { beta: { min: 0.1, max: 0.95, step: 0.01, def: 0.6 },
                        tau:  { min: 0.2, max: 3, step: 0.05, def: 0.4 } } },
  harmonic: { params: { beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.4 },
                        amp:  { min: 0.1, max: 3, step: 0.05, def: 0.5 } } },
  circular: { params: { beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.5 },
                        radius: { min: 0.2, max: 3, step: 0.05, def: 1 } } },
};

export const PRESET_IDS = Object.keys(PRESETS);

export function defaults(id) {
  const p = {};
  for (const [name, d] of Object.entries(PRESETS[id].params)) p[name] = d.def;
  return p;
}

export function makeMotion(id) {
  switch (id) {
    case 'uniform': case 'cherenkov': return new Cruise(false);
    case 'kink': return new Cruise(true);
    case 'harmonic': return new Harmonic();
    case 'circular': return new Circular();
    default: return new Free();
  }
}

/** At rest until dragged; the pointer pulls it through a spring (dynamics.js). */
class Free {
  constructor() {
    this.charge = new DraggedCharge();
    this.s = new Float64Array(6);
  }
  start(hist, t, p, at = [0, 0]) {
    this.charge.place(at[0], at[1]);
    atRest(hist, t, at[0], at[1]);
  }
  /** Where the pointer wants the charge. */
  pull(x, y) { this.charge.tx = x; this.charge.ty = y; }
  get restartOnChange() { return false; }
  step(hist, t, p) {
    this.charge.step(hist.h);
    const s = this.charge.state(this.s);
    return hist.push(s[0], s[1], s[2], s[3], s[4], s[5]);
  }
}

/**
 * Motion along x at a speed that follows a wanted one.  What follows is not the speed but
 * the rapidity η (v = tanh η), as a critically damped spring follows its rest point:
 *
 *     η̈ = ω² (η_wanted − η) − 2ω η̇,       a = (1 − v²) η̇
 *
 * so the speed changes smoothly, takes about `tau` to arrive, and cannot reach c.
 *
 * As "uniform" the wanted speed is the slider's.  As "kink" it is a programme: go right,
 * stop, go left, stop.  Each stop and each start sends out a shell of bent field lines as
 * thick as light goes in the time the change took; that shell is the radiation.
 */
class Cruise {
  constructor(shuttle) {
    this.shuttle = shuttle;
    this.x = 0; this.eta = 0; this.etaDot = 0;
    this.clock = 0;                      // time into the shuttle's cycle
  }
  get restartOnChange() { return false; }
  start(hist, t, p) {
    this.clock = 0; this.etaDot = 0;
    if (this.shuttle) {
      this.x = -Cruise.HALF; this.eta = 0;
      atRest(hist, t, this.x, 0);
    } else {
      this.x = 0; this.eta = Math.atanh(p.beta);
      const n = hist.cap;
      hist.reset(t - (n - 1) * hist.h);
      for (let i = 0; i < n; i++) hist.push(p.beta * (i - (n - 1)) * hist.h, 0, p.beta, 0, 0, 0);
    }
  }
  wanted(p) {
    if (!this.shuttle) return Math.atanh(p.beta);
    const go = (2 * Cruise.HALF) / p.beta, rest = Cruise.REST;
    const c = this.clock % (2 * (go + rest));
    if (c < go) return Math.atanh(p.beta);
    if (c < go + rest) return 0;
    if (c < 2 * go + rest) return -Math.atanh(p.beta);
    return 0;
  }
  step(hist, t, p) {
    const h = hist.h;
    const om = 4 / (this.shuttle ? p.tau : 1.2);
    const target = this.wanted(p);
    // The spring's equation solved exactly over the step, the wanted value held fixed.
    const e0 = this.eta - target, c1 = this.etaDot + om * e0;
    const at = (dt) => target + (e0 + c1 * dt) * Math.exp(-om * dt);
    const etaMid = at(0.5 * h), eta1 = at(h);
    // Simpson's rule for the distance gone, ∫ tanh η dt.
    this.x += (h / 6) * (Math.tanh(this.eta) + 4 * Math.tanh(etaMid) + Math.tanh(eta1));
    this.etaDot = (this.etaDot - om * c1 * h) * Math.exp(-om * h);
    this.eta = eta1;
    this.clock += h;
    const v = Math.tanh(eta1);
    return hist.push(this.x, 0, v, 0, (1 - v * v) * this.etaDot, 0);
  }
}
Cruise.HALF = 3.5;      // the shuttle runs between −HALF and +HALF, near enough
Cruise.REST = 7;        // and waits this long at each end, for the shell to get away

/**
 * Up and down along y:  y = A sin θ,  θ̇ = ω = β/A,  so that β is the greatest speed.
 * A steady motion: `start` writes it into the whole history, and is called again, the
 * phase kept, when a slider moves.
 */
class Harmonic {
  constructor() { this.theta = 0; }
  get restartOnChange() { return true; }
  start(hist, t, p) {
    this.amp = p.amp; this.om = p.beta / p.amp;
    const n = hist.cap;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) this.push(hist, this.theta + this.om * (i - (n - 1)) * hist.h);
  }
  push(hist, th) {
    const A = this.amp, om = this.om;
    return hist.push(0, A * Math.sin(th), 0, A * om * Math.cos(th), 0, -A * om * om * Math.sin(th));
  }
  step(hist) {
    this.theta = (this.theta + this.om * hist.h) % TWO_PI;
    return this.push(hist, this.theta);
  }
}

/** Round a circle of radius R, anticlockwise, at the steady speed β.  Steady, as Harmonic is. */
class Circular {
  constructor() { this.theta = 0; }
  get restartOnChange() { return true; }
  start(hist, t, p) {
    this.radius = p.radius; this.om = p.beta / p.radius;
    const n = hist.cap;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) this.push(hist, this.theta + this.om * (i - (n - 1)) * hist.h);
  }
  push(hist, th) {
    const R = this.radius, om = this.om;
    const c = Math.cos(th), s = Math.sin(th);
    return hist.push(R * c, R * s, -R * om * s, R * om * c, -R * om * om * c, -R * om * om * s);
  }
  step(hist) {
    this.theta = (this.theta + this.om * hist.h) % TWO_PI;
    return this.push(hist, this.theta);
  }
}
