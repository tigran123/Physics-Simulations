// What is drawn over the plane with the 2D canvas: the grid, the wavefronts, the field
// lines with their arrowheads, the charges.

import { FieldLines } from '../physics/lines.js';
import { VX, VY } from '../physics/trajectory.js';
import { fieldSum, fieldIntegralSum } from '../physics/field.js';
import { flux, fluxStep } from '../physics/flux.js';
import { between } from '../physics/tracer.js';
import { PALETTE } from './palette.js';

const ARROW_FIRST = 1.5, ARROW_EVERY = 2.5;   // how far along a line the arrowheads sit, in units
const FRONT_EVERY = 1;                        // a circle is sent out every so often, in time units
const NEEDLE_GAP = 46;                         // the field arrows stand this far apart, in pixels
const SEGMENT = 6;                            // no piece of a drawn line is much longer than this, in pixels
const ARROW_APART = 55;                       // nor two arrowheads on a line nearer than this

export class Painter {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.fan = FieldLines.fan(24);
    this.p = [0, 0]; this.q = [0, 0];
    this.s = new Float64Array(6);
    this.f = new Float64Array(4);
  }

  /** The canvas covers the window, whatever panes the window is divided into. */
  resize(w, h, dpr) {
    this.W = w; this.H = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  draw(sim) {
    const { view } = sim, ctx = this.ctx;
    this.c = PALETTE[sim.theme];
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);
    this.pane(view, () => {
      if (sim.show.grid) this.grid(view);
      if (sim.show.fronts) this.fronts(sim);
      if (sim.show.arrows) this.needles(sim);
      // The lines of one charge are drawn here.  Those of several on one axis are drawn
      // by the map's shader (glmap.js), and here they get their arrowheads; those of
      // several otherwise have been followed through the field (main.js) and are drawn here.
      if (sim.show.lines && sim.exact) {
        if (sim.lineMode === 'own') this.lines(sim);
        else if (sim.lineMode === 'flux') this.fluxArrows(sim);
        else if (sim.traced) this.traced(sim);
      }
      for (const c of sim.charges) this.cone(sim, c);
      if (sim.pull) this.pull(sim);
      if (sim.motion.nucleus) this.nucleus(sim);
      // The lead last, on top; among several it wears a ring: the numbers are about it.
      for (let i = sim.charges.length - 1; i >= 0; i--) this.charge(view, sim.charges[i], i === 0 && sim.charges.length > 1);
      if (sim.full) {
        if (sim.probeOn) this.probe(sim);
        this.scaleBar(view, sim.scaleLabel);
      }
      if (sim.water.on) this.name(view, sim.water.names.light);
    });
    if (sim.water.on) {
      this.pane(sim.water.view, () => this.water(sim));
      this.divider(sim);
    }
  }

  /** Draws a pane: everything in it is drawn in its own coordinates and cut at its edges. */
  pane(view, draw) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(view.x0, view.y0);
    ctx.beginPath(); ctx.rect(0, 0, view.w, view.h); ctx.clip();
    draw();
    ctx.restore();
  }

  /**
   * Over the pond: the grid the field has, and a finger where each charge is.  A finger
   * that presses (its charge has the lead's sign) is a dot; one that lifts is the dot's
   * colours the other way about.
   */
  water(sim) {
    const view = sim.water.view, ctx = this.ctx;
    if (sim.show.grid) this.grid(view);
    const place = ({ hist }) => { const o = hist.slotOf(hist.n - 1) * 6; return [view.sx(hist.buf[o]), view.sy(hist.buf[o + 1])]; };
    if (sim.pull) {
      const [x, y] = place(sim.charges[sim.pull.of]);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(view.sx(sim.pull.x), view.sy(sim.pull.y));
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2; ctx.strokeStyle = this.c.pull; ctx.stroke();
      ctx.setLineDash([]);
    }
    for (let i = sim.charges.length - 1; i >= 0; i--) {
      const c = sim.charges[i], [x, y] = place(c), presses = c.sign === sim.sign;
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 2 * Math.PI);
      ctx.fillStyle = presses ? this.c.finger : this.c.fingerEdge; ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = presses ? this.c.fingerEdge : this.c.finger; ctx.stroke();
    }
    this.name(view, sim.water.names.water, sim.water.caption);
    // Water has a size, which light has not: its scale is always shown.
    this.scaleBar(view, sim.water.bar);
  }

  /** What a pane shows, in a word or two, at its top left; and under it, if given, a line more. */
  name(view, text, more = '') {
    const ctx = this.ctx, x = view.free.left + 14, y = view.head + 10;
    const bold = '600 12.5px system-ui, sans-serif', plain = '11.5px system-ui, sans-serif';
    ctx.textAlign = 'start'; ctx.textBaseline = 'top';
    ctx.font = plain;
    const w2 = more ? ctx.measureText(more).width : 0;
    ctx.font = bold;
    const w = Math.max(ctx.measureText(text).width, w2);
    ctx.fillStyle = this.c.fingerEdge; ctx.globalAlpha = 0.72;
    ctx.fillRect(x - 6, y - 4, w + 12, more ? 37 : 21);
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.c.ink;
    ctx.fillText(text, x, y);
    if (more) { ctx.font = plain; ctx.fillStyle = this.c.note; ctx.fillText(more, x, y + 17); }
    ctx.textBaseline = 'alphabetic';
  }

  /** The line between the two panes. */
  divider(sim) {
    const v = sim.water.view, ctx = this.ctx;
    ctx.beginPath();
    if (sim.water.beside) { ctx.moveTo(v.x0 + 0.5, 0); ctx.lineTo(v.x0 + 0.5, this.H); }
    else { ctx.moveTo(0, v.y0 + 0.5); ctx.lineTo(this.W, v.y0 + 0.5); }
    ctx.lineWidth = 1; ctx.strokeStyle = this.c.divider; ctx.stroke();
  }

  /** The probe: a ring with a cross in it. */
  probe(sim) {
    const { view } = sim, ctx = this.ctx;
    const x = view.sx(sim.probe.x), y = view.sy(sim.probe.y);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.moveTo(x - 14, y); ctx.lineTo(x - 4, y); ctx.moveTo(x + 4, y); ctx.lineTo(x + 14, y);
    ctx.moveTo(x, y - 14); ctx.lineTo(x, y - 4); ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 14);
    ctx.lineWidth = 3.5; ctx.strokeStyle = this.c.probeEdge; ctx.stroke();
    ctx.lineWidth = 1.6; ctx.strokeStyle = this.c.probe; ctx.stroke();
  }

  /** One grid square's worth of length in a pane, with what it is in the reader's units. */
  scaleBar(view, label) {
    const ctx = this.ctx;
    const x = view.barX, y = view.h - 22, len = view.scale;
    if (x + len > view.barX - 18 + (view.free.right - view.free.left) * 0.3) return;    // no room: a narrow screen
    ctx.beginPath();
    ctx.moveTo(x, y - 5); ctx.lineTo(x, y); ctx.lineTo(x + len, y); ctx.lineTo(x + len, y - 5);
    ctx.lineWidth = 1.5; ctx.strokeStyle = this.c.ink; ctx.stroke();
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = this.c.ink;
    ctx.fillText(label, x + len / 2, y - 7);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }

  /** The lab's own grid, a line every unit: with the camera on the charge it is what shows the motion. */
  grid(view) {
    const ctx = this.ctx;
    for (const major of [false, true]) {
      ctx.beginPath();
      for (let x = Math.ceil(view.left); x <= view.right; x++) {
        if ((x % 5 === 0) !== major) continue;
        const sx = Math.round(view.sx(x)) + 0.5;
        ctx.moveTo(sx, 0); ctx.lineTo(sx, view.h);
      }
      for (let y = Math.ceil(view.bottom); y <= view.top; y++) {
        if ((y % 5 === 0) !== major) continue;
        const sy = Math.round(view.sy(y)) + 0.5;
        ctx.moveTo(0, sy); ctx.lineTo(view.w, sy);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = major ? this.c.gridMajor : this.c.grid;
      ctx.stroke();
    }
  }

  /**
   * Circles spreading at light speed from where the charge was at regular moments: what
   * "the field here was sent from there, then" looks like.  Crowded ahead of a moving
   * charge, spread out behind it; and overtaken by a charge faster than light in the medium.
   */
  fronts(sim) {
    const { view, cm } = sim, ctx = this.ctx, s = this.s;
    const t = sim.hist.tLast;
    const half = view.diag / 2;
    const midX = view.wx(view.w / 2), midY = view.wy(view.h / 2);
    ctx.beginPath();
    const newest = Math.floor(t / FRONT_EVERY);
    for (const { hist } of sim.charges) {
      for (let m = newest; m > newest - 96; m--) {
        const te = m * FRONT_EVERY;
        hist.sample(te, s);
        const r = cm * (t - te);
        const d = Math.hypot(s[0] - midX, s[1] - midY);
        if (d - r > half || r - d > half) continue;       // wholly off the screen, or wholly round it
        const sx = view.sx(s[0]), sy = view.sy(s[1]), sr = r * view.scale;
        ctx.moveTo(sx + sr, sy);
        ctx.arc(sx, sy, sr, 0, 2 * Math.PI);
      }
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.c.front;
    ctx.stroke();
  }

  lines(sim) {
    const { hist, lines, view, cm } = sim, ctx = this.ctx;
    const n = hist.n;
    if (n < 2) return;
    if (this.fan.length !== 2 * sim.show.count) this.fan = FieldLines.fan(sim.show.count);
    const fan = this.fan, N = sim.show.count;
    const t = hist.tLast, p = this.p, q = this.q;
    const W = view.w, H = view.h, M = 30;
    // Near the charge every sample is a vertex; farther out, every few, about 2 px apart.
    const stride = Math.max(1, Math.round(2 / (cm * hist.h * view.scale)));
    const far = 3 * view.diag;
    // The oldest sample the lines may use: the oldest held, unless the charge was lately
    // faster than light in the medium, and then the first since.  That one's points are
    // off the screen by now (main.js waits for it), so the lines simply end there.
    const j0 = sim.from;
    const o0 = hist.slotOf(j0) * 6;
    const b0x = hist.buf[o0 + VX] / cm, b0y = hist.buf[o0 + VY] / cm;

    ctx.beginPath();
    for (let k = 0; k < N; k++) {
      const cx = fan[2 * k], cy = fan[2 * k + 1];
      let prev = 0, prevJ = -1, px = 0, py = 0;
      for (let j = n - 1; ; ) {
        lines.point(cx, cy, j, t, cm, p);
        const sx = view.sx(p[0]), sy = view.sy(p[1]);
        const code = (sx < -M ? 1 : 0) | (sx > W + M ? 2 : 0) | (sy < -M ? 4 : 0) | (sy > H + M ? 8 : 0);
        if (prevJ < 0 || (code & prev)) ctx.moveTo(sx, sy);
        else {
          // Where the line runs across the line of sight, two samples' points are far
          // apart on it: fill in between, a vertex every few pixels.
          const gap = Math.hypot(sx - px, sy - py);
          if (gap > SEGMENT) {
            const parts = Math.min(40, Math.ceil(gap / (0.7 * SEGMENT)));
            const ta = hist.timeOf(prevJ), tb = hist.timeOf(j);
            for (let m = 1; m < parts; m++) {
              lines.pointAt(cx, cy, ta + ((tb - ta) * m) / parts, t, cm, q);
              ctx.lineTo(view.sx(q[0]), view.sy(q[1]));
            }
          }
          ctx.lineTo(sx, sy);
        }
        prev = code; prevJ = j; px = sx; py = sy;
        if (j === j0) break;
        j = Math.max(j0, j - (n - 1 - j < 96 ? 1 : stride));
      }
      // Beyond the oldest sample the motion was uniform, and the line runs straight on
      // along n̂ − β.  (p still holds the oldest point.)
      if (prev === 0 && j0 === 0) {
        lines.direction(cx, cy, 0, cm, q);
        const dx = q[0] - b0x, dy = q[1] - b0y, d = Math.hypot(dx, dy);
        if (d > 1e-9) ctx.lineTo(view.sx(p[0] + far * dx / d), view.sy(p[1] + far * dy / d));
      }
    }
    const onMap = sim.mapWorks && sim.show.map !== 'off';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = onMap ? this.c.lineOnMap : this.c.line;
    ctx.stroke();

    this.arrows(sim, fan, N, b0x, b0y, onMap ? this.c.arrowOnMap : this.c.arrow);
  }

  /**
   * The electric field as a field of arrows, one at each point of a grid fixed in the
   * lab: each points the way the field does there, and the stronger the field the
   * brighter the arrow.  Their length says nothing: the field's strength ranges too far.
   */
  needles(sim) {
    const { hist, view, cm } = sim, ctx = this.ctx, f = this.f;
    const t = hist.tLast, gap = NEEDLE_GAP / view.scale, half = 0.31 * NEEDLE_GAP;
    const at = sim.charges.map((c) => { const o = c.hist.slotOf(c.hist.n - 1) * 6; return [c.hist.buf[o], c.hist.buf[o + 1]]; });
    const LEVELS = 6;
    const paths = Array.from({ length: LEVELS }, () => new Path2D());
    for (let x = Math.ceil(view.left / gap) * gap; x <= view.right; x += gap) {
      for (let y = Math.ceil(view.bottom / gap) * gap; y <= view.top; y += gap) {
        if (at.some(([qx, qy]) => Math.hypot(x - qx, y - qy) < 0.3 * gap)) continue;
        if (sim.exact) fieldSum(sim.charges, cm, x, y, t, f, sim.from);
        else fieldIntegralSum(sim.charges, cm, x, y, t, sim.sigma, f, sim.taper);
        const ex = f[0], ey = f[1], e = Math.hypot(ex, ey);
        if (!(e > 0)) continue;
        const ux = (ex / e) * half, uy = (-ey / e) * half;         // screen y is down
        const level = Math.min(LEVELS - 1, Math.floor(LEVELS * Math.pow((6 * e) / (1 + 6 * e), 0.6)));
        const path = paths[level], sx = view.sx(x), sy = view.sy(y);
        path.moveTo(sx - ux, sy - uy);
        path.lineTo(sx + ux, sy + uy);
        path.moveTo(sx + ux - 0.45 * ux + 0.32 * uy, sy + uy - 0.45 * uy - 0.32 * ux);
        path.lineTo(sx + ux, sy + uy);
        path.lineTo(sx + ux - 0.45 * ux - 0.32 * uy, sy + uy - 0.45 * uy + 0.32 * ux);
      }
    }
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let level = 0; level < LEVELS; level++) {
      ctx.strokeStyle = `rgba(${this.c.needle}, ${(0.1 + 0.8 * (level + 0.5) / LEVELS).toFixed(3)})`;
      ctx.stroke(paths[level]);
    }
    ctx.lineCap = 'butt';
  }

  /**
   * Arrowheads along the lines, pointing the way the field does: away from a positive
   * charge.  Each sits on the point that left the charge a fixed time ago, so on a charge
   * at rest they stand still, and a kink passes through them.
   */
  arrows(sim, fan, N, b0x, b0y, color) {
    const { hist, lines, view, cm } = sim, ctx = this.ctx;
    const n = hist.n, t = hist.tLast, p = this.p, q = this.q;
    const W = view.w, H = view.h;
    const size = 6.5 * sim.sign;
    const span = (n - 1) * hist.h * cm;              // how far the oldest sample's points have got
    const reachMax = view.diag * 1.5;
    ctx.beginPath();
    for (let k = 0; k < N; k++) {
      const cx = fan[2 * k], cy = fan[2 * k + 1];
      let lastX = -1e9, lastY = -1e9;
      for (let reach = ARROW_FIRST; reach < reachMax; reach += ARROW_EVERY) {
        let x, y, tx, ty;
        const back = Math.round(reach / (cm * hist.h));
        const j = n - 1 - back;
        if (j < 1 && sim.from > 0) break;
        if (j >= Math.max(1, sim.from + 1)) {
          lines.point(cx, cy, j + 1, t, cm, q);
          const ax = q[0], ay = q[1];
          lines.point(cx, cy, j - 1, t, cm, q);
          tx = q[0] - ax; ty = q[1] - ay;
          lines.point(cx, cy, j, t, cm, p);
          x = p[0]; y = p[1];
        } else {
          // on the straight run beyond the oldest sample
          lines.direction(cx, cy, 0, cm, q);
          tx = q[0] - b0x; ty = q[1] - b0y;
          lines.point(cx, cy, 0, t, cm, p);
          x = p[0] + (reach - span) * tx; y = p[1] + (reach - span) * ty;
        }
        const sx = view.sx(x), sy = view.sy(y);
        if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
        // Ahead of a fast charge the points sent at even intervals crowd together.
        if (Math.hypot(sx - lastX, sy - lastY) < ARROW_APART) continue;
        const d = Math.hypot(tx, ty);
        if (d < 1e-12) continue;
        lastX = sx; lastY = sy;
        const ux = (tx / d) * size, uy = (-ty / d) * size;     // screen y is down
        ctx.moveTo(sx + ux, sy + uy);
        ctx.lineTo(sx - 0.6 * ux - 0.55 * uy, sy - 0.6 * uy + 0.55 * ux);
        ctx.lineTo(sx - 0.6 * ux + 0.55 * uy, sy - 0.6 * uy - 0.55 * ux);
        ctx.closePath();
      }
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  /**
   * The lines of several charges as the tracer left them (physics/tracer.js): through
   * each line's vertices in the directions kept with them, which is a smooth curve where
   * straight runs would show every step; and arrowheads along the field, the first
   * ARROW_FIRST along the line from the charge it began on and one every ARROW_EVERY after.
   */
  traced(sim) {
    const { view } = sim, ctx = this.ctx, q = this.q;
    const W = view.w, H = view.h;
    ctx.beginPath();
    for (const { p, n } of sim.traced) {
      ctx.moveTo(view.sx(p[0]), view.sy(p[1]));
      for (let b = 4; b < 4 * n; b += 4) {
        const a = b - 4, third = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]) / 3;
        ctx.bezierCurveTo(
          view.sx(p[a] + third * p[a + 2]), view.sy(p[a + 1] + third * p[a + 3]),
          view.sx(p[b] - third * p[b + 2]), view.sy(p[b + 1] - third * p[b + 3]),
          view.sx(p[b]), view.sy(p[b + 1]));
      }
    }
    const onMap = sim.mapWorks && sim.show.map !== 'off';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = onMap ? this.c.lineOnMap : this.c.line;
    ctx.stroke();

    ctx.beginPath();
    for (const line of sim.traced) {
      const { p, n, along } = line, size = 6.5 * along;
      let gone = 0, next = ARROW_FIRST, lastX = -1e9, lastY = -1e9;
      for (let k = 0; k + 1 < n; k++) {
        const a = 4 * k, b = a + 4, L = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
        for (; next <= gone + L; next += ARROW_EVERY) {
          const u = (next - gone) / L;
          between(line, k, u, q);
          const sx = view.sx(q[0]), sy = view.sy(q[1]);
          if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
          if (Math.hypot(sx - lastX, sy - lastY) < ARROW_APART) continue;
          lastX = sx; lastY = sy;
          const tx = (1 - u) * p[a + 2] + u * p[b + 2], ty = (1 - u) * p[a + 3] + u * p[b + 3], d = Math.hypot(tx, ty) || 1;
          const ux = (tx / d) * size, uy = (-ty / d) * size;      // screen y is down
          ctx.moveTo(sx + ux, sy + uy);
          ctx.lineTo(sx - 0.6 * ux - 0.55 * uy, sy - 0.6 * uy + 0.55 * ux);
          ctx.lineTo(sx - 0.6 * ux + 0.55 * uy, sy - 0.6 * uy - 0.55 * ux);
          ctx.closePath();
        }
        gone += L;
      }
    }
    ctx.fillStyle = onMap ? this.c.arrowOnMap : this.c.arrow;
    ctx.fill();
  }

  /**
   * Arrowheads for the lines of charges on one axis, which are the curves of constant ψ
   * (physics/flux.js).  They sit where those curves cross circles round the middle of
   * the group, the first ARROW_FIRST out and one every ARROW_EVERY beyond, as far from
   * the charges as a single charge's arrowheads are from it; found by going round each
   * circle and watching ψ pass a line's value.  Only one side of the axis is gone round:
   * the picture is the same on the other, mirrored.
   */
  fluxArrows(sim) {
    const { view, cm, charges } = sim, ctx = this.ctx, f = this.f;
    const t = sim.hist.tLast, axis = sim.motion.axis, step = fluxStep(sim.linesEach);
    const ux = axis[2], uy = axis[3], wx = -uy, wy = ux;
    const at = charges.map((c) => { const o = c.hist.slotOf(c.hist.n - 1) * 6; return [c.hist.buf[o], c.hist.buf[o + 1]]; });
    const mx = at.reduce((a, q) => a + q[0], 0) / at.length, my = at.reduce((a, q) => a + q[1], 0) / at.length;
    const W = view.w, H = view.h;
    // as far as the farthest corner of the screen
    const far = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => Math.hypot(view.wx(x) - mx, view.wy(y) - my)));
    const onMap = sim.mapWorks && sim.show.map !== 'off';
    const size = 6.5;
    ctx.beginPath();
    for (let r = ARROW_FIRST; r < far; r += ARROW_EVERY) {
      const n = Math.max(16, Math.ceil((Math.PI * r * view.scale) / 7));      // a look every 7 pixels or so
      let before = NaN, sideBefore = 0, aBefore = 0;
      const last = [[-1e9, -1e9], [-1e9, -1e9]];                              // the last arrowhead put, on each side
      for (let i = 0; i <= n; i++) {
        const a = (Math.PI * i) / n, c = Math.cos(a), sn = Math.sin(a);
        const x = mx + r * (c * ux + sn * wx), y = my + r * (c * uy + sn * wy);
        // Off the screen on both sides of the axis: nothing to look for.
        const x2 = mx + r * (c * ux - sn * wx), y2 = my + r * (c * uy - sn * wy);
        const seen = (px, py) => { const sx = view.sx(px), sy = view.sy(py); return sx > -10 && sx < W + 10 && sy > -10 && sy < H + 10; };
        if (!seen(x, y) && !seen(x2, y2)) { before = NaN; continue; }
        const psi = flux(charges, axis, cm, x, y, t, sim.from), side = Math.floor(psi / step - 0.5);
        // One line passed since the last look.  (More than one: lines too crowded for arrowheads.)
        if (!Number.isNaN(before) && Math.abs(side - sideBefore) === 1) {
          const level = (Math.max(side, sideBefore) + 0.5) * step;
          const ac = aBefore + ((a - aBefore) * (level - before)) / (psi - before);
          const cc = Math.cos(ac), sc = Math.sin(ac);
          for (let m = 0; m < 2; m++) {
            const flip = m ? -1 : 1;
            const px = mx + r * (cc * ux + flip * sc * wx), py = my + r * (cc * uy + flip * sc * wy);
            const sx = view.sx(px), sy = view.sy(py);
            if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) continue;
            if (Math.hypot(sx - last[m][0], sy - last[m][1]) < 16) continue;
            if (at.some(([qx, qy]) => Math.hypot(px - qx, py - qy) < 0.45)) continue;     // under a charge's glow
            fieldSum(charges, cm, px, py, t, f, sim.from);
            const e = Math.hypot(f[0], f[1]);
            if (!(e > 0)) continue;
            last[m][0] = sx; last[m][1] = sy;
            const vx = (f[0] / e) * size, vy = (-f[1] / e) * size;            // screen y is down
            ctx.moveTo(sx + vx, sy + vy);
            ctx.lineTo(sx - 0.6 * vx - 0.55 * vy, sy - 0.6 * vy + 0.55 * vx);
            ctx.lineTo(sx - 0.6 * vx + 0.55 * vy, sy - 0.6 * vy - 0.55 * vx);
            ctx.closePath();
          }
        }
        before = psi; sideBefore = side; aBefore = a;
      }
    }
    ctx.fillStyle = onMap ? this.c.arrowOnMap : this.c.arrow;
    ctx.fill();
  }

  /**
   * Faster than light in the medium: the cone a charge trails, drawn where it would be
   * if the charge had always moved as it moves now.  sin(half-angle) = cm/v.
   */
  cone(sim, { hist }) {
    const { view, cm } = sim, ctx = this.ctx;
    const o = hist.slotOf(hist.n - 1) * 6, b = hist.buf;
    const vx = b[o + VX], vy = b[o + VY], v = Math.hypot(vx, vy);
    if (!(v > cm * 1.0005)) return;
    const sin = cm / v, cos = Math.sqrt(1 - sin * sin);
    const x = view.sx(b[o]), y = view.sy(b[o + 1]);
    const ux = -vx / v, uy = vy / v;                     // backward along the track, on the screen
    const len = view.diag * view.scale;
    ctx.beginPath();
    for (const side of [1, -1]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + len * (ux * cos - side * uy * sin), y + len * (uy * cos + side * ux * sin));
    }
    ctx.setLineDash([7, 6]);
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = this.c.cone;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** While a charge is being dragged: a thread to where it is being pulled. */
  pull(sim) {
    const { view } = sim, { hist } = sim.charges[sim.pull.of], ctx = this.ctx;
    const o = hist.slotOf(hist.n - 1) * 6;
    const x0 = view.sx(hist.buf[o]), y0 = view.sy(hist.buf[o + 1]);
    const x1 = view.sx(sim.pull.x), y1 = view.sy(sim.pull.y);
    ctx.beginPath();
    ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    ctx.moveTo(x1 + 7, y1); ctx.arc(x1, y1, 7, 0, 2 * Math.PI);
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = this.c.pull;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /** The atom's nucleus: a dot of the opposite sign, where the motion says it is. */
  nucleus(sim) {
    const { view } = sim, ctx = this.ctx;
    const x = view.sx(sim.motion.nucleus[0]), y = view.sy(sim.motion.nucleus[1]);
    ctx.fillStyle = sim.sign > 0 ? this.c.minus : this.c.plus;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.fill();
    ctx.strokeStyle = this.c.probeEdge; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, 2 * Math.PI); ctx.stroke();
  }

  /** A charge: a glowing dot with its sign on it.  `ringed`: the one among several the numbers are about. */
  charge(view, { hist, sign }, ringed = false) {
    const ctx = this.ctx;
    if (hist.n === 0) return;
    const o = hist.slotOf(hist.n - 1) * 6;
    const x = view.sx(hist.buf[o]), y = view.sy(hist.buf[o + 1]);
    const color = sign > 0 ? this.c.plus : this.c.minus;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 34);
    glow.addColorStop(0, color);
    glow.addColorStop(0.3, color + '99');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, 34, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 10, 0, 2 * Math.PI); ctx.fill();
    if (ringed) {
      ctx.strokeStyle = this.c.ink;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(x, y, 14.5, 0, 2 * Math.PI); ctx.stroke();
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y);
    if (sign > 0) { ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); }
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
}
