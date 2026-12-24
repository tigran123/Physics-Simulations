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
//
// A motion may be of several charges at once: a scene.  What makeMotion returns is always
// a Scene, of one part or of up to MAX_CHARGES; each part is one of the motions below
// with a history of its own, and a sign, which is the sign of its charge against the
// first one's.  The first part is the lead: the charge the numbers are about.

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
  bump:     { params: { beta: { min: 0.05, max: 0.95, step: 0.01, def: 0.5 },
                        amp:  { min: 0.1, max: 2, step: 0.05, def: 1 } } },
  harmonic: { params: { beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.4 },
                        amp:  { min: 0.1, max: 3, step: 0.05, def: 0.5 } } },
  circular: { params: { beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.5 },
                        radius: { min: 0.2, max: 3, step: 0.05, def: 1 } } },
  // The charge here is an electron, whatever it was before.  `nucleus` is a switch (a
  // `flag`: 1 or 0): whether the nucleus is a charge too, with a field, or only a dot.
  atom:     { params: { loss: { min: 0, max: 3, step: 0.05, def: 1 },
                        nucleus: { min: 0, max: 1, step: 1, def: 1, flag: true, remake: true, digits: 0 } },
              particle: 'electron' },
  hyperbolic: { params: { accel: { min: 0.1, max: 2, step: 0.05, def: 0.4 } } },
  random:   { params: { beta: { min: 0.1, max: 0.95, step: 0.01, def: 0.7 } } },

  // Several charges.  A slider marked `remake` changes how many there are, and the scene
  // is made anew when it moves; `digits` is how its number is written.  `alt` is a switch
  // (a `flag`, as the atom's is): the charges of a row or a ring all of one sign, or plus
  // and minus by turns.  (A slider's name
  // is its name in the address too, where `count` is taken: it is the number of lines.)
  dipole:   { params: {} },
  hertz:    { params: { beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.4 },
                        amp:  { min: 0.1, max: 3, step: 0.05, def: 0.5 },
                        gap:  { min: 0, max: 3, step: 0.05, def: 0 } } },
  pair:     { params: { beta: { min: 0.1, max: 0.95, step: 0.01, def: 0.6 },
                        tau:  { min: 0.2, max: 3, step: 0.05, def: 0.4 } } },
  // The sources' wavelength is 2π·amp/β: 2.1 as they come, and their spacing is one
  // wavelength.  Four of them are then a row three wavelengths long, which sends a beam
  // as wide as itself straight out to each side for farther than the screen reaches.
  sources:  { params: { charges: { min: 2, max: 4, step: 1, def: 2, remake: true, digits: 0 },
                        beta: { min: 0.02, max: 0.95, step: 0.01, def: 0.3 },
                        amp:  { min: 0.05, max: 1, step: 0.01, def: 0.1 },
                        sep:  { min: 0.5, max: 6, step: 0.05, def: 2.1 },
                        phase: { min: -180, max: 180, step: 5, def: 0, digits: 0 },
                        alt:  { min: 0, max: 1, step: 1, def: 0, flag: true, remake: true, digits: 0 } },
              show: { map: 's' } },
  // (No faster than 0.8 c: beyond that the charges' fronts are thinner than the grid the
  // lines of several are followed through can show, and the lines go wrong.)
  ring:     { params: { charges: { min: 1, max: 4, step: 1, def: 2, remake: true, digits: 0 },
                        beta: { min: 0.02, max: 0.8, step: 0.01, def: 0.5 },
                        radius: { min: 0.2, max: 3, step: 0.05, def: 1 },
                        alt:  { min: 0, max: 1, step: 1, def: 0, flag: true, remake: true, digits: 0 } } },
};

export const PRESET_IDS = ['free', 'uniform', 'kink', 'bump', 'harmonic', 'circular', 'atom', 'hyperbolic', 'random', 'cherenkov'];
/** The scenes of several charges. */
export const SCENE_IDS = ['dipole', 'hertz', 'pair', 'sources', 'ring'];
export const ALL_IDS = [...PRESET_IDS, ...SCENE_IDS];
/** No scene has more charges than this (the shader's loop, render/shaders.js, is as long). */
export const MAX_CHARGES = 4;

export function defaults(id) {
  const p = {};
  for (const [name, d] of Object.entries(PRESETS[id].params)) p[name] = d.def;
  return p;
}

