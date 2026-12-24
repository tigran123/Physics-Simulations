// The pond on the page: a finger on water, following the path of the charge; or several
// fingers, one to a charge.  A charge of the lead's sign has a finger that presses, one
// of the other sign a finger that lifts.  The water itself is physics/water.js; this
// keeps a pond of the right size under the pane it is shown in, feeds it the fingers'
// paths, and paints its surface.  The box of water goes where the lead's finger goes.
//
// The pond is kept on the graphics card where the card is quick enough at it (pondgl.js),
// which allows eight times the cells; otherwise, or when asked (?pond=cpu), in
// JavaScript, and only painted by the card.  Either way it is the same pond with the same
// methods, and selftest() holds the card's against JavaScript's.

import { Pond, waterSeconds, slowestWave } from '../physics/water.js';
import { PondGL, Surface, pondPrograms, pondSpeed, showSurface } from './pondgl.js';
import { PALETTE } from './palette.js';

const IN_JAVASCRIPT = 1 << 15;      // how many cells the pond may have there; on the card, up to eight times as many
const FEWEST = 1 << 13;
const PASSES = 60;            // about what a frame asks of the card for the pond, in runs of a program
const AFFORD = 6;             // and the milliseconds they may take
const SPAN = 16;              // how much of the past, in the simulator's time, a new pond is given
const COARSE = 4;             // samples of the history to one step of the pond while it is given that past
const EVERY = 4;              // steps of the pond to one pass of the sponge
const SELDOM = 16;            // the same while the past is replayed: there is no one to see a reflection

/** Squeezes any size into 0..1: straight at first, then ever slower (as in shaders.js). */
const tone = (x) => x / (1 + x);

