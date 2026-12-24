// The pond on the page: a finger on water, following the path of the charge.  The water
// itself is physics/water.js; this keeps a pond of the right size under the pane it is
// shown in, feeds it the finger's path, and paints its surface.

import { Pond, waterSeconds, slowestWave } from '../physics/water.js';
import { PALETTE } from './palette.js';

const CELLS = 1 << 15;        // how many cells the pond may have when JavaScript does the work
const SPAN = 16;              // how much of the past, in the simulator's time, a new pond is given
const COARSE = 4;             // samples of the history to one step of the pond while it is given that past
const EVERY = 4;              // steps of the pond to one pass of the sponge

/** Squeezes any size into 0..1: straight at first, then ever slower (as in shaders.js). */
const tone = (x) => x / (1 + x);

export class PondMap {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.small = document.createElement('canvas');     // the pond's own cells, one pixel each
    this.pond = null;
    this.key = '';
    this.tau = 1;             // seconds of the water's time to one unit of the simulator's
    this.slowest = 0;         // the slowest wave on this water, cm/s
    this.lx = 0; this.ly = 0; // where the finger was at the last sample, in the simulator's units
    this.count = 0;
  }

  /**
   * Makes the pond the pane and the water call for, if it is not that already: a box
   * twice the pane each way, in as many cells as may be had.  True if a new one was made.
   */
  fit(sim) {
    const { view, square, depth } = sim.water;
    const W = (view.w / view.scale) * square, H = (view.h / view.scale) * square;        // the pane, cm
    let best = null;
    for (let nx = 64; nx <= 1024; nx *= 2) for (let ny = 64; ny <= 1024; ny *= 2) {
      if (nx * ny > CELLS) continue;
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
    this.pond = new Pond(nx, ny, dx, { depth, patch: Math.max(0.2 * square, 2.2 * dx), speed: 1.6 * this.slowest });
    this.heights = new Float64Array(nx * ny);
    this.small.width = nx; this.small.height = ny;
    this.image = this.small.getContext('2d').createImageData(nx, ny);
    return true;
  }

  /** The finger's place at sample j of the history, in cm. */
  place(sim, j) {
    const { hist } = sim, o = hist.slotOf(j) * 6, sq = sim.water.square;
    return [hist.buf[o] * sq, hist.buf[o + 1] * sq];
  }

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
   * before its history begins, and the water to have settled to that: unless it was
   * faster than the slowest wave, when what the water would have settled to is a wake
   * as long as the pond is wide, and the pond is begun at rest instead.
   */
  restart(sim, span = SPAN) {
    const { hist } = sim, pond = this.pond, sq = sim.water.square;
    const newest = hist.n - 1;
    let j = Math.max(0, newest - COARSE * Math.floor(Math.min(newest, span / hist.h) / COARSE));
    let p = this.place(sim, j);
    this.aim(sim, p[0], p[1], true);
    const o = hist.slotOf(j) * 6, perSecond = sq / this.tau;
    const vx = hist.buf[o + 2] * perSecond, vy = hist.buf[o + 3] * perSecond;
    if (Math.hypot(vx, vy) < 0.97 * this.slowest) pond.steady(p[0], p[1], vx, vy);
    else pond.reset(p[0], p[1]);
    pond.setStep(COARSE * this.dt);
    for (let done = 1; j + COARSE <= newest; j += COARSE, done++) {
      const q = this.place(sim, j + COARSE);
      pond.step(p[0], p[1], q[0], q[1]);
      if (done % EVERY === 0) pond.absorb(EVERY * COARSE * this.dt);
      p = q;
      // A leap in the path (a motion begun again within this past): the water of before is no use.
      if (this.aim(sim, p[0], p[1])) { this.aim(sim, p[0], p[1], true); pond.reset(p[0], p[1]); }
    }
    pond.setStep(this.dt);
    this.lx = p[0] / sq; this.ly = p[1] / sq;
    this.count = 0;
  }

  /** The history has one more sample: the pond goes one step on, the finger with it. */
  advance(sim) {
    const { hist } = sim, sq = sim.water.square;
    const o = hist.slotOf(hist.n - 1) * 6, x = hist.buf[o], y = hist.buf[o + 1];
    // Half a grid square in one step is not a motion but a new beginning.
    if (Math.hypot(x - this.lx, y - this.ly) > 0.5) { this.restart(sim); return; }
    this.pond.step(this.lx * sq, this.ly * sq, x * sq, y * sq);
    this.lx = x; this.ly = y;
    if (++this.count % EVERY === 0) this.pond.absorb(EVERY * this.dt);
  }

  /** Keeps the box under the camera: by whole cells while it glides, afresh when it cuts. */
  follow(sim) {
    const sq = sim.water.square;
    if (this.aim(sim, this.lx * sq, this.ly * sq)) this.restart(sim, SPAN / 4);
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
    return { least, greatest, stirred: stirred / h.length, finite, cells: [this.pond.nx, this.pond.ny] };
  }

  /** Paints the surface: crests one colour, troughs the other, and light from the upper left. */
  draw(sim) {
    const { view, square } = sim.water, { pond, ctx, canvas } = this, { nx, ny, dx } = pond;
    const w = Math.max(1, Math.round(view.w)), h = Math.max(1, Math.round(view.h));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const c = PALETTE[sim.theme], light = c.light === 1, back = c.back, up = c.crest, down = c.trough;
    const gain = 4 * Math.pow(10, sim.show.gain);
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