/** The motion of one charge. */
function single(id) {
  switch (id) {
    case 'uniform': case 'cherenkov': return new Cruise(false);
    case 'kink': return new Cruise(true);
    case 'harmonic': return new Harmonic();
    case 'circular': return new Circular();
    case 'atom': return new Atom();
    case 'hyperbolic': return new Hyperbolic();
    case 'bump': return new Bump();
    case 'random': return new Random();
    default: return new Free();
  }
}

/**
 * The motion called `id`, as a scene.  `p` is its sliders' values, wanted here only for
 * how many charges there are to be.
 */
export function makeMotion(id, p = defaults(id)) {
  switch (id) {
    // A plus and a minus two units apart, at rest until one is pulled.
    case 'dipole':
      return new Scene([{ motion: new Free([-1, 0]) }, { motion: new Free([1, 0]), sign: -1 }]);
    // Hertz's dipole: a plus and a minus swinging against each other along y, each the
    // other's mirror image in the x axis.  With no gap between their middles they pass
    // through each other twice a swing, and the dipole's moment through nothing.
    case 'hertz':
      return new Scene([{ motion: new Harmonic() }, { motion: new Harmonic(), sign: -1 }], {
        axis: [0, 0, 0, 1],
        layout([a, b], q) {
          a.motion.y0 = q.gap / 2;
          b.motion.y0 = -q.gap / 2; b.motion.flip = -1; b.motion.theta = a.motion.theta;
        },
      });
    // A plus and a minus that part from one point, stop, come back and meet.
    case 'pair':
      return new Scene([{ motion: new Shuttle(1) }, { motion: new Shuttle(-1), sign: -1 }], { axis: [0, 0, 1, 0] });
    // Charges in a row along y, alike or plus and minus by turns, swinging along the row,
    // each a phase step behind the one below it: an aerial of several elements.  Along the row, because that is the way
    // such a charge does not radiate: what the row sends goes out to the sides, where
    // there is something to see.
    case 'sources':
      return new Scene(Array.from({ length: p.charges }, (x, i) => ({ motion: new Harmonic(), sign: p.alt && i % 2 ? -1 : 1 })), {
        axis: [0, 0, 0, 1],
        layout(parts, q) {
          const n = parts.length, lead = parts[0].motion;
          parts.forEach(({ motion }, i) => {
            motion.y0 = (i - (n - 1) / 2) * q.sep;
            if (i) motion.theta = lead.theta - (i * q.phase * Math.PI) / 180;
          });
        },
      });
    // Charges evenly round one circle, alike or plus and minus by turns.
    case 'ring':
      return new Scene(Array.from({ length: p.charges }, (x, i) => ({ motion: new Circular(), sign: p.alt && i % 2 ? -1 : 1 })), {
        layout(parts) {
          const n = parts.length, lead = parts[0].motion;
          parts.forEach(({ motion }, i) => { if (i) motion.theta = lead.theta + (TWO_PI * i) / n; });
        },
      });
    // The classical atom, with its nucleus a charge of the other sign at rest in the
    // middle, or (the switch off) with the electron's field alone and the nucleus a dot.
    case 'atom':
      return new Scene(p.nucleus ? [{ motion: new Atom() }, { motion: new Rest(0, 0), sign: -1 }] : [{ motion: new Atom() }]);
    default:
      return new Scene([{ motion: single(id) }]);
  }
}

/**
 * One motion or several, each with a history of its own, begun and stepped together.
 *
 * What the lead's motion can do, the scene can: be pulled by the pointer, turn round its
 * circle, show a nucleus.  `axis`, if given, is [x, y, ux, uy]: a point and a direction
 * of the one straight line all the charges stay on, which is what lets their field lines
 * be drawn from a formula (flux.js).  `layout`, if given, is told the parts and the
 * sliders before every start, and puts the parts where the sliders say.
 */
