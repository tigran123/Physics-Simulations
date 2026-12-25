// What a pane's worker does, apart from being a worker: keeps one engine, takes it
// picture by picture toward the picture it has been asked for, and sends each one back.
// It has no worker in it, so that Node can test it and so that a page without workers
// can run it on its own thread (runner.js).
//
// Messages in, any of these fields:
//
//   { epoch, make }     a description of an engine (engine.js): begin with that
//   { epoch, state }    the same engine from the beginning with another state
//   { epoch, target }   the picture to go to, forward or back
//   { epoch, flow }     whether the current of W is wanted with each picture (current.js)
//
// And for a pane whose state the graphics card carries (render/card.js), which wants of
// JavaScript only what is worked out once:
//
//   { epoch, make, card: true, gen }   the engine is made, on the lattice, and not run:
//                                      what comes back is { epoch, first }, the first
//                                      state as the card takes it, with its numbers
//                                      (cardtables.js); and after { epoch, state } too
//   { gen, table: { kind, factor } }   → { gen, table }, the turns of a part of a step
//                                      (kinds 'T' and 'U'), or the chords' slopes the
//                                      current is made of ('JU', 'JT').  `gen` counts
//                                      the engines made: a table is of an engine,
//                                      whatever state it began from since
//
// `epoch` counts the beginnings.  The page raises it at each, and a message of an earlier
// one is of a picture nobody is waiting for: it is dropped, here and there.
//
// A picture out:
//
//   { epoch, k, t, W, rho, eta, curve, obs, fine, steps, error, ms }
//
// W and the two densities as 32-bit numbers, for a texture and two curves, and handed
// over, not copied; the numbers in `obs` in double, as the engine reckons them.  `curve`
// is the classical engine's own: the curve it carries round the packet (tracer.js), as
// x, p, x, p, …, or null.  `flow`, when it is wanted: { n, J, still }, the current at n
// by n places spread evenly over the box, as Jx, Jp, Jx, Jp, … a row to a momentum, and
// the places where it stands still as x, p, turns, x, p, turns, …

import { create, Engine } from './engine.js';
import { stagnation } from './current.js';
import { first, table, chords } from './cardtables.js';

/** Every so many pictures the state is looked at for waves too fine, and the steps to a picture looked at again. */
export const AUDIT = 32;
/** The current is sent at so many places a side, and no more standing places than this. */
export const ARROWS = 32, MOST_STILL = 300;

const clock = () => (typeof performance === 'undefined' ? Date.now() : performance.now());

export class Service {
  /** post(message, transfer) is how a picture leaves. */
  constructor(post) {
    this.post = post;
    this.engine = null;
    this.epoch = -1;
    this.target = 0;
    this.fine = { x: 0, p: 0 };
    this.settled = false;          // whether the steps to a picture have been settled for the state in hand
    this.flow = false;             // whether the current is sent with each picture
    this.ms = 0;
    this.card = false;             // whether the engine is only made here, for the graphics card to run
    this.gen = -1;
  }

  /** Whether there is a picture still to be made. */
  get busy() { return !!this.engine && this.engine.k !== this.target; }

  handle(msg) {
    if (msg.table) {
      if (this.card && this.engine && msg.gen === this.gen) {
        // The turns of a part of a step; or, for the current, its chords' slopes.
        const { kind, factor } = msg.table;
        const t = kind === 'T' || kind === 'U' ? table(this.engine.prop, kind, factor) : chords(this.engine.flowing(), kind);
        if (t) this.post({ gen: this.gen, table: t }, [t.data.buffer]);
      }
      return;
    }
    if (msg.epoch !== undefined && msg.epoch < this.epoch) return;
    if (msg.make) {
      this.epoch = msg.epoch;
      this.card = !!msg.card; this.gen = msg.gen ?? -1;
      this.engine = this.card ? new Engine({ ...msg.make, quantum: true }) : create(msg.make);
      this.#begin();
    } else if (msg.state && this.engine) {
      this.epoch = msg.epoch;
      this.engine.restart(msg.state);
      this.#begin();
    }
    if (msg.target !== undefined && msg.epoch === this.epoch) this.target = msg.target;
    // The current, wanted or no longer: the picture in hand is sent again, with it or without.
    if (msg.flow !== undefined && msg.flow !== this.flow) { this.flow = msg.flow; if (this.engine && !this.card && !msg.make && !msg.state) this.#send(); }
  }

  #begin() {
    this.target = 0;
    if (this.card) {
      // The state goes to the card and is not kept here: at a lattice of thousands a side it is no small thing.
      const f = first(this.engine);
      this.engine.W = null;
      this.post({ epoch: this.epoch, first: f }, [f.W.buffer, f.rho.buffer, f.eta.buffer]);
      return;
    }
    this.settled = false;          // settled when the first step is asked for: a state being dragged about is not stepped
    this.fine = this.engine.fineness();
    this.ms = 0;
    this.#send();
  }

  /** One picture toward the target, and off it goes.  Returns whether there are more to make. */
  tick() {
    const e = this.engine;
    if (!e || e.k === this.target) return false;
    const began = clock(), forward = this.target > e.k;
    if (!this.settled) { e.calibrate(); this.settled = true; }
    e.advance(forward ? 1 : -1);
    if (e.k % AUDIT === 0) {
      this.fine = e.fineness();
      if (forward) e.calibrate({ raise: true });
    }
    this.#send();
    this.ms = clock() - began;           // what a picture costs, the sending of it too: told with the next
    return this.busy;
  }

  /** The current, thinned to what a picture of arrows wants. */
  #flow() {
    const e = this.engine, { nx, np } = e.grid, { Jx, Jp } = e.current(), n = ARROWS, J = new Float32Array(2 * n * n);
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const g = Math.floor(((b + 0.5) * np) / n) * nx + Math.floor(((a + 0.5) * nx) / n);
      J[2 * (b * n + a)] = Jx[g]; J[2 * (b * n + a) + 1] = Jp[g];
    }
    const found = stagnation(e.grid, Jx, Jp).slice(0, MOST_STILL), still = new Float32Array(3 * found.length);
    found.forEach((s, i) => { still[3 * i] = s.x; still[3 * i + 1] = s.p; still[3 * i + 2] = s.turns; });
    return { n, J, still };
  }

  #send() {
    const e = this.engine, W = new Float32Array(e.W);
    const m = e.marginals(), rho = new Float32Array(m.rho), eta = new Float32Array(m.eta);
    const curve = e.curve ? e.curve.packed() : null;
    this.post({
      epoch: this.epoch, k: e.k, t: e.t, W, rho, eta, curve, flow: this.flow ? this.#flow() : null,
      obs: e.observe(), fine: this.fine, steps: e.steps, error: e.error, ms: this.ms,
    }, curve ? [W.buffer, rho.buffer, eta.buffer, curve.buffer] : [W.buffer, rho.buffer, eta.buffer]);
  }
}
