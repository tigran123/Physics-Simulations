// Two small plots against time in the Full view: where the particle is on the average,
// by each mechanics, and the negativity of the quantum W (how much of it is below nothing).  They keep the
// numbers of every picture the engines have made since the scene began (a picture gone
// back over is not kept twice), so that a revival or a tunnelling to and fro is there to
// be seen whole.
//
// Each has a few round values marked at its right side, in small figures: the right,
// because a line that has reached the edge ends there, and that is where it is read.
// The figures stand outside the plot, in a margin no wider than they are.

import { PALETTE } from '../render/palette.js';
import { ticks } from '../render/pane.js';
import { axisUnit } from '../render/overlay.js';

const $ = (id) => document.getElementById(id);
const FONT = '11px system-ui, sans-serif', FIGURES = '9px system-ui, sans-serif';

/** Numbers kept by picture, for pictures before the beginning as well as after it. */
class Track {
  constructor() { this.on = []; this.before = []; this.from = 0; this.to = 0; this.any = false; }
  set(k, v) {
    if (k >= 0) this.on[k] = v; else this.before[-k - 1] = v;
    if (!this.any) { this.from = this.to = k; this.any = true; } else { this.from = Math.min(this.from, k); this.to = Math.max(this.to, k); }
  }
  get(k) { return k >= 0 ? this.on[k] : this.before[-k - 1]; }
}

export class Plots {
  constructor(sim) {
    this.sim = sim;
    this.epoch = -1;
    this.frame = 0;
    this.clear();
  }

  clear() { this.xq = new Track(); this.xc = new Track(); this.neg = new Track(); this.top = 0.25; }

  /**
   * A picture has come from a pane's engine: its numbers are kept, whether or not it is
   * ever shown (a clock run fast shows one picture in several).
   */
  note(id, picture) {
    if (picture.epoch > this.epoch) { this.clear(); this.epoch = picture.epoch; }
    if (picture.epoch !== this.epoch) return;
    if (id === 'quantum') {
      this.xq.set(picture.k, picture.obs.x);
      this.neg.set(picture.k, picture.obs.negative);
      this.top = Math.max(this.top, 1.15 * picture.obs.negative);
    } else this.xc.set(picture.k, picture.obs.x);
  }

  /** Called every frame; drawn ten times a second. */
  update() {
    const { sim } = this;
    if (!sim.full || this.frame++ % 6) return;
    // The mean position runs between the least and the greatest it has had, and never
    // over less than a tenth of the box.
    let lo = Infinity, hi = -Infinity;
    for (const track of [this.xq, this.xc]) for (let k = track.from; track.any && k <= track.to; k++) { const v = track.get(k); if (v !== undefined) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
    const { x } = sim.world.box, least = 0.1 * (x[1] - x[0]);
    if (!(hi >= lo)) { lo = x[0]; hi = x[1]; }
    const mid = (lo + hi) / 2, half = Math.max(0.55 * (hi - lo), least / 2);
    // The position in the units chosen, as the planes' own axes have it; the negativity is a bare number.
    const length = axisUnit(sim.units, 'length', Math.max(Math.abs(x[0]), Math.abs(x[1])), sim.t, sim.lang);
    this.draw($('plot-x'), [[this.xc, 'classicalLine'], [this.xq, 'quantumLine']], mid - half, mid + half, true, length);
    this.draw($('plot-neg'), [[this.neg, 'quantumLine']], 0, this.top, false, { factor: 1, name: '' });
  }

  draw(canvas, tracks, lo, hi, zero, unit) {
    const { sim } = this, c = PALETTE[sim.theme], dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth, h = canvas.clientHeight;
    if (!W || !h) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, h);
    // The round values to mark, and their figures: none so near the top or the bottom that its figure would be cut.
    // The topmost says the unit.
    const write = (v) => Number(v.toPrecision(6)).toLocaleString(sim.lang, { useGrouping: false }).replace('-', '−');
    const marks = ticks(lo * unit.factor, hi * unit.factor, 3).map((v) => ({ v: v / unit.factor, text: write(v) }))
      .filter((m) => { const y = h - 1 - ((m.v - lo) / (hi - lo)) * (h - 2); return y > 6 && y < h - 6; });
    if (marks.length && unit.name) marks[marks.length - 1].text += ` ${unit.name}`;
    ctx.font = FIGURES;
    const margin = marks.length ? Math.ceil(Math.max(...marks.map((m) => ctx.measureText(m.text).width))) + 7 : 0, w = W - margin;
    const main = tracks[tracks.length - 1][0];
    // Time runs across: from the first picture kept to the last, and never less than two swings' worth.
    const from = main.any ? main.from : 0, to = Math.max(main.any ? main.to : 0, from + 256);
    const sx = (k) => 1 + ((k - from) / (to - from)) * (w - 2), sy = (v) => h - 1 - ((v - lo) / (hi - lo)) * (h - 2);
    ctx.lineWidth = 1;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const m of marks) {
      const y = Math.round(sy(m.v)) + 0.5;
      ctx.strokeStyle = zero && m.v === 0 ? c.zero : c.grid;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.strokeStyle = c.frame;
      ctx.beginPath(); ctx.moveTo(w, y); ctx.lineTo(w + 3, y); ctx.stroke();
      ctx.fillStyle = c.note; ctx.fillText(m.text, w + 5, y);
    }
    ctx.strokeStyle = c.frame; ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    // The moment shown.
    if (sim.shown >= from && sim.shown <= to) { ctx.strokeStyle = c.zero; const x = Math.round(sx(sim.shown)) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    // A line through what is kept; where there are many more pictures than pixels, one in several.
    const step = Math.max(1, Math.floor((to - from) / (3 * w)));
    ctx.lineJoin = 'round'; ctx.lineWidth = 1.5;
    for (const [track, colour] of tracks) {
      if (!track.any) continue;
      ctx.beginPath();
      let pen = false;
      for (let k = track.from; k <= track.to; k += step) {
        const v = track.get(k);
        if (v === undefined) continue;
        if (pen) ctx.lineTo(sx(k), sy(v)); else { ctx.moveTo(sx(k), sy(v)); pen = true; }
      }
      ctx.strokeStyle = c[colour]; ctx.stroke();
    }
    // Which line is whose, where there are two.
    if (tracks.length > 1) {
      ctx.font = FONT; ctx.textBaseline = 'top';
      ctx.textAlign = 'left'; ctx.fillStyle = c.quantumLine; ctx.fillText(sim.t('col.quantum'), 5, 4);
      ctx.textAlign = 'right'; ctx.fillStyle = c.classicalLine; ctx.fillText(sim.t('col.classical'), w - 5, 4);
      ctx.textAlign = 'left';
    }
  }
}