export class Scene {
  constructor(parts, { axis = null, layout = null } = {}) {
    this.parts = parts.map(({ motion, sign = 1 }) => ({ motion, sign }));
    this.lead = this.parts[0].motion;
    this.axis = axis;
    this.layout = layout;
    this.held = 0;                       // the part the pointer has hold of
    if (this.parts.some((part) => part.motion.pull)) {
      this.pull = (x, y) => this.parts[this.held].motion.pull(x, y);
    }
    if (this.lead.turn) {
      this.turn = (dir) => { for (const { motion } of this.parts) motion.turn(dir); };
    }
    // A nucleus to be drawn as a dot: one that is not a charge of the scene.
    if (this.lead.nucleus && this.parts.length === 1) this.nucleus = this.lead.nucleus;
  }
  get restartOnChange() { return this.lead.restartOnChange; }
  /** The angular frequency of what repeats, if anything does. */
  get om() { return this.lead.om; }
  get dir() { return this.lead.dir; }
  set dir(d) { for (const { motion } of this.parts) if ('dir' in motion) motion.dir = d; }

  /** `hists`: a history for each part, in order; a scene of one part may be given its history bare. */
  start(hists, t, p) {
    const hs = Array.isArray(hists) ? hists : [hists];
    if (this.layout) this.layout(this.parts, p);
    this.parts.forEach(({ motion }, i) => motion.start(hs[i], t, p));
  }
  step(hists, t, p) {
    const hs = Array.isArray(hists) ? hists : [hists];
    this.parts.forEach(({ motion }, i) => motion.step(hs[i], t, p));
  }
  /**
   * Everything the motions carry from one step to the next (where each is in its swing,
   * its turn, its programme; where the pointer is pulling), as a copy to be kept; and
   * load() puts such a copy back.  With the histories restored beside it (undo.js) that
   * is the scene as it was.
   */
  save() { return this.parts.map(({ motion }) => kept(motion)); }
  load(state) { this.parts.forEach(({ motion }, i) => putBack(motion, state[i])); }

  /**
   * The pointer, at (x, y), takes hold of the nearest charge that can be pulled; where
   * the charges are is in their histories.  Returns which part that is.
   */
  grab(hists, x, y) {
    let best = Infinity;
    this.parts.forEach(({ motion }, i) => {
      if (!motion.pull) return;
      const h = hists[i], o = h.slotOf(h.n - 1) * 6, d = Math.hypot(h.buf[o] - x, h.buf[o + 1] - y);
      if (d < best) { best = d; this.held = i; }
    });
    return this.held;
  }
}

/** A copy of what an object holds in numbers, down through what it is made of; what it can do is left out. */
function kept(x) {
  if (ArrayBuffer.isView(x)) return x.slice();
  if (Array.isArray(x)) return x.map(kept);
  if (x && typeof x === 'object') {
    const o = {};
    for (const k of Object.keys(x)) if (typeof x[k] !== 'function') o[k] = kept(x[k]);
    return o;
  }
  return x;
}
/** Puts such a copy back into the object it was taken of, in place. */
function putBack(into, from) {
  for (const k of Object.keys(from)) {
    const v = from[k];
    if (ArrayBuffer.isView(v)) into[k].set(v);
    else if (v && typeof v === 'object') putBack(into[k], v);
    else into[k] = v;
  }
}

/** At rest at (x, y), for good. */
class Rest {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  get restartOnChange() { return false; }
  start(hist, t) { atRest(hist, t, this.x, this.y); }
  step(hist) { return hist.push(this.x, this.y, 0, 0, 0, 0); }
}

