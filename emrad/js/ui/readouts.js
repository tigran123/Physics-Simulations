// The Full view's own panel: the numbers in a laboratory's units, the formulae, where the
// radiation goes, and the probe's trace.  The Basic view hides the whole of it.

import { scales, kineticEV, SCALE_MIN, SCALE_MAX } from '../physics/units.js';
import { radiatedPower } from '../physics/field.js';
import { sig, sci, quantity } from './format.js';
import { showFormulae } from './formulas.js';
import { Polar } from './polar.js';

const $ = (id) => document.getElementById(id);
const ROWS = ['v', 'gamma', 'energy', 'accel', 'power', 'freq', 'lambda', 'slow'];

export class PhysicsPanel {
  /** act: { units(system), particle(id), scale(exponent), probe(on) } */
  constructor(sim, probe, act) {
    this.sim = sim;
    this.probe = probe;
    this.t = (key) => key;
    this.lang = 'en';
    this.polar = new Polar($('polar'));
    this.frame = 0;

    this.value = {};
    for (const key of ROWS) {
      const row = document.createElement('div');
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.dataset.i18n = `readout.${key}`;
      row.append(dt, dd);
      $('readouts').append(row);
      this.value[key] = dd;
    }
    for (const key of ['e', 'b']) {
      const row = document.createElement('div');
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.dataset.i18n = `probe.${key}`;
      row.append(dt, dd);
      $('probe-readouts').append(row);
      this.value[`probe.${key}`] = dd;
    }

    $('scale').min = SCALE_MIN; $('scale').max = SCALE_MAX;
    $('scale').addEventListener('input', (e) => act.scale(Number(e.target.value)));
    for (const b of $('units').querySelectorAll('button')) b.addEventListener('click', () => act.units(b.dataset.units));
    for (const b of $('particle').querySelectorAll('button')) b.addEventListener('click', () => act.particle(b.dataset.particle));
    $('show-probe').addEventListener('change', (e) => act.probe(e.target.checked));
  }

  get scales() { return scales(10 ** this.sim.scale, this.sim.units); }
  unit(name) { return this.t(`unit.${name}`); }
  /** A quantity in the chosen system: metric prefixes in SI, powers of ten in Gaussian. */
  q(x, name) { return quantity(x, this.unit(name), this.lang, { prefix: this.sim.units === 'si' }); }

  setLanguage(t, lang) {
    this.t = t;
    this.lang = lang;
    this.refresh();
  }

  /** What one grid square is, as the scale bar and the slider say it: "1 nm". */
  scaleLabel() {
    const s = this.scales;
    return quantity(s.length, this.unit(s.units.length), this.lang, { prefix: this.sim.units === 'si', digits: 1 });
  }

  /** The things that change only when something is chosen. */
  refresh() {
    const { sim } = this;
    $('scale').value = sim.scale;
    $('scale-out').textContent = this.scaleLabel();
    for (const b of $('units').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.units === sim.units));
    for (const b of $('particle').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.particle === sim.particle));
    $('show-probe').checked = sim.probeOn;
    $('probe-box').hidden = !sim.probeOn;
    showFormulae($('formulae'), sim.preset, sim.units, this.t);
    this.frame = 0;
    this.update();
  }

  /** The things that change all the time.  Call every frame; the numbers are redone ten times a second. */
  update() {
    const { sim, value, lang } = this;
    if (!sim.full) return;
    this.polar.draw(sim, this.t('pattern.none'));
    if (sim.probeOn) this.probe.draw(['Ex', 'Ey', sim.units === 'si' ? 'cB' : 'B']);
    if (this.frame++ % 6) return;

    const { hist } = sim, s = this.scales, u = s.units;
    const o = hist.slotOf(hist.n - 1) * 6, b = hist.buf;
    const vx = b[o + 2], vy = b[o + 3], ax = b[o + 4], ay = b[o + 5];
    const v = Math.hypot(vx, vy), a = Math.hypot(ax, ay);
    value.v.textContent = `${sig(v, lang)} c = ${quantity(v * s.speed, this.unit(u.speed), lang, { prefix: false })}`;
    value.gamma.textContent = sig(1 / Math.sqrt(1 - v * v), lang, 4);
    value.energy.textContent = quantity(kineticEV(sim.particle, v), this.unit('eV'), lang);
    value.accel.textContent = quantity(a * s.accel, this.unit(u.accel), lang, { prefix: false });
    value.power.textContent = this.q(radiatedPower(vx, vy, ax, ay) * s.power, u.power);
    // What repeats has a frequency, and its waves a length.
    const om = sim.motion.om;
    value.freq.parentElement.hidden = value.lambda.parentElement.hidden = !om;
    if (om) {
      value.freq.textContent = quantity((om / (2 * Math.PI)) * s.frequency, this.unit('Hz'), lang);
      value.lambda.textContent = this.q(((2 * Math.PI * sim.cm) / om) * s.length, u.length);
    }
    value.slow.textContent = this.t('readout.slow.value', { x: sci(1 / (sim.rate * s.time), lang, 2) });

    if (sim.probeOn) {
      const now = this.probe.now;
      value['probe.e'].textContent = this.q(Math.hypot(now[0], now[1]) * s.field, u.field);
      value['probe.b'].textContent = this.q(Math.abs(now[2]) * s.magnetic, u.magnetic);
    }
  }
}
