// Everything drawn over and around the coloured plane: the axes with their numbers, the
// two densities, the well the particle is in, the mark where the packet is put, and the
// words.  A 2D canvas the size of the window, over the plane's own (plane.js).

import { PALETTE } from './palette.js';
import { ticks } from './pane.js';
import { scales } from '../physics/units.js';
import { prefixFor } from '../../../shared/format.js';

const FONT = '12px system-ui, sans-serif', BOLD = '600 13px system-ui, sans-serif', SMALL = '11px system-ui, sans-serif';

/**
 * How an axis is numbered: values of the plane times `factor` are what is written, in
 * the unit `name`.  In atomic units the numbers are the plane's own; otherwise the unit
 * gets the metric prefix that suits the box (pm, keV/c).
 */
export function axisUnit(system, quantity, reach, t, lang) {
  const s = scales(system), unit = t(`unit.${s.units[quantity]}`);
  if (!s.prefix) return { factor: 1, name: unit };
  const { factor, prefix } = prefixFor(reach * s[quantity], lang);
  return { factor: s[quantity] / factor, name: prefix + unit };
}

export class Overlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.W = 1; this.H = 1; this.dpr = 1;
  }

  resize(W, H, dpr) {
    this.W = W; this.H = H; this.dpr = dpr;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
  }

  /**
   * sim: { theme, lang, t, units, bare, world, mass, c, state, shown, dragging, show,
   *        curve, panes: [{ id, pane, picture, note }], tops: { rho, eta, energy } }
   */
  draw(sim) {
    const ctx = this.ctx;
    this.c = PALETTE[sim.theme];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.lineJoin = 'round';
    for (const view of sim.panes) {
      const { pane } = view;
      if (!sim.bare) {
        this.grid(pane, sim);
        this.name(view, sim);
        if (view.picture) { this.above(view, sim); this.beside(view, sim); }
      }
      if (!sim.bare && sim.show.levels) this.levels(pane, sim);
      if (sim.show.current && view.picture && view.picture.flow) this.flow(pane, sim, view.picture.flow);
      if (sim.show.curve && sim.curve) this.curve(pane, sim, view.id === 'classical');
      this.frame(pane);
      if (!sim.bare && (sim.shown === 0 || sim.dragging)) this.handle(pane, sim);
      if (!sim.bare && view.note) this.note(pane, sim.t(`note.${view.note}`));
    }
  }

  frame(pane) {
    const { ctx, c } = this, r = pane.plot;
    ctx.strokeStyle = c.frame; ctx.lineWidth = 1;
    ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
  }

  /** The lines of round x and round p across the plane, and their numbers outside it. */
  grid(pane, sim) {
    const { ctx, c } = this, r = pane.plot, { box } = pane;
    const ux = axisUnit(sim.units, 'length', Math.max(Math.abs(box.x[0]), Math.abs(box.x[1])), sim.t, sim.lang);
    const up = axisUnit(sim.units, 'momentum', Math.max(Math.abs(box.p[0]), Math.abs(box.p[1])), sim.t, sim.lang);
    const write = (v) => Number(v.toPrecision(6)).toLocaleString(sim.lang, { useGrouping: false }).replace('-', '−');
    ctx.font = FONT; ctx.fillStyle = c.note; ctx.lineWidth = 1;
    // x: numbers under the plane.
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const xs = ticks(box.x[0] * ux.factor, box.x[1] * ux.factor, Math.max(3, Math.round(r.w / 70)));
    for (const v of xs) {
      const sx = Math.round(pane.sx(v / ux.factor)) + 0.5;
      if (sx < r.x + 1 || sx > r.x + r.w - 1) continue;
      ctx.strokeStyle = v === 0 ? c.zero : c.grid;
      ctx.beginPath(); ctx.moveTo(sx, r.y); ctx.lineTo(sx, r.y + r.h); ctx.stroke();
      ctx.fillText(write(v), sx, r.y + r.h + 5);
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = c.ink;
    ctx.fillText(`x, ${ux.name}`, r.x + r.w, r.y + r.h + 21);
    // p: numbers to the left of it.
    ctx.fillStyle = c.note; ctx.textBaseline = 'middle';
    const ps = ticks(box.p[0] * up.factor, box.p[1] * up.factor, Math.max(3, Math.round(r.h / 60)));
    for (const v of ps) {
      const sy = Math.round(pane.sy(v / up.factor)) + 0.5;
      if (sy < r.y + 1 || sy > r.y + r.h - 1) continue;
      ctx.strokeStyle = v === 0 ? c.zero : c.grid;
      ctx.beginPath(); ctx.moveTo(r.x, sy); ctx.lineTo(r.x + r.w, sy); ctx.stroke();
      ctx.fillText(write(v), r.x - 6, sy);
    }
    ctx.fillStyle = c.ink;
    if (pane.narrow) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`p, ${up.name}`, r.x + 4, r.y + 3);
    } else {
      ctx.save();
      ctx.translate(pane.rect.x + 11, r.y); ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(`p, ${up.name}`, 0, 0);
      ctx.restore();
    }
  }

  name(view, sim) {
    const { ctx, c } = this, r = view.pane.above;
    ctx.font = BOLD; ctx.fillStyle = c.ink; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(sim.t(`pane.${view.id}`), r.x, r.y - 7);
  }

  /** The density in x, standing on the plane's upper side, with the well drawn over it. */
  above(view, sim) {
    const { ctx, c } = this, { pane, picture } = view, r = pane.above, { box } = pane, n = picture.rho.length;
    if (r.h < 8) return;
    const base = r.y + r.h, top = sim.tops.rho;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h + 1); ctx.clip();
    // The density.
    const dx = (box.x[1] - box.x[0]) / n;
    ctx.beginPath();
    ctx.moveTo(r.x, base);
    for (let i = 0; i <= n; i++) {
      // Past the last place is the first again on a ring, and nothing otherwise.
      const v = i < n ? picture.rho[i] : sim.world.wrap ? picture.rho[0] : 0;
      ctx.lineTo(pane.sx(box.x[0] + i * dx), base - (Math.max(0, v) / top) * (r.h - 2));
    }
    ctx.lineTo(r.x + r.w, base);
    ctx.closePath();
    ctx.fillStyle = c.densityFill; ctx.fill();
    ctx.strokeStyle = c.density; ctx.lineWidth = 1.5; ctx.stroke();
    // The well: from its floor to two and a half times as high as the state began, so
    // that the state's own energy is drawn two fifths of the way up; or to the well's
    // top, if that is lower.
    const U = sim.world.U;
    let lo = Infinity, most = -Infinity;
    for (let s = 0; s <= 64; s++) { const u = U(box.x[0] + ((box.x[1] - box.x[0]) * s) / 64); lo = Math.min(lo, u); most = Math.max(most, u); }
    const hi = Math.min(most, lo + 2.5 * Math.max(sim.tops.energy - lo, 0));
    if (hi - lo > 1e-9 * (1 + Math.abs(hi))) {
      const y = (u) => base - 1 - ((u - lo) / (hi - lo)) * (r.h - 4);
      ctx.beginPath();
      for (let s = 0; s <= r.w; s += 2) { const u = U(pane.wx(r.x + s)); if (s) ctx.lineTo(r.x + s, y(u)); else ctx.moveTo(r.x + s, y(u)); }
      ctx.strokeStyle = c.well; ctx.lineWidth = 1.25; ctx.stroke();
      const E = picture.obs.energy;
      if (E > lo && E < hi) {
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(r.x, Math.round(y(E)) + 0.5); ctx.lineTo(r.x + r.w, Math.round(y(E)) + 0.5);
        ctx.strokeStyle = c.energy; ctx.lineWidth = 1; ctx.stroke();
        ctx.setLineDash([]);
        // Its name, as the table of numbers has it, at its right end and in its colour: over the line, or
        // under it where the line is so high that the strip's own name is in the way.
        const at = Math.round(y(E)), over = at - 16 > r.y + 14;
        ctx.font = SMALL; ctx.fillStyle = c.energy; ctx.textAlign = 'right'; ctx.textBaseline = over ? 'bottom' : 'top';
        ctx.fillText(sim.t('strip.energy'), r.x + r.w - 3, over ? at - 2 : at + 3);
      }
    }
    ctx.restore();
    ctx.strokeStyle = c.frame; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(r.x, base + 0.5); ctx.lineTo(r.x + r.w, base + 0.5); ctx.stroke();
    if (r.h < 50) return;                                  // a strip so low has no room for its name
    ctx.font = SMALL; ctx.fillStyle = c.note; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(sim.t('strip.x'), r.x + r.w - 3, r.y + 1);
  }

  /** The density in p, standing on the plane's right side. */
  beside(view, sim) {
    const { ctx, c } = this, { pane, picture } = view, r = pane.beside, { box } = pane, n = picture.eta.length;
    if (r.w < 8) return;
    const top = sim.tops.eta, dp = (box.p[1] - box.p[0]) / n;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x - 1, r.y, r.w + 1, r.h); ctx.clip();
    ctx.beginPath();
    ctx.moveTo(r.x, r.y + r.h);
    for (let j = 0; j < n; j++) ctx.lineTo(r.x + (Math.max(0, picture.eta[j]) / top) * (r.w - 2), pane.sy(box.p[0] + j * dp));
    ctx.lineTo(r.x, r.y);
    ctx.closePath();
    ctx.fillStyle = c.densityFill; ctx.fill();
    ctx.strokeStyle = c.density; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = c.frame; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(r.x - 0.5, r.y); ctx.lineTo(r.x - 0.5, r.y + r.h); ctx.stroke();
    if (r.w < 50) return;
    ctx.font = SMALL; ctx.fillStyle = c.note; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    ctx.fillText(sim.t('strip.p'), r.x + r.w - 2, r.y + r.h - 2);
  }

  /**
   * The curves on which the energy is that of the place the state began at, and, where
   * the scene has one, the energy that parts two kinds of orbit (dashed): p = ±√(2m(E − U)),
   * or the same for the relativistic energy.  A classical particle keeps to its curve.
   */
  levels(pane, sim) {
    const { ctx, c } = this, r = pane.plot, w = sim.world, m = sim.mass, s = sim.state;
    const light = sim.c, T = (p) => (light === null ? (p * p) / (2 * m) : Math.sqrt(p * p * light * light + (m * light * light) ** 2) - m * light * light);
    const momentum = (K) => (K < 0 ? NaN : light === null ? Math.sqrt(2 * m * K) : Math.sqrt(K * (K + 2 * m * light * light)) / light);
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.strokeStyle = c.level; ctx.lineWidth = 1.25;
    const draw = (E, dashed) => {
      ctx.setLineDash(dashed ? [6, 5] : []);
      for (const sign of [1, -1]) {
        ctx.beginPath();
        let pen = false;
        for (let px = 0; px <= r.w; px += 1.5) {
          const p = momentum(E - w.U(pane.wx(r.x + px)));
          if (p !== p) { pen = false; continue; }
          // Where a curve meets the axis it is upright, and the two halves are joined there.
          const sy = pane.sy(sign * p);
          if (pen) ctx.lineTo(r.x + px, sy); else { ctx.moveTo(r.x + px, pane.sy(0)); ctx.lineTo(r.x + px, sy); pen = true; }
          const next = momentum(E - w.U(pane.wx(r.x + px + 1.5)));
          if (next !== next) ctx.lineTo(r.x + px + 0.75, pane.sy(0));
        }
        ctx.stroke();
      }
    };
    draw(T(s.p0) + w.U(s.x0), false);
    if (w.top !== undefined) draw(w.top, true);
    ctx.setLineDash([]);
    ctx.restore();
  }

  /**
   * The curve the classical flow carries (tracer.js): in the classical pane as it is,
   * over the quantum picture as a ghost, to show where classical mechanics would have
   * taken the same ring.  On a ring-shaped box it is drawn turn by turn.
   */
  curve(pane, sim, own) {
    const { ctx, c } = this, r = pane.plot, pts = sim.curve, n = pts.length / 2, { x: [xa, xb] } = sim.world.box, L = xb - xa, ring = sim.world.wrap;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.beginPath();
    let turn = 0, was = null;
    for (let i = 0; i <= n; i++) {
      const j = i === n ? 0 : i;
      let x = pts[2 * j];
      if (ring) { turn = Math.floor((x - xa) / L); x -= turn * L; }
      if (was === null || (ring && turn !== was)) ctx.moveTo(pane.sx(x), pane.sy(pts[2 * j + 1])); else ctx.lineTo(pane.sx(x), pane.sy(pts[2 * j + 1]));
      was = turn;
    }
    ctx.strokeStyle = own ? c.curve : c.ghost; ctx.lineWidth = own ? 1.25 : 1;
    if (!own) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * The current of W (physics/current.js) as arrows, and the places where it stands
   * still.  An arrow points where the current goes on the screen (x and p being
   * different things, a direction in the plane is only a direction on a drawing of it),
   * and is as long as the square root of the current's strength, so that the weak parts
   * of it are seen beside the strong.  A standing place is a dot where the current goes
   * round it, or out of it, or into it, and a cross where it is a saddle.
   */
  flow(pane, sim, flow) {
    const { ctx, c } = this, r = pane.plot, { n, J, still } = flow, { x: [xa, xb], p: [pa, pb] } = sim.world.box;
    const kx = r.w / (pane.box.x[1] - pane.box.x[0]), kp = r.h / (pane.box.p[1] - pane.box.p[0]);
    let top = 0;
    for (let i = 0; i < n * n; i++) top = Math.max(top, Math.hypot(J[2 * i] * kx, J[2 * i + 1] * kp));
    if (!top) return;
    const cell = Math.min((r.w * (xb - xa)) / ((pane.box.x[1] - pane.box.x[0]) * n), (r.h * (pb - pa)) / ((pane.box.p[1] - pane.box.p[0]) * n));
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.strokeStyle = c.arrow; ctx.fillStyle = c.arrow; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const vx = J[2 * (b * n + a)] * kx, vy = -J[2 * (b * n + a) + 1] * kp, size = Math.hypot(vx, vy) / top;
      const len = 0.95 * cell * Math.sqrt(size);
      if (len < 2.5) continue;
      const ux = vx / (size * top), uy = vy / (size * top);
      const sx = pane.sx(xa + ((a + 0.5) * (xb - xa)) / n), sy = pane.sy(pa + ((b + 0.5) * (pb - pa)) / n);
      const x0 = sx - 0.5 * len * ux, y0 = sy - 0.5 * len * uy, x1 = sx + 0.5 * len * ux, y1 = sy + 0.5 * len * uy, head = Math.min(4, 0.45 * len);
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.moveTo(x1 - head * (ux + 0.6 * uy), y1 - head * (uy - 0.6 * ux)); ctx.lineTo(x1, y1); ctx.lineTo(x1 - head * (ux - 0.6 * uy), y1 - head * (uy + 0.6 * ux));
    }
    ctx.stroke();
    for (let i = 0; i < still.length; i += 3) {
      const sx = pane.sx(still[i]), sy = pane.sy(still[i + 1]);
      if (still[i + 2] > 0) {
        ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, 2 * Math.PI);
        ctx.fillStyle = c.still; ctx.fill(); ctx.strokeStyle = c.stillEdge; ctx.lineWidth = 1; ctx.stroke();
      } else {
        for (const [colour, width] of [[c.stillEdge, 3.5], [c.still, 1.6]]) {
          ctx.beginPath(); ctx.moveTo(sx - 3.5, sy - 3.5); ctx.lineTo(sx + 3.5, sy + 3.5); ctx.moveTo(sx - 3.5, sy + 3.5); ctx.lineTo(sx + 3.5, sy - 3.5);
          ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  /** Where the packet is put: a ring, and a smaller one at its mirror image when there are two. */
  handle(pane, sim) {
    const { ctx, c } = this, s = sim.state;
    ctx.save();
    ctx.beginPath(); ctx.rect(pane.plot.x, pane.plot.y, pane.plot.w, pane.plot.h); ctx.clip();
    const ring = (x, p, radius) => {
      const sx = pane.sx(x), sy = pane.sy(p);
      ctx.beginPath(); ctx.arc(sx, sy, radius, 0, 2 * Math.PI);
      ctx.strokeStyle = c.handleEdge; ctx.lineWidth = 4; ctx.stroke();
      ctx.strokeStyle = c.handle; ctx.lineWidth = 1.75; ctx.stroke();
    };
    if (s.kind === 'cat' || s.kind === 'mixture') ring(2 * sim.world.centre - s.x0, -s.p0, 5);
    ring(s.x0, s.p0, 8);
    ctx.restore();
  }

  /** A warning, inside the plane at its lower left. */
  note(pane, text) {
    const { ctx, c } = this, r = pane.plot;
    ctx.font = FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const w = Math.min(ctx.measureText(text).width, r.w - 20);
    ctx.fillStyle = `rgba(${c.back.map((v) => Math.round(255 * v)).join(', ')}, 0.82)`;
    ctx.fillRect(r.x + 6, r.y + r.h - 28, w + 12, 21);
    ctx.fillStyle = c.warn;
    ctx.fillText(text, r.x + 12, r.y + r.h - 13, r.w - 20);
  }
}