/** At rest until dragged; the pointer pulls it through a spring (dynamics.js). */
class Free {
  constructor(at = [0, 0]) {
    this.at = at;                        // where it rests until it is pulled
    this.charge = new DraggedCharge();
    this.s = new Float64Array(6);
  }
  start(hist, t, p, at = this.at) {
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
 * Out from the origin along x to REACH, a rest there, back, a rest at home, and again.
 * `flip` = −1 is its mirror image, going the other way: the two together are a pair that
 * parts and meets.
 *
 * Cruise follows a wanted speed and arrives near enough.  That will not do here: a plus
 * and a minus that come to rest a hair apart are a dipole, and their field does not
 * vanish.  So this motion is a programme written out in full.  The speed is taken up
 * over the time τ along the smooth step
 *
 *     s(u) = 35u⁴ − 84u⁵ + 70u⁶ − 20u⁷,      u from 0 to 1,
 *
 * whose slope is 140 u³(1 − u)³: it begins and ends with no acceleration, and none of
 * the acceleration's first two rates of change either, and it covers exactly half of
 * what full speed would; then the speed is held at β; then laid down the same way.  The way out is therefore
 * β(τ + the time at full speed), which is made REACH, and the way back is the way out
 * reversed.  At home the charge is at 0 exactly, at rest exactly.
 *
 * New values of the sliders are taken up when it next leaves home.
 */
class Shuttle {
  constructor(flip = 1) { this.flip = flip; }
  get restartOnChange() { return false; }
  start(hist, t, p) {
    atRest(hist, t, 0, 0);
    this.take(p);
    this.clock = this.total - 1;          // it first leaves a moment after the start
  }
  take(p) {
    this.beta = p.beta;
    this.tau = Math.min(p.tau, Shuttle.REACH / p.beta);     // no longer than leaves the full speed some time
    this.go = Shuttle.REACH / p.beta + this.tau;            // one way: τ up, REACH/β − τ at speed, τ down
    this.total = 2 * (this.go + Shuttle.REST);
  }
  /** Place, speed and acceleration a time c into the way out: into `out`. */
  out(c, out) {
    const { beta, tau, go } = this;
    const ramp = (u) => u * u * u * u * (35 + u * (-84 + u * (70 - 20 * u)));         // s
    const gone = (u) => u * u * u * u * u * (7 + u * (-14 + u * (10 - 2.5 * u)));     // ∫ s
    const push = (u) => { const w = u * (1 - u); return 140 * w * w * w; };           // s′
    if (c < tau) {
      const u = c / tau;
      out[0] = beta * tau * gone(u); out[1] = beta * ramp(u); out[2] = (beta * push(u)) / tau;
    } else if (c <= go - tau) {
      out[0] = beta * (c - 0.5 * tau); out[1] = beta; out[2] = 0;
    } else {
      const u = (go - c) / tau;
      out[0] = Shuttle.REACH - beta * tau * gone(u); out[1] = beta * ramp(u); out[2] = (-beta * push(u)) / tau;
    }
    return out;
  }
  step(hist, t, p) {
    this.clock += hist.h;
    if (this.clock >= this.total) { this.clock -= this.total; this.take(p); }
    const c = this.clock, f = this.flip, s = Shuttle.s;
    if (c < this.go) { this.out(c, s); return hist.push(f * s[0], 0, f * s[1], 0, f * s[2], 0); }
    if (c < this.go + Shuttle.REST) return hist.push(f * Shuttle.REACH, 0, 0, 0, 0, 0);
    const back = c - this.go - Shuttle.REST;
    // the way out, run backwards: the same places, the speed reversed, the acceleration as it was
    if (back < this.go) { this.out(this.go - back, s); return hist.push(f * s[0], 0, -f * s[1], 0, f * s[2], 0); }
    return hist.push(0, 0, 0, 0, 0, 0);
  }
}
Shuttle.REACH = 3;      // how far from home it goes
Shuttle.REST = 7;       // and how long it rests at each end
Shuttle.s = new Float64Array(3);

/**
 * Up and down along y:  y = y₀ + f A sin θ,  θ̇ = ω = β/A,  so that β is the greatest
 * speed.  A steady motion: `start` writes it into the whole history, and is called again,
 * the phase kept, when a slider moves.  The middle y₀ and the sense f = ±1 are for the
 * scenes of several charges, which set them, and θ, before each start; alone it swings
 * about the origin.
 */
class Harmonic {
  constructor() { this.theta = 0; this.y0 = 0; this.flip = 1; }
  get restartOnChange() { return true; }
  start(hist, t, p) {
    this.amp = p.amp; this.om = p.beta / p.amp;
    const n = hist.cap;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) this.push(hist, this.theta + this.om * (i - (n - 1)) * hist.h);
  }
  push(hist, th) {
    const A = this.flip * this.amp, om = this.om;
    return hist.push(0, this.y0 + A * Math.sin(th), 0, A * om * Math.cos(th), 0, -A * om * om * Math.sin(th));
  }
  step(hist) {
    this.theta = (this.theta + this.om * hist.h) % TWO_PI;
    return this.push(hist, this.theta);
  }
}

/**
 * Round a circle of radius R at the steady speed β, anticlockwise (dir = +1) or clockwise
 * (dir = −1).  Steady, as Harmonic is, until it is told to turn round.  Then it does on
 * its circle what Cruise does on its line: the rapidity of the motion along the circle
 * (v = tanh η, anticlockwise positive) follows the wanted one as a critically damped
 * spring follows its rest point.  The charge slows, stops and goes back the other way in
 * about TURN of time; it never leaves the circle, never jumps, and is never faster than
 * β.  What the turn does to the field goes out as a shell, as a stop's does.
 *
 *     velocity      v t̂                    t̂ = (−sin θ, cos θ),   θ̇ = v/R
 *     acceleration  v̇ t̂ − (v²/R) r̂        r̂ = (cos θ, sin θ),    v̇ = (1 − v²) η̇
 */
class Circular {
  constructor() { this.theta = 0; this.dir = 1; this.eta = 0; this.etaDot = 0; }
  get restartOnChange() { return true; }
  start(hist, t, p) {
    this.radius = p.radius; this.beta = p.beta; this.om = p.beta / p.radius;
    this.eta = this.dir * Math.atanh(p.beta); this.etaDot = 0;
    const n = hist.cap, w = this.dir * this.om;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) this.push(hist, this.theta + w * (i - (n - 1)) * hist.h, this.dir * p.beta, 0);
  }
  /** From now on, round the other way: +1 anticlockwise, −1 clockwise. */
  turn(dir) { this.dir = dir; }
  /** The state at the angle th, with the speed v along the circle and its rate of change. */
  push(hist, th, v, vDot) {
    const R = this.radius, c = Math.cos(th), s = Math.sin(th), inward = (v * v) / R;
    return hist.push(R * c, R * s, -v * s, v * c, -vDot * s - inward * c, vDot * c - inward * s);
  }
  step(hist) {
    const h = hist.h, R = this.radius, target = this.dir * Math.atanh(this.beta);
    if (this.eta === target && this.etaDot === 0) {          // steady: the slider's speed, exactly
      const v = this.dir * this.beta;
      this.theta = (this.theta + (v / R) * h) % TWO_PI;
      return this.push(hist, this.theta, v, 0);
    }
    // Turning.  The spring's equation solved exactly over the step, and Simpson's rule
    // for the angle gone through, ∫ tanh η dt / R: as Cruise does.
    const om = 4 / Circular.TURN;
    const e0 = this.eta - target, c1 = this.etaDot + om * e0;
    const at = (dt) => target + (e0 + c1 * dt) * Math.exp(-om * dt);
    const etaMid = at(0.5 * h), eta1 = at(h);
    this.theta = (this.theta + ((h / 6) * (Math.tanh(this.eta) + 4 * Math.tanh(etaMid) + Math.tanh(eta1))) / R) % TWO_PI;
    this.etaDot = (this.etaDot - om * c1 * h) * Math.exp(-om * h);
    this.eta = eta1;
    // Arrived, to the last figure a number holds: the motion is the steady one again.
    if (Math.abs(this.eta - target) < 1e-13 && Math.abs(this.etaDot) < 1e-13) { this.eta = target; this.etaDot = 0; }
    const v = Math.tanh(this.eta);
    return this.push(hist, this.theta, v, (1 - v * v) * this.etaDot);
  }
}
Circular.TURN = 1.2;    // about how long a turn takes: the time light takes over 1.2 grid squares

