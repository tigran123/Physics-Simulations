// The page's end of a pane: the engine is somewhere else (a worker, as a rule), and this
// asks it for pictures and keeps the last few it has sent.
//
// Where a worker cannot be had (an old browser, or ?worker=0 in the address) the same
// service runs here on the page's own thread, a picture at a time between frames.

import { Service } from './physics/service.js';

const KEEP = 12;              // pictures kept, either side of the one shown

/** Where a pane's service is (physics/service.js): in a worker of its own, or, where none can be had, here. */
export class Link {
  /** take(message): one has come from it.  `own`: run on this thread, no worker. */
  constructor(take, own = false) {
    this.take = take;
    this.local = null;
    this.worker = null;
    if (!own && typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e) => this.take(e.data);
        // A worker that will not load: carry on without it, from the last thing asked.
        this.worker.onerror = () => { this.worker.terminate(); this.worker = null; this.#here(); if (this.last) this.say(this.last); };
      } catch { this.worker = null; }
    }
    if (!this.worker) this.#here();
  }

  get threaded() { return !!this.worker; }

  #here() {
    this.local = new Service((message) => this.take(message));
    const again = new MessageChannel();
    let waiting = false;
    this.pump = () => { if (waiting || !this.local.busy) return; waiting = true; again.port2.postMessage(0); };
    again.port1.onmessage = () => { waiting = false; this.local.tick(); this.pump(); };
  }

  say(message) {
    if (message.make) this.last = message;                 // what to begin from again, if the worker fails
    if (this.worker) this.worker.postMessage(message);
    else if (this.local) { this.local.handle(message); this.pump(); }
  }

  /** No more of it: the worker is let go. */
  close() { if (this.worker) this.worker.terminate(); this.worker = null; this.local = null; }
}

export class Runner {
  /** onPicture(picture): one has come.  `own`: run on this thread, no worker. */
  constructor(onPicture, own = false) {
    this.onPicture = onPicture;
    this.epoch = 0;
    this.pictures = new Map();           // k → picture, of this epoch
    this.first = null;                   // the picture of the beginning, kept however far time has gone
    this.latest = null;
    this.lastTarget = null;
    this.awaiting = false; this.next = null;           // a beginning asked for and not yet answered; and the one to ask for after it
    this.link = new Link((picture) => this.#take(picture), own);
  }

  get threaded() { return this.link.threaded; }
  /** Whether the graphics card carries this pane's state (cardrunner.js): not here. */
  get onCard() { return false; }
  /** The texture the state is in, where the card carries it. */
  get texture() { return null; }

  #say(message) { this.link.say(message); }

  #take(picture) {
    if (picture.epoch !== this.epoch) return;
    this.pictures.set(picture.k, picture);
    this.latest = picture;
    if (picture.k === 0) this.first = picture;
    if (this.awaiting) {
      this.awaiting = false;
      if (this.next) { const request = this.next; this.next = null; this.#begin(request); }
    }
    this.onPicture(picture);
  }

  /**
   * A beginning: an engine made from a description, or the engine in hand begun again
   * with another state.  While a slider or a packet is being dragged these are asked for
   * faster than they can be answered, so one is out at a time, and of those asked for
   * meanwhile only the last is sent on.
   */
  #begin(request) {
    if (this.awaiting) {
      // Another state for an engine that is itself still to be made is that engine with that state.
      const waits = this.next && this.next.make;
      this.next = request.state && waits ? { epoch: request.epoch, make: { ...waits, state: request.state } } : request;
      return;
    }
    this.epoch = request.epoch; this.pictures.clear(); this.latest = null; this.lastTarget = 0;
    this.awaiting = true;
    this.#say(request);
  }

  /** Begin with this description of an engine. */
  make(config, epoch) { this.#begin({ epoch, make: config }); }

  /** The same engine from the beginning with another state. */
  state(state, epoch) { this.#begin({ epoch, state }); }

  /** No more of it: the worker is let go. */
  close() { this.link.close(); this.pictures.clear(); }

  /** The moment the page shows: a state on the card is taken there (cardrunner.js); pictures made elsewhere are there already. */
  show() {}

  /** Whether the current of W is to come with each picture. */
  flow(on) { this.wantsFlow = on; this.#say({ epoch: this.epoch, flow: on }); }

  /** Ask for picture k; pictures on the way to it come as they are made. */
  target(k) {
    if (k === this.lastTarget) return;
    this.lastTarget = k;
    this.#say({ epoch: this.epoch, target: k });
  }

  /** Forget pictures far from the one shown. */
  prune(shown) {
    for (const k of this.pictures.keys()) if (Math.abs(k - shown) > KEEP) this.pictures.delete(k);
  }

  /** The furthest picture in hand going `dir` (+1 or −1) from k without a gap; k itself if it is not here. */
  reach(k, dir) {
    let at = k;
    while (this.pictures.has(at + dir)) at += dir;
    return at;
  }
}
