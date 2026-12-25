// The page's end of a pane whose state the graphics card carries: a Runner's face
// (runner.js) with a Card behind it (render/card.js) in place of an engine in a worker.
//
// The worker is still there, and makes what is worked out once: the first state, and
// the tables of cosines and sines for each length of step (physics/cardtables.js, by
// way of physics/service.js).  Everything else happens on the card, at the page's word,
// and a worker's runner and this one differ in one thing that follows from that.  A
// worker makes pictures ahead and the page shows them as their moment comes.  The card
// keeps one state, the one on the screen: show(k) takes it to the moment the page has
// come to, and reach() says how far it can be taken in a frame.
//
// How many steps a picture takes is settled as engine.js settles it, by halving: a
// picture in n steps beside the same in 2n, n doubled while they differ and while
// doubling helps.  The trial states are made on the card and compared there; the tables
// for each trial's step are asked of the worker, so settling waits for them, and while
// it waits the state stands still.
//
// A first state for a lattice of thousands a side takes the worker a tenth of a second
// to a second and more, and a packet being dragged, or a slider of the scene, asks for
// one at every move.  So at each beginning the same state is made here at once on a
// lattice of 256, and shown until the worker's comes: the picture follows the hand, and
// the lattice it will be carried on follows as it can.

import { Link } from './runner.js';
import { AUDIT, ARROWS, MOST_STILL } from './physics/service.js';
import { Card } from './render/card.js';
import { Grid } from './physics/grid.js';
import { kinetic } from './physics/propagator.js';
import { physical, defaults } from './physics/scenes.js';
import { sums, fromSums, densities } from './physics/observables.js';
import { make } from './physics/states.js';
import { cardSums } from './physics/cardtables.js';
import { TOLERANCE, MOST_STEPS, STILL } from './physics/characteristics.js';

const SPARE = 12;             // milliseconds of a frame the card may be given for this pane's pictures
const MOST = 8;               // and pictures, never more
const MEANWHILE = 256;        // the lattice a beginning is shown on until the worker has made it on its own

export class CardRunner {
  /**
   * onPicture(picture): one has been made.  `gl`: the context the picture is drawn in
   * (plane.js).  `own`: no worker, the making on this thread.  onFail(n): the card has
   * not the room for a lattice of n a side.
   */
  constructor(onPicture, gl, own = false, onFail = () => {}) {
    this.onPicture = onPicture; this.gl = gl; this.onFail = onFail;
    this.epoch = 0;
    this.gen = 0;                        // engines made: a table is of an engine
    this.pictures = new Map();           // the picture of the moment the state stands at, and no other
    this.first = null; this.latest = null;
    this.awaiting = false; this.next = null;           // as in runner.js
    this.card = null;
    this.k = 0;                          // the moment the state stands at
    this.steps = 1; this.error = 0;
    this.settled = false; this.settling = false;
    this.meanwhile = false;              // whether what is shown is a beginning made here, the card's own still to come
    this.meanwhiles = 0;                 // how many beginnings have been shown so: for the check
    this.coarse = null;                  // the small lattice such a beginning is made on
    this.raise = false;                  // whether the next settling may only raise the steps: in mid-run, not at a beginning
    this.fine = { x: 0, p: 0 };
    this.cost = 0;                       // milliseconds a picture takes, of late
    this.waiting = new Map();            // a table asked for → who waits for it
    this.config = null;
    this.link = new Link((message) => this.#take(message), own);
  }

  get threaded() { return this.link.threaded; }
  get onCard() { return true; }
  /** The lattice's side, once there is a state. */
  get n() { return this.card ? this.card.n : 0; }
  /**
   * The texture the state is in: of rows (render/cardshaders.js).  It is not the same
   * texture from one picture to the next; and there is none while a beginning is shown
   * that the card has not been given yet.
   */
  get texture() { return this.card && this.first && !this.meanwhile ? this.card.texture : null; }

  // ---- Beginnings

  #begin(request) {
    if (this.awaiting) {
      const waits = this.next && this.next.make;
      this.next = request.state && waits ? { ...this.next, epoch: request.epoch, make: { ...waits, state: request.state } } : request;
      return;
    }
    this.epoch = request.epoch; this.pictures.clear(); this.latest = null;
    this.settled = false; this.settling = false;
    this.awaiting = true;
    if (request.make) {
      // Another engine: what the numbers are reckoned by, here, and no table of the last one is this one's.
      const { scene, params = defaults(scene), mass = 1, hbar = 1, c = null, n } = request.make;
      this.config = request.make;
      this.scene = physical(scene, params, mass, c);
      this.grid = new Grid({ x: this.scene.box.x, p: this.scene.box.p, nx: n });
      this.kin = kinetic(mass, c === null ? Infinity : c);
      this.hbar = hbar; this.dt = this.scene.dt;
      this.gen++;
      this.waiting.clear();
      this.coarse = null;
      if (this.card) this.card.keep([]);
    } else this.config = { ...this.config, state: request.state };
    if (this.grid.nx > MEANWHILE) this.#meanwhile();
    this.link.say({ ...request, card: true, gen: this.gen });
  }