/**
 * At rest, and every so often one smooth move away and back along y:
 *
 *     y = A (1 − s²)⁴,   s = (t − t₀)/W,   −1 < s < 1,
 *
 * a bell in time that begins and ends, with its first three derivatives, at nothing: the
 * charge is truly at rest before and after.  Its greatest speed is 1.904 A/W (at
 * s² = 1/7), so the slider for that speed sets how long the move takes.  A new amplitude
 * or speed is taken up at the next move, not in the middle of one.
 */
class Bump {
  get restartOnChange() { return false; }
  start(hist, t, p) {
    atRest(hist, t, 0, 0);
    this.take(p);
    this.clock = this.every - 1;          // the first move begins a moment after the start
  }
  take(p) {
    this.amp = p.amp;
    this.W = (Bump.PEAK * p.amp) / p.beta;
    this.every = 2 * this.W + Bump.REST;
  }
  step(hist, t, p) {
    this.clock += hist.h;
    if (this.clock >= this.every) { this.clock -= this.every; this.take(p); }
    const s = this.clock / this.W - 1;
    if (s >= 1) return hist.push(0, 0, 0, 0, 0, 0);
    const A = this.amp, W = this.W, q = 1 - s * s, q2 = q * q;
    return hist.push(0, A * q2 * q2, 0, (-8 * A * s * q2 * q) / W, 0, (8 * A * q2 * (7 * s * s - 1)) / (W * W));
  }
}
Bump.PEAK = 8 * Math.sqrt(1 / 7) * (6 / 7) ** 3;      // 1.904: the greatest of |d/ds (1 − s²)⁴|
Bump.REST = 7;                                         // the rest between two moves