export class PondMap {
  constructor(canvas, wanted = 'gpu') {
    this.canvas = canvas;
    this.engine = 'cpu';          // who keeps the pond: 'gpu' or 'cpu'
    this.cells = IN_JAVASCRIPT;
    this.gl = null; this.programs = null; this.surface = null;
    this.pond = null;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    const programs = pondPrograms(gl);
    this.wanted = wanted;
    this.chosen = false;
    if (programs) {
      this.gl = gl; this.programs = programs;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.pond = null; this.surface = null; this.key = ''; this.programs = null; });
      canvas.addEventListener('webglcontextrestored', () => { this.programs = pondPrograms(gl); });
    } else {
      if (gl) {
        // A canvas that has given a WebGL context will not give another kind: a fresh one in its place.
        this.canvas = canvas.cloneNode(false);
        canvas.replaceWith(this.canvas);
      }
      this.ctx = this.canvas.getContext('2d');
    }
    this.slow = 0;
    this.small = document.createElement('canvas');     // the pond's own cells, one pixel each, where no card paints them
    this.key = '';
    this.tau = 1;             // seconds of the water's time to one unit of the simulator's
    this.slowest = 0;         // the slowest wave on this water, cm/s
    this.last = [[0, 0]];     // where each finger was at the last sample, in the simulator's units
    this.count = 0;
  }

  /**
   * Settles, the first time a pond is wanted, who is to keep it.  The card does if it can
   * and is quick enough: it is tried on grids of the sizes a pond may have, and given the
   * largest it gets through, some sixty times, in the time a frame can spare for it.
   * (A card that is not a card, the software renderer of a browser without one, is some
   * forty times slower at this than JavaScript.)
   */
  choose() {
    this.chosen = true;
    const { gl, programs } = this;
    if (this.wanted === 'cpu' || !programs || !programs.keeps) return;
    const quick = (nx, ny) => PASSES * (this.speed = pondSpeed(gl, programs, nx, ny)) <= AFFORD;
    if (quick(256, 256)) this.cells = quick(512, 256) ? (quick(512, 512) ? 1 << 18 : 1 << 17) : 1 << 16;
    else if (quick(256, 128)) this.cells = 1 << 15;
    else return;
    this.engine = 'gpu';
  }

  /**
   * Makes the pond the pane and the water call for, if it is not that already: a box
   * twice the pane each way, in as many cells as may be had.  True if a new one was made.
   */
  fit(sim) {
    if (this.gl && !this.programs) return false;                      // the card has lost everything for the moment
    if (!this.chosen) this.choose();
    const { view, square, depth } = sim.water;
    const W = (view.w / view.scale) * square, H = (view.h / view.scale) * square;        // the pane, cm
    let best = null;
    for (let nx = 64; nx <= 1024; nx *= 2) for (let ny = 64; ny <= 1024; ny *= 2) {
      if (nx * ny > this.cells) continue;
      const dx = Math.max((2 * W) / nx, (2 * H) / ny);
      if (!best || dx < best.dx) best = { nx, ny, dx };
    }
    const key = [best.nx, best.ny, best.dx.toPrecision(6), depth, square, sim.n].join();
    if (key === this.key) return false;
    this.key = key;
    const { nx, ny, dx } = best;
    this.slowest = slowestWave(depth).c;
    this.tau = waterSeconds(square, depth, sim.n);
    this.dt = sim.hist.h * this.tau;
    this.options = { depth, patch: Math.max(0.2 * square, 2.2 * dx), speed: 1.6 * this.slowest };
    if (this.pond && this.pond.dispose) this.pond.dispose();
    if (this.surface) { this.surface.dispose(); this.surface = null; }
    this.heights = new Float64Array(nx * ny);
    if (this.engine === 'gpu') this.pond = new PondGL(this.gl, this.programs, nx, ny, dx, this.options);
    else {
      this.pond = new Pond(nx, ny, dx, this.options);
      if (this.gl) this.surface = new Surface(this.gl, nx, ny);
      else {
        this.small.width = nx; this.small.height = ny;
        this.image = this.small.getContext('2d').createImageData(nx, ny);
      }
    }
    return true;
  }

  /** The fingers' places at sample j of the histories, in cm: one for each charge, the lead's first. */
  places(sim, j) {
    const sq = sim.water.square;
    return sim.charges.map(({ hist }) => { const o = hist.slotOf(j) * 6; return [hist.buf[o] * sq, hist.buf[o + 1] * sq]; });
  }

  /** Whether charge i's finger presses (+1) or lifts (−1): as its sign is the lead's or not. */
  push(sim, i) { return sim.charges[i].sign * sim.charges[0].sign; }

  /**
   * Moves the box, by whole cells, to where it should be for a finger at (fx, fy) cm:
   * under the camera, the pane in its middle.  But the finger must never be in the
   * sponge, which would eat its dimple and send the loss out as waves: if it is beyond
   * the pane's edge (as it is for a moment before the camera cuts ahead, and as it was
   * in a past that is being replayed), the box goes with it by as much.  True if the box
   * had to go farther than a shift can take it without leaving the water behind.
   */
  aim(sim, fx, fy, jump = false) {
    const { view, square } = sim.water, pond = this.pond;
    const cx = view.cx * square, cy = view.cy * square;
    const over = (d, half) => (d > half ? d - half : d < -half ? d + half : 0);
    const wantX = cx + over(fx - cx, (0.5 * view.w / view.scale) * square);
    const wantY = cy + over(fy - cy, (0.5 * view.h / view.scale) * square);
    const mx = Math.round((wantX - (pond.ox + 0.5 * pond.nx * pond.dx)) / pond.dx);
    const my = Math.round((wantY - (pond.oy + 0.5 * pond.ny * pond.dx)) / pond.dx);
    if (jump) { pond.ox += mx * pond.dx; pond.oy += my * pond.dx; return false; }
    if (Math.abs(mx) > pond.nx / 8 || Math.abs(my) > pond.ny / 8) return true;
    if (mx || my) pond.shift(mx, my);
    return false;
  }

  /**
   * Begins the pond afresh under the camera, and gives it the last `span` units of the
   * finger's past, in longer steps than it will take from here on (the oscillators are
   * exact over any step; only the finger's path is coarser).
   *
   * Before that past the finger is taken to have moved uniformly, as the charge is
   * before its history begins, and the water to have settled to that; but with a wake,
   * if it has one, that fades out over two units of time behind it (Pond.steady says
   * how), since the wake it would truly have is as long as the pond is wide and longer.
   * The past then replayed draws the wake out again.  A pond begun at rest instead sends
   * out a splash, which the field beside it, having the whole past, does not have.
   */
  restart(sim, span = SPAN) {
    const { hist, charges } = sim, pond = this.pond, sq = sim.water.square;
    const newest = hist.n - 1;
    let j = Math.max(0, newest - COARSE * Math.floor(Math.min(newest, span / hist.h) / COARSE));
    let p = this.places(sim, j);
    this.aim(sim, p[0][0], p[0][1], true);
    const perSecond = sq / this.tau;
    pond.steady(charges.map((c, i) => {
      const o = c.hist.slotOf(j) * 6;
      return [p[i][0], p[i][1], c.hist.buf[o + 2] * perSecond, c.hist.buf[o + 3] * perSecond, this.push(sim, i)];
    }), 0.5 / this.tau);
    pond.setStep(COARSE * this.dt);
    for (let done = 1; j + COARSE <= newest; j += COARSE, done++) {
      const q = this.places(sim, j + COARSE);
      pond.step(p.map((a, i) => [a[0], a[1], q[i][0], q[i][1], this.push(sim, i)]));
      if (done % SELDOM === 0) pond.absorb(SELDOM * COARSE * this.dt);
      p = q;
      // A leap in the path (a motion begun again within this past): the water of before is no use.
      if (this.aim(sim, p[0][0], p[0][1])) { this.aim(sim, p[0][0], p[0][1], true); pond.reset(p.map((a, i) => [a[0], a[1], this.push(sim, i)])); }
    }
    pond.setStep(this.dt);
    this.last = p.map((a) => [a[0] / sq, a[1] / sq]);
    this.count = 0;
  }

  /** The histories have one more sample: the pond goes one step on, the fingers with it. */
  advance(sim) {
    const { charges } = sim, sq = sim.water.square, last = this.last;
    const now = charges.map(({ hist }) => { const o = hist.slotOf(hist.n - 1) * 6; return [hist.buf[o], hist.buf[o + 1]]; });
    // Half a grid square in one step is not a motion but a new beginning; so is another number of fingers.
    if (now.length !== last.length || now.some((a, i) => Math.hypot(a[0] - last[i][0], a[1] - last[i][1]) > 0.5)) { this.restart(sim); return; }
    this.pond.step(now.map((a, i) => [last[i][0] * sq, last[i][1] * sq, a[0] * sq, a[1] * sq, this.push(sim, i)]));
    this.last = now;
    if (++this.count % EVERY === 0) this.pond.absorb(EVERY * this.dt);
  }

  /** Keeps the box under the camera: by whole cells while it glides, afresh when it cuts. */
  follow(sim) {
    const sq = sim.water.square;
    if (this.aim(sim, this.last[0][0] * sq, this.last[0][1] * sq)) this.restart(sim, SPAN / 4);
  }

  /** For the check: the lowest and the highest of the surface, and how much of it is off the level. */
  stats() {
    const h = this.pond.heights(this.heights);
    let least = Infinity, greatest = -Infinity, stirred = 0, finite = true;
    for (let m = 0; m < h.length; m++) {
      const v = h[m];
      if (!Number.isFinite(v)) finite = false;
      if (v < least) least = v;
      if (v > greatest) greatest = v;
      if (Math.abs(v) > 0.01) stirred++;
    }
    return { least, greatest, stirred: stirred / h.length, finite, cells: [this.pond.nx, this.pond.ny], engine: this.engine, speed: this.speed };
  }

  /**
   * Told how long the last frame took, in milliseconds: when frames are slow for a
   * while, the next pond made has half the cells.  (It is not made finer again: a new
   * pond is a new beginning for the water, and one is enough.)
   */
  tune(ms) {
    // (A quarter of a second is not a frame the pond made slow: a window the browser has
    // throttled, a tab that slept.  Counted, such frames halved the pond again and again.)
    if (ms > 250) return;
    if (ms > 30) this.slow += ms > 80 ? 5 : ms > 45 ? 2 : 1; else if (ms < 22) this.slow = 0;
    if (this.slow > 40 && this.cells > FEWEST) { this.cells >>= 1; this.slow = 0; }
  }

  /**
   * Runs one short script through a pond on the card and through one in JavaScript, of
   * the size and the water now in use, and compares the two surfaces: the greatest
   * difference, as a fraction of the dimple's depth.  The script has a finger in steady
   * motion that then turns, a second that lifts where the first presses and goes its own
   * way, the sponge three times, and a move of the box.
   */
  selftest() {
    if (!this.programs || !this.programs.keeps) return { skipped: 'this browser\'s card cannot keep a pond' };
    if (!this.pond) return { skipped: 'no pond' };
    const { nx, ny, dx } = this.pond, dt = this.dt;
    const ponds = [new PondGL(this.gl, this.programs, nx, ny, dx, this.options), new Pond(nx, ny, dx, this.options)];
    const surfaces = ponds.map((p) => {
      const x = 0.5 * nx * dx, y = 0.5 * ny * dx, v = 0.6 * this.slowest;
      const x2 = 0.4 * nx * dx, w = -0.4 * v;
      p.setStep(dt);
      p.steady([[x, y, v, 0, 1], [x2, 0.56 * ny * dx, 0, w, -1]]);
      let px = x, py = y, py2 = 0.56 * ny * dx;
      for (let i = 1; i <= 24; i++) {
        const a = 0.08 * i, qx = px + v * dt * Math.cos(a), qy = py + v * dt * Math.sin(a), qy2 = py2 + w * dt;
        p.step([[px, py, qx, qy, 1], [x2, py2, x2, qy2, -1]]);
        px = qx; py = qy; py2 = qy2;
        if (i % 8 === 0) p.absorb(8 * dt);
        if (i === 12) p.shift(3, -2);
      }
      return p.heights();
    });
    ponds[0].dispose();
    let worst = 0, worstAt = 0, points = 0;
    const every = Math.max(1, Math.floor((nx * ny) / 2500));
    for (let m = 0; m < nx * ny; m += every) {
      const d = Math.abs(surfaces[0][m] - surfaces[1][m]);
      points++;
      if (!(d <= worst)) { worst = d; worstAt = m; }
    }
    return { worst, worstAt: [worstAt % nx, Math.floor(worstAt / nx)], points, cells: [nx, ny] };
  }

  /** Paints the surface: crests one colour, troughs the other, and light from the upper left. */
  draw(sim) {
    const { view, square } = sim.water, { pond, canvas } = this, { nx, ny, dx } = pond;
    const w = Math.max(1, Math.round(view.w)), h = Math.max(1, Math.round(view.h));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const c = PALETTE[sim.theme], back = c.back, up = c.crest, down = c.trough;
    const gain = 8 * Math.pow(10, sim.show.gain);        // waves are a few hundredths of the dimple: they are what is to be seen
    if (this.gl) {
      const origin = [view.sx(pond.ox / square), view.h - view.sy(pond.oy / square)], cell = (dx / square) * view.scale;
      const look = { gain, slope: square / dx, back, crest: up, trough: down, light: c.light, relief: c.relief };
      if (this.engine === 'gpu') pond.show(w, h, origin, cell, look);
      else {
        this.surface.send(pond.heights(this.heights));
        showSurface(this.gl, this.programs.show, this.surface.texture, nx, ny, w, h, origin, cell, look);
      }
      return;
    }
    // No WebGL 2 at all: the cells are painted here, one pixel each, and the canvas stretches them.
    const ctx = this.ctx, light = c.light === 1;
    const hts = pond.heights(this.heights), px = this.image.data;
    const slope = 0.5 * square / dx;              // heights per grid square
    for (let j = 0; j < ny; j++) {
      const row = (ny - 1 - j) * nx * 4, above = ((j + 1) % ny) * nx, below = ((j + ny - 1) % ny) * nx;
      for (let i = 0; i < nx; i++) {
        const m = j * nx + i, v = hts[m], t = tone(Math.abs(v) * gain), base = v > 0 ? up : down;
        // The same two-way scale as the field's (shaders.js): a tint on paper, a glow in the dark.
        let r, g, b;
        if (light) {
          const k = Math.pow(t, 0.72);
          r = back[0] + (base[0] - back[0]) * k; g = back[1] + (base[1] - back[1]) * k; b = back[2] + (base[2] - back[2]) * k;
        } else {
          const wh = 0.5 * t * t * t;
          r = back[0] + ((base[0] + (1 - base[0]) * wh) * 0.92 - back[0]) * t;
          g = back[1] + ((base[1] + (1 - base[1]) * wh) * 0.92 - back[1]) * t;
          b = back[2] + ((base[2] + (1 - base[2]) * wh) * 0.92 - back[2]) * t;
        }
        // Relief: a slope that faces the light is lit, one that faces away is in shade.
        const sx = (hts[j * nx + (i + 1) % nx] - hts[j * nx + (i + nx - 1) % nx]) * slope;
        const sy = (hts[above + i] - hts[below + i]) * slope;
        const lit = Math.tanh(1.2 * gain * (sx - sy) * 0.7071);       // the light is up and to the left: (−1, 1)
        const to = lit > 0 ? 1 : 0, a = c.relief * Math.abs(lit);
        r += (to - r) * a; g += (to - g) * a; b += (to - b) * a;
        const o = row + i * 4;
        px[o] = 255 * r; px[o + 1] = 255 * g; px[o + 2] = 255 * b; px[o + 3] = 255;
      }
    }
    this.small.getContext('2d').putImageData(this.image, 0, 0);
    // Grid point (i, j) is the middle of its pixel.
    const x0 = view.sx((pond.ox - 0.5 * dx) / square), y0 = view.sy((pond.oy + (ny - 0.5) * dx) / square);
    const scale = (dx / square) * view.scale;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.small, x0, y0, nx * scale, ny * scale);
  }
}
