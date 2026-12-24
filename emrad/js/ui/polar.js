// Where the radiation goes: the power being radiated at this moment, direction by
// direction in the plane of the motion,
//
//     dP/dΩ  ∝  | n̂ × ((n̂ − β) × β̇) |² / (1 − n̂·β)⁵,
//
// drawn as a curve round the charge, its distance from the centre in each direction the
// power sent that way.  At low speed it is the dipole's figure of eight across the
// acceleration; near light speed the fifth power in the denominator throws it forward.
//
// A charge faster than light in the medium radiates without accelerating, and all in one
// direction each side of its path: at the angle θ to the velocity with cos θ = 1/(nβ).
// Then the figure is those two rays.
//
// Several charges: what a far observer receives from all of them together, direction by
// direction, their waves added and then squared (physics/farfield.js), averaged over a
// period where the motion has one: lobes where the waves arrive in step, and nothing
// where they cancel.

import { PALETTE } from '../render/palette.js';
import { pattern, Running } from '../physics/farfield.js';

const SIZE = 190, R = 78, STEPS = 240;

export class Polar {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 0;
    this.f = new Float64Array(STEPS);
    this.kept = new Running(STEPS);
    this.frame = 0;
  }

  /** Forgets what it has kept of the pattern of several charges: the scene is another. */
  clear() { this.kept.clear(); }

  /** `none` is what to write when nothing is radiated. */
  draw(sim, none) {
    const { canvas, ctx } = this;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (dpr !== this.dpr) {
      this.dpr = dpr;
      canvas.width = canvas.height = SIZE * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    const c = SIZE / 2, col = PALETTE[sim.theme];

    // the rings and the cross
    ctx.strokeStyle = col.faint;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const r of [R / 2, R]) { ctx.moveTo(c + r, c); ctx.arc(c, c, r, 0, 2 * Math.PI); }
    ctx.moveTo(c - R - 6, c); ctx.lineTo(c + R + 6, c);
    ctx.moveTo(c, c - R - 6); ctx.lineTo(c, c + R + 6);
    ctx.stroke();

    const { hist, cm } = sim, o = hist.slotOf(hist.n - 1) * 6, b = hist.buf;
    const several = sim.charges.length > 1;
    const bx = several ? 0 : b[o + 2] / cm, by = several ? 0 : b[o + 3] / cm, dx = b[o + 4] / cm, dy = b[o + 5] / cm;
    let f = this.f;
    let max = 0;
    if (several) {
      // Every other frame the pattern of the moment is added; what is drawn is the average over a period.
      if (sim.exact) {
        if (this.frame++ % 2 === 0) { pattern(sim.charges, cm, hist.tLast, f); this.kept.add(hist.tLast, f); }
        f = this.kept.mean(sim.motion.om ? (2 * Math.PI) / sim.motion.om : 0, this.f);
        for (let i = 0; i < STEPS; i++) if (f[i] > max) max = f[i];
      }
    } else if (bx * bx + by * by < 0.999) {
      for (let i = 0; i < STEPS; i++) {
        const th = (2 * Math.PI * i) / STEPS, nx = Math.cos(th), ny = Math.sin(th);
        const w = (nx - bx) * dy - (ny - by) * dx;
        const k = 1 - nx * bx - ny * by;
        f[i] = (w * w) / (k * k * k * k * k);
        if (f[i] > max) max = f[i];
      }
    }

    const beta = Math.hypot(bx, by);
    if (beta > 1.0005) {
      // Vavilov–Cherenkov: two rays at the angle whose cosine is 1/(nβ).
      const th = Math.acos(1 / beta), along = Math.atan2(by, bx);
      ctx.beginPath();
      for (const side of [1, -1]) {
        ctx.moveTo(c, c);
        ctx.lineTo(c + R * Math.cos(along + side * th), c - R * Math.sin(along + side * th));
      }
      ctx.strokeStyle = col.curve;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    } else if (max > 1e-9) {
      ctx.beginPath();
      for (let i = 0; i <= STEPS; i++) {
        const th = (2 * Math.PI * i) / STEPS, r = (R * f[i % STEPS]) / max;
        const x = c + r * Math.cos(th), y = c - r * Math.sin(th);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.fillStyle = col.curveFill;
      ctx.fill();
      ctx.strokeStyle = col.curve;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.fillStyle = col.note;
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(none, c, SIZE - 8, SIZE - 8);
    }

    // the velocity: an arrow as long as the speed is of light's in vacuum
    const v = beta;
    if (v > 0.01) {
      const x = c + R * bx * cm, y = c - R * by * cm, ux = bx / v, uy = -by / v;
      ctx.strokeStyle = ctx.fillStyle = col.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(c, c); ctx.lineTo(x, y); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + 4 * ux, y + 4 * uy);
      ctx.lineTo(x - 5 * ux - 4 * uy, y - 5 * uy + 4 * ux);
      ctx.lineTo(x - 5 * ux + 4 * uy, y - 5 * uy - 4 * ux);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = several ? col.ink : sim.sign > 0 ? col.plus : col.minus;
    ctx.beginPath(); ctx.arc(c, c, 3.5, 0, 2 * Math.PI); ctx.fill();
  }
}