/**
 * A charge under a constant force: hyperbolic motion,  (x − x₀)² − t² = b²,  b = 1/g,
 * with g the acceleration the charge itself feels, the same at every moment.  It comes
 * in from the right at nearly the speed of light, turns, and leaves the way it came.
 *
 * Nearly: the force is taken to act only while the charge is slower than Hyperbolic.TOP.
 * It arrives at that speed, uniformly, and leaves at it.  A force that had acted for ever
 * would have the charge arbitrarily close to light speed in the past, and the field ahead
 * of it now comes from that past.
 *
 * One pass, from −T to T, then again.
 */
class Hyperbolic {
  get restartOnChange() { return true; }
  start(hist, t, p) {
    const b = this.b = 1 / p.accel, top = Hyperbolic.TOP;
    const gamma = 1 / Math.sqrt(1 - top * top);
    this.tauF = b * top * gamma;                  // the force acts for |τ| < tauF,
    this.xF = b * (gamma - 1);                    // that is, within this distance of the turn
    // T is when the charge is FAR beyond the turning point: off any screen.
    this.T = this.xF >= Hyperbolic.FAR
      ? Math.sqrt((Hyperbolic.FAR + b) ** 2 - b * b)
      : this.tauF + (Hyperbolic.FAR - this.xF) / top;
    this.tau = -this.T;
    const n = hist.cap;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) this.push(hist, this.tau + (i - (n - 1)) * hist.h);
  }
  push(hist, tau) {
    const b = this.b;
    if (Math.abs(tau) > this.tauF) {
      const v = Math.sign(tau) * Hyperbolic.TOP;
      return hist.push(Hyperbolic.TURN + this.xF + Hyperbolic.TOP * (Math.abs(tau) - this.tauF), 0, v, 0, 0, 0);
    }
    const s = Math.sqrt(b * b + tau * tau);
    return hist.push(Hyperbolic.TURN + s - b, 0, tau / s, 0, (b * b) / (s * s * s), 0);
  }
  step(hist, t, p) {
    this.tau += hist.h;
    if (this.tau > this.T) { this.start(hist, t, p); return hist.slotOf(hist.n - 1); }
    return this.push(hist, this.tau);
  }
}
Hyperbolic.TURN = -5;       // where it turns round
Hyperbolic.FAR = 17;        // how far beyond that a pass begins and ends
Hyperbolic.TOP = 0.985;     // the speed it comes in and goes out at

/**
 * The classical atom: an electron held in orbit by a nucleus fixed at the origin, losing
 * to radiation the energy Liénard's formula says it radiates, and so spiralling in.
 *
 *     dp/dt = −K r̂/r²  −  λ P v/v²,     P = (2/3) γ⁶ [a² − (v × a)²]
 *
 * with a the acceleration the nucleus alone would give (the loss is small against the
 * pull, and reckoning it from the pull alone is the usual way out of its being a force
 * that depends on its own effect).  The second term is a drag that takes energy at the
 * rate λP.  For a real atom λ would make the fall take a hundred thousand turns; here
 * LOSS makes it a few, and the slider scales that.  At the nucleus it begins again.
 */