  /** The beginning, made here on a small lattice, as a picture: to be shown until the worker's own comes. */
  #meanwhile() {
    const { scene, kin, hbar } = this, { mass = 1 } = this.config;
    const grid = this.coarse ??= new Grid({ x: scene.box.x, p: scene.box.p, nx: MEANWHILE });
    const W = make(grid, this.config.state ?? { kind: 'packet', ...scene.packet }, {
      hbar, wrap: scene.wrap, centre: scene.centre, m: mass, omega: scene.omega ?? 1 / mass,
    });
    const s = sums(grid, W), { rho, eta } = densities(grid, s, new Float32Array(grid.nx), new Float32Array(grid.np));
    const picture = { epoch: this.epoch, k: 0, t: 0, n: grid.nx, W: new Float32Array(W), rho, eta, curve: null, flow: null,
                      obs: fromSums(grid, s, { T: kin.T, U: scene.U, hbar }), fine: { x: 0, p: 0 }, steps: 1, error: 0, ms: 0 };
    this.meanwhile = true; this.meanwhiles++;
    this.pictures.set(0, picture);
    this.first = this.latest = picture;
    this.onPicture(picture);
  }

  /** Begin with this description of an engine. */
  make(config, epoch) { this.#begin({ epoch, make: config }); }
  /** The same engine from the beginning with another state. */
  state(state, epoch) { this.#begin({ epoch, state }); }

  #take(message) {
    if (message.table) {
      if (message.gen !== this.gen || !this.card) return;
      const { kind, factor } = message.table, key = `${kind}:${factor}`;
      this.card.table(message.table);
      const waits = this.waiting.get(key);
      this.waiting.delete(key);
      if (waits) waits.ok();
      return;
    }
    if (message.epoch !== this.epoch || !message.first) return;
    const f = message.first;
    this.awaiting = false;
    if (!this.card || this.card.n !== f.n) {
      if (this.card) this.card.dispose();
      this.card = null;
      try { this.card = new Card(this.gl, f.n); } catch (err) { this.first = null; this.onFail(f.n, err); return; }
    }
    this.card.load(f.W);
    this.meanwhile = false;
    this.k = 0; this.steps = 1; this.error = 0; this.settled = false; this.settling = false; this.raise = false;
    this.fine = this.card.fineness();
    this.top = f.top;
    if (this.wantsFlow) this.#chords();
    const picture = { epoch: this.epoch, k: 0, t: 0, n: f.n, W: null, top: f.top, rho: f.rho, eta: f.eta, curve: null, flow: this.#flow(),
                      obs: f.obs, fine: this.fine, steps: 1, error: 0, ms: 0 };
    this.pictures.set(0, picture);
    this.first = this.latest = picture;
    if (this.next) { const request = this.next; this.next = null; this.#begin(request); }
    this.onPicture(picture);
  }

  // ---- The steps to a picture

  /** A table the card has not: asked of the worker, and a promise of it.  Null if it is there. */
  #want(kind, factor) {
    if (this.card.has(kind, factor)) return null;
    const key = `${kind}:${factor}`;
    let waits = this.waiting.get(key);
    if (!waits) {
      waits = {};
      waits.promise = new Promise((ok) => { waits.ok = ok; });
      this.waiting.set(key, waits);
      this.link.say({ gen: this.gen, table: { kind, factor } });
    }
    return waits.promise;
  }
  /** The tables for a picture in m steps. */
  #tables(m) {
    const dt = this.dt / m;
    return Promise.all([this.#want('T', dt), this.#want('T', dt / 2), this.#want('U', dt)].filter(Boolean));
  }

  /**
   * Engine.calibrate(), on the card.  With `raise` the number is never brought down.
   * Between its waits for tables the state is whole, and stands at its moment.
   */
  async #settle(raise) {
    const { card, epoch, dt } = this, mine = () => this.epoch === epoch && this.card === card;
    this.settling = true;
    let n = raise ? this.steps : 1;
    await this.#tables(n); await this.#tables(2 * n);
    if (!mine()) return;
    card.save();
    card.trial(dt / n, n, 'a');                   // the coarse one,
    card.trial(dt / (2 * n), 2 * n, 'b');         // and the fine
    let d = card.misfit();
    while (d > TOLERANCE && 2 * n <= MOST_STEPS) {
      await this.#tables(4 * n);
      if (!mine()) return;
      card.swap();                                // the fine is now 'a', and a finer one is made for 'b'
      card.trial(dt / (4 * n), 4 * n, 'b');
      const next = card.misfit();
      if (next > STILL * d) break;                // halving the step did not help: it is not the step
      n *= 2; d = next;
    }
    this.steps = n; this.error = (4 / 3) * d;
    card.keep([dt / n, dt / (2 * n)]);
    card.setStep(dt / n);
    this.settled = true; this.settling = false;
  }

  // ---- The clock

  /**
   * How far the state can be taken this frame, going `dir` from k: no way at all while
   * there is no state or its steps are being settled; never past a moment at which the
   * steps are looked at again.
   */
  reach(k, dir) {
    // (A beginning asked for and not yet answered: what the card holds is the state before it.)
    if (this.awaiting || !this.first || !this.card || this.k !== k) return k;
    if (!this.settled) {
      if (!this.settling) {
        this.#settle(this.raise).catch((err) => { this.settling = false; this.first = null; this.onFail(this.n, err); });
      }
      return k;
    }
    let can = this.cost > 0 ? Math.max(1, Math.min(MOST, Math.floor(SPARE / this.cost))) : 1;
    if (dir > 0) can = Math.min(can, AUDIT - (((k % AUDIT) + AUDIT) % AUDIT));
    return k + dir * can;
  }

  /** The state taken to moment k, a picture at a time, each told to the page. */
  show(k) {
    const { card } = this;
    if (this.awaiting || !card || !this.first || !this.settled || k === this.k) return;
    const dir = Math.sign(k - this.k);
    while (this.k !== k) {
      const began = performance.now();
      card.advance(this.steps, dir < 0);
      this.k += dir;
      const { rows, cols } = card.sums();          // which waits for the card
      const ms = performance.now() - began;
      this.cost = this.cost ? 0.8 * this.cost + 0.2 * ms : ms;
      // As a worker's service does: every so often the state is looked at for waves too fine, and its steps again.
      if (this.k % AUDIT === 0) {
        this.fine = card.fineness();
        if (dir > 0) { this.settled = false; this.raise = true; }
      }
      this.#picture(rows, cols, ms);
      if (!this.settled) break;
    }
  }

  #picture(rows, cols, ms) {
    const { grid } = this, s = cardSums(grid, rows, cols);
    const { rho, eta } = densities(grid, s, new Float32Array(grid.nx), new Float32Array(grid.np));
    const picture = {
      epoch: this.epoch, k: this.k, t: this.k * this.dt, n: grid.nx, W: null, top: this.top, rho, eta, curve: null, flow: this.#flow(),
      obs: fromSums(grid, s, { T: this.kin.T, U: this.scene.U, hbar: this.hbar }),
      fine: this.fine, steps: this.steps, error: this.error, ms,
    };
    this.pictures.clear();
    this.pictures.set(this.k, picture);
    this.latest = picture;
    this.onPicture(picture);
  }

  /** W as the card has it, a row to a momentum: for the check. */
  read() { return this.card ? this.card.read() : null; }

  // ---- The current of W

  /** The current at the state as it stands, if it is wanted and the card has what it takes to reckon it. */
  #flow() {
    const { card, kin } = this;
    if (!this.wantsFlow || !card || this.meanwhile || !card.flows(kin.relativistic)) return null;
    return card.flow(this.grid, { relativistic: kin.relativistic, mass: this.config.mass ?? 1 }, ARROWS, MOST_STILL);
  }
  /** The chords' slopes the current is made of, asked of the worker; and when they are here, the picture in hand again, with it. */
  #chords() {
    const { gen } = this, asked = [this.#want('JU', 0), this.kin.relativistic ? this.#want('JT', 0) : null].filter(Boolean);
    if (asked.length) Promise.all(asked).then(() => { if (this.gen === gen) this.#again(); });
  }
  /** The picture in hand told again, with the current or without: as a service sends its picture again (service.js). */
  #again() {
    const now = this.pictures.get(this.k);
    if (this.awaiting || this.meanwhile || !now || !this.card) return;
    const picture = { ...now, flow: this.#flow() };
    this.pictures.set(this.k, picture);
    this.latest = picture;
    if (this.first === now) this.first = picture;
    this.onPicture(picture);
  }
  /** Whether the current of W is to come with each picture. */
  flow(on) {
    if (on === !!this.wantsFlow) return;
    this.wantsFlow = on;
    if (on && this.card && this.first) this.#chords();
    this.#again();
  }

  // What a worker's runner is asked, and this one has no use for: it makes no pictures ahead and keeps none.
  target() {}
  prune() {}

  close() {
    this.link.close();
    if (this.card) this.card.dispose();
    this.card = null; this.first = null;
    this.pictures.clear();
    this.epoch = -1;                     // whatever is still on its way is nobody's
  }
}
