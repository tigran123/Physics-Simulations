// A probe: a point of the plane where the field is recorded as time goes by, and the
// trace of what it recorded.  It stands still in the lab, as a detector would.

import { fieldLW, fieldIntegral, EVX, EVY, ERX, ERY, BV, BR } from '../physics/field.js';
import { PALETTE } from '../render/palette.js';

const KEPT = 768;                       // samples: twelve time units at the simulator's step
const W = 250, H = 120;


export class Probe {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 0;
    this.x = 4; this.y = 2.5;
    this.ex = new Float32Array(KEPT); this.ey = new Float32Array(KEPT); this.b = new Float32Array(KEPT);
    this.n = 0; this.head = 0;
    this.now = [0, 0, 0];               // Ex, Ey, c·B at the probe at this moment
    this.peak = 1e-6;
    this.f = new Float64Array(9);
  }

  clear() { this.n = 0; this.head = 0; this.peak = 1e-6; }

  /** Whether the screen point (sx, sy) is on the probe's ring. */
  hit(view, sx, sy) { return Math.hypot(view.sx(this.x) - sx, view.sy(this.y) - sy) < 18; }

  /** Records the field at the probe now.  Call once after every step of the simulator. */
  sample(sim) {
    const { hist, cm } = sim, f = this.f, now = this.now;
    if (sim.exact) {
      fieldLW(hist, cm, this.x, this.y, hist.tLast, f, sim.from);
      now[0] = sim.sign * (f[EVX] + f[ERX]);
      now[1] = sim.sign * (f[EVY] + f[ERY]);
      now[2] = sim.sign * (f[BV] + f[BR]);
    } else {
      fieldIntegral(hist, cm, this.x, this.y, hist.tLast, sim.sigma, f, sim.taper);
      now[0] = sim.sign * f[0]; now[1] = sim.sign * f[1]; now[2] = sim.sign * f[2];
    }
    const i = (this.head + this.n) % KEPT;
    this.ex[i] = now[0]; this.ey[i] = now[1]; this.b[i] = now[2];
    if (this.n < KEPT) this.n++; else this.head = (this.head + 1) % KEPT;
  }

  /** The trace: Ex, Ey and B against time, the newest at the right. */
  draw(labels, theme) {
    const { canvas, ctx } = this, col = PALETTE[theme], COLORS = col.trace;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (dpr !== this.dpr) {
      this.dpr = dpr;
      canvas.width = W * dpr; canvas.height = H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const mid = H / 2 + 6;
    ctx.strokeStyle = col.faint;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, mid + 0.5); ctx.lineTo(W, mid + 0.5); ctx.stroke();

    // The scale follows the largest value on the trace, easing down when it has gone.
    let max = 1e-9;
    for (let k = 0; k < this.n; k++) {
      const i = (this.head + k) % KEPT;
      max = Math.max(max, Math.abs(this.ex[i]), Math.abs(this.ey[i]), Math.abs(this.b[i]));
    }
    this.peak = max > this.peak ? max : this.peak + 0.08 * (max - this.peak);
    const scale = (H / 2 - 16) / this.peak;

    for (const [name, data] of [['b', this.b], ['ex', this.ex], ['ey', this.ey]]) {
      ctx.beginPath();
      for (let k = 0; k < this.n; k++) {
        const x = W - (this.n - 1 - k) * (W / KEPT), y = mid - data[(this.head + k) % KEPT] * scale;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = COLORS[name];
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.font = '12px system-ui, sans-serif';
    ctx.textBaseline = 'top';
    let x = 4;
    for (const [name, label] of [['ex', labels[0]], ['ey', labels[1]], ['b', labels[2]]]) {
      ctx.fillStyle = COLORS[name];
      ctx.fillText(label, x, 2);
      x += ctx.measureText(label).width + 12;
    }
  }
}