class Atom {
  constructor() {
    this.q = new Float64Array(4);       // x, y, px, py
    this.k = [0, 1, 2, 3].map(() => new Float64Array(4));
    this.w = new Float64Array(4);
    this.f = new Float64Array(2);
    this.nucleus = [0, 0];
  }
  get restartOnChange() { return false; }
  start(hist, t) {
    // A steady circle up to now, as if it had not been radiating; the loss begins here.
    const R = Atom.R0, beta = Atom.B0, om = beta / R, g = 1 / Math.sqrt(1 - beta * beta);
    const n = hist.cap;
    hist.reset(t - (n - 1) * hist.h);
    for (let i = 0; i < n; i++) {
      const th = om * (i - (n - 1)) * hist.h, c = Math.cos(th), sn = Math.sin(th);
      hist.push(R * c, R * sn, -beta * sn, beta * c, -beta * om * c, -beta * om * sn);
    }
    this.q[0] = R; this.q[1] = 0; this.q[2] = 0; this.q[3] = g * beta;
  }
  /** The force on the electron at q: into f; returns γ. */
  force(q, loss, f) {
    const x = q[0], y = q[1], px = q[2], py = q[3];
    const g = Math.sqrt(1 + px * px + py * py), vx = px / g, vy = py / g;
    const r2 = x * x + y * y, r3 = r2 * Math.sqrt(r2);
    const fx = (-Atom.K * x) / r3, fy = (-Atom.K * y) / r3;
    const vf = vx * fx + vy * fy;
    const ax = (fx - vx * vf) / g, ay = (fy - vy * vf) / g;
    const cross = vx * ay - vy * ax, g2 = g * g;
    const P = (2 / 3) * g2 * g2 * g2 * (ax * ax + ay * ay - cross * cross);
    const drag = (loss * Atom.LOSS * P) / Math.max(1e-12, vx * vx + vy * vy);
    f[0] = fx - drag * vx; f[1] = fy - drag * vy;
    return g;
  }
  rate(q, loss, d) {
    const g = this.force(q, loss, this.f);
    d[0] = q[2] / g; d[1] = q[3] / g; d[2] = this.f[0]; d[3] = this.f[1];
  }
  step(hist, t, p) {
    const { q, k, w } = this, h = hist.h, loss = p.loss;
    this.rate(q, loss, k[0]);
    for (let i = 0; i < 4; i++) w[i] = q[i] + 0.5 * h * k[0][i];
    this.rate(w, loss, k[1]);
    for (let i = 0; i < 4; i++) w[i] = q[i] + 0.5 * h * k[1][i];
    this.rate(w, loss, k[2]);
    for (let i = 0; i < 4; i++) w[i] = q[i] + h * k[2][i];
    this.rate(w, loss, k[3]);
    for (let i = 0; i < 4; i++) q[i] += (h / 6) * (k[0][i] + 2 * k[1][i] + 2 * k[2][i] + k[3][i]);
    const g = this.force(q, loss, this.f), vx = q[2] / g, vy = q[3] / g;
    // Fallen in: the atom is no more, and another begins.
    if (Math.hypot(q[0], q[1]) < Atom.FALLEN || vx * vx + vy * vy > 0.93 * 0.93) {
      this.start(hist, t);
      return hist.slotOf(hist.n - 1);
    }
    const vf = vx * this.f[0] + vy * this.f[1];
    return hist.push(q[0], q[1], vx, vy, (this.f[0] - vx * vf) / g, (this.f[1] - vy * vf) / g);
  }
}
Atom.R0 = 1.4;                                              // the first orbit's radius
Atom.B0 = 0.45;                                             // and speed
Atom.K = Atom.B0 ** 2 * Atom.R0 / Math.sqrt(1 - Atom.B0 ** 2);   // the pull that holds that orbit: γβ²r
Atom.LOSS = 0.04;
Atom.FALLEN = 0.2;

/**
 * Pulled about at random: the dragged charge of dynamics.js, with a pointer that leaps to
 * a new place every second or few.  The leaps come from a small generator of its own, so
 * that the motion is the same every time and can be tested.
 */
class Random {
  constructor() {
    this.charge = new DraggedCharge();
    this.s = new Float64Array(6);
  }
  get restartOnChange() { return false; }
  start(hist, t) {
    this.charge.place(0, 0);
    atRest(hist, t, 0, 0);
    this.seed = 0x2545f491;
    this.clock = 0; this.next = 0.5;
  }
  /** A number from 0 to 1, the next of a fixed series (mulberry32). */
  rand() {
    let z = (this.seed += 0x6d2b79f5);
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  }
  step(hist, t, p) {
    this.clock += hist.h;
    if (this.clock >= this.next) {
      this.charge.tx = Random.WIDE * (2 * this.rand() - 1);
      this.charge.ty = Random.HIGH * (2 * this.rand() - 1);
      this.next = this.clock + 0.8 + 3 * this.rand();
    }
    if (this.charge.vMax !== p.beta) this.charge.setVMax(p.beta);
    this.charge.step(hist.h);
    const s = this.charge.state(this.s);
    return hist.push(s[0], s[1], s[2], s[3], s[4], s[5]);
  }
}
Random.WIDE = 4; Random.HIGH = 2.4;     // the box the pointer leaps about in
