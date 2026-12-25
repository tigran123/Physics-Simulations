// The Full view's own panel: what can be read off the two Wigner functions, side by
// side, in atomic units or a laboratory's, and how the computation is going.  The Basic
// view hides the whole of it.
//
// A row is a name, the quantum number, the classical number and their unit.  The unit
// and the number of decimals are settled by the scene (a length by the width of its box,
// an energy by the energy the state began with) and not by the number, so that a column
// reads down as a column and a number does not change its shape as it runs.

import { scales } from '../physics/units.js';
import { sig, sci, prefixFor } from '../../../shared/format.js';

const $ = (id) => document.getElementById(id);
export const ROWS = ['time', 'x', 'p', 'dx', 'dp', 'dxdp', 'energy', 'purity', 'negative', 'area', 'norm'];
export const METHOD = ['steps', 'error', 'fine', 'edge'];
const NONE = '—';             // where a number would be, when there is none to give

export class Numbers {
  /** act: { units(system), tips(on) } */
  constructor(sim, act) {
    this.sim = sim;
    this.t = (key) => key;
    this.lang = 'en';
    this.frame = 0;
    this.cell = {};
    const rows = (box, keys) => {
      for (const key of keys) {
        const row = document.createElement('div'), dt = document.createElement('dt');
        // A row is one line, always.  Each name has an explanation (shared/tips.js).
        dt.dataset.i18n = `readout.${key}`;
        dt.dataset.tip = `tip.${key}`;
        const q = document.createElement('dd'), c = document.createElement('dd'), unit = document.createElement('dd');
        unit.className = 'unit';
        row.append(dt, q, c, unit);
        $(box).append(row);
        this.cell[key] = { quantum: q, classical: c, unit };
      }
    };
    rows('readouts', ROWS); rows('method', METHOD);
    for (const b of $('units').querySelectorAll('button')) b.addEventListener('click', () => act.units(b.dataset.units));
    // Under a finger there is no hovering: the explanations come at a tap, and say so.
    if (window.matchMedia('(hover: none)').matches) $('tips-label').dataset.i18n = 'tips.tap';
    $('show-tips').addEventListener('change', (e) => act.tips(e.target.checked));
  }

  setLanguage(t, lang) { this.t = t; this.lang = lang; this.refresh(); }

  refresh() {
    const { sim } = this;
    for (const b of $('units').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.units === sim.units));
    // What a₀ and the rest are is said where the axes are read, while the axes are in them.
    $('units-note').hidden = sim.units !== 'atomic';
    $('show-tips').checked = sim.tips;
    this.frame = 0;
    this.update();
  }

  /**
   * How a quantity is written in this scene: { factor, unit, places }.  `reach` is the
   * size of such quantities here, in atomic units; numbers of that size are given four
   * figures, and smaller ones the same number of decimal places.
   */
  measure(kind, reach) {
    const s = scales(this.sim.units), size = Math.abs(reach) * s[kind] || 1;
    const { factor, prefix } = s.prefix ? prefixFor(size, this.lang) : { factor: 1, prefix: '' };
    return { factor: s[kind] / factor, unit: prefix + this.t(`unit.${s.units[kind]}`), places: Math.max(0, 3 - Math.floor(Math.log10(size / factor))) };
  }

  /** Called every frame; the numbers are written ten times a second, so that they can be read. */
  update() {
    const { sim } = this;
    if (!sim.full || this.frame++ % 6 || !sim.world) return;
    const { box } = sim.world;
    const length = this.measure('length', Math.max(Math.abs(box.x[0]), Math.abs(box.x[1])));
    const momentum = this.measure('momentum', Math.max(Math.abs(box.p[0]), Math.abs(box.p[1])));
    const energy = this.measure('energy', Math.abs(sim.tops.energy) || (box.p[1] ** 2) / (2 * sim.mass));
    const time = this.measure('time', sim.world.period);
    const fixed = (v, m) => (v * m.factor).toLocaleString(this.lang, { minimumFractionDigits: m.places, maximumFractionDigits: m.places, useGrouping: false }).replace('-', '−');
    const units = { time: time.unit, x: length.unit, p: momentum.unit, dx: length.unit, dp: momentum.unit, dxdp: 'ħ', energy: energy.unit, area: 'h' };
    for (const key of [...ROWS, ...METHOD]) { const el = this.cell[key].unit, text = units[key] || ''; if (el.textContent !== text) el.textContent = text; }
    for (const view of ['quantum', 'classical']) {
      const pane = sim.panes.find((p) => p.id === view), pic = pane && pane.picture;
      const put = (key, text) => { const el = this.cell[key][view]; if (el.textContent !== text) el.textContent = text; };
      if (!pic) { for (const key of [...ROWS, ...METHOD]) put(key, NONE); continue; }
      const o = pic.obs, plain = (v, places = 3) => v.toLocaleString(this.lang, { minimumFractionDigits: places, maximumFractionDigits: places }).replace('-', '−');
      put('time', fixed(pic.t, time));
      put('x', fixed(o.x, length)); put('p', fixed(o.p, momentum));
      put('dx', fixed(o.sx, length)); put('dp', fixed(o.sp, momentum));
      put('dxdp', plain((o.sx * o.sp) / sim.hbar));
      put('energy', fixed(o.energy, energy));
      put('purity', plain(o.purity, 4));
      put('negative', plain(Math.abs(o.negative) < 5e-5 ? 0 : o.negative, 4));
      // The area inside the curve carried round the packet, in cells h = 2πħ: the classical engine's alone.
      put('area', typeof o.area === 'number' ? plain(o.area / (2 * Math.PI * sim.hbar), 4) : NONE);
      // The total is 1, and what is worth seeing is by how little it is not.
      const off = o.norm - 1;
      put('norm', Math.abs(off) < 5e-16 ? '1' : `1${off < 0 ? '−' : '+'}${sci(Math.abs(off), this.lang, 1)}`);
      put('steps', String(pic.steps));
      put('error', pic.error ? sci(pic.error, this.lang, 1) : '0');
      const fine = Math.max(pic.fine.x, pic.fine.p);
      put('fine', view === 'classical' ? NONE : fine < 1e-12 ? '0' : sci(fine, this.lang, 1));
      const edge = Math.max(o.edgeP, sim.world.wrap ? 0 : o.edgeX);
      put('edge', edge < 1e-12 ? '0' : sci(edge, this.lang, 1));
    }
  }
}
