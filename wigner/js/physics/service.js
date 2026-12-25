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
// x, p, x, p, …, or null.

import { create } from './engine.js';

/** Every so many pictures the state is looked at for waves too fine, and the steps to a picture looked at again. */
export const AUDIT = 32;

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
    this.ms = 0;
  }

  /** Whether there is a picture still to be made. */
  get busy() { return !!this.engine && this.engine.k !== this.target; }

  handle(msg) {
    if (msg.epoch !== undefined && msg.epoch < this.epoch) return;
    if (msg.make) {
      this.epoch = msg.epoch;
      this.engine = create(msg.make);
      this.#begin();
    } else if (msg.state && this.engine) {
      this.epoch = msg.epoch;
      this.engine.restart(msg.state);
      this.#begin();
    }
    if (msg.target !== undefined && msg.epoch === this.epoch) this.target = msg.target;
  }

  #begin() {
    this.target = 0;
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

  #send() {
    const e = this.engine, W = new Float32Array(e.W);
    const m = e.marginals(), rho = new Float32Array(m.rho), eta = new Float32Array(m.eta);
    const curve = e.curve ? e.curve.packed() : null;
    this.post({
      epoch: this.epoch, k: e.k, t: e.t, W, rho, eta, curve,
      obs: e.observe(), fine: this.fine, steps: e.steps, error: e.error, ms: this.ms,
    }, curve ? [W.buffer, rho.buffer, eta.buffer, curve.buffer] : [W.buffer, rho.buffer, eta.buffer]);
  }
}
