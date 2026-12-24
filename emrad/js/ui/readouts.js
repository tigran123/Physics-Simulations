// The Full view's own panel: the numbers in a laboratory's units, the formulae, where the
// radiation goes, and the probe's trace.  The Basic view hides the whole of it.

import { scales, kineticEV, momentumEV, forcePerMass, PARTICLES, SCALE_MIN, SCALE_MAX } from '../physics/units.js';
import { radiatedPower } from '../physics/field.js';
import { sig, sci, quantity } from './format.js';
import { showFormulae } from './formulas.js';
import { Polar } from './polar.js';

const $ = (id) => document.getElementById(id);
export const ROWS = ['v', 'gamma', 'energy', 'momentum', 'accel', 'force', 'power', 'freq', 'lambda', 'cm', 'nbeta', 'threshold', 'angle', 'photons', 'slow', 'wslowest', 'wfinger', 'wtime'];
// Photons of visible light (400 to 700 nm) a particle of charge e sends out per
// centimetre of path when sin θ = 1:  2πα (1/λ₁ − 1/λ₂)   (Frank and Tamm).
// The probe's rows: its two fields now, and what one division of its plot is each way.
export const PROBE_ROWS = ['e', 'b', 'dt', 'df'];
const NONE = '—';             // where a number would be, when there is none to give
const PHOTONS_PER_CM = (2 * Math.PI / 137.035999) * (1 / 400e-7 - 1 / 700e-7);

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
      // A row is one line, always.  A name too long for what its number leaves it is cut
      // short there.  Each name has an explanation (ui/tips.js), headed by the name in full.
      dt.dataset.i18n = `readout.${key}`;
      dt.dataset.tip = `tip.${key}`;
      row.append(dt, dd);
      $('readouts').append(row);
      this.value[key] = dd;
    }
    for (const key of PROBE_ROWS) {
      const row = document.createElement('div');
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.dataset.i18n = `probe.${key}`;
      dt.dataset.tip = `tip.probe.${key}`;
      row.append(dt, dd);
      $('probe-readouts').append(row);
      this.value[`probe.${key}`] = dd;
    }

    $('scale').min = SCALE_MIN; $('scale').max = SCALE_MAX;
    $('scale').addEventListener('input', (e) => act.scale(Number(e.target.value)));
    for (const b of $('units').querySelectorAll('button')) b.addEventListener('click', () => act.units(b.dataset.units));
    for (const b of $('particle').querySelectorAll('button')) b.addEventListener('click', () => act.particle(b.dataset.particle));
    $('show-probe').addEventListener('change', (e) => act.probe(e.target.checked));
    // Under a finger there is no hovering: the explanations come at a tap, and say so.
    // (Asked as "a finger and nothing that hovers", not as "nothing that hovers": a
    // browser that knows of no pointer at all, as a headless one does not, is not a phone.)
    if (window.matchMedia('(hover: none) and (pointer: coarse)').matches) $('tips-label').dataset.i18n = 'tips.tap';
    $('show-tips').addEventListener('change', (e) => act.tips(e.target.checked));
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
    $('show-tips').checked = sim.tips;
    $('probe-box').hidden = !sim.probeOn;
    showFormulae($('formulae'), sim.preset, sim.units, this.t, sim.n > 1, sim.water.on);
    this.frame = 0;
    this.update();
  }

  /** The things that change all the time.  Call every frame; the numbers are redone ten times a second. */
  update() {
    const { sim, value, lang } = this;
    if (!sim.full) return;
    this.polar.draw(sim, this.t('pattern.none'));
    if (sim.probeOn) this.probe.draw(['Ex', 'Ey', sim.units === 'si' ? 'cB' : 'B'], sim.theme, this.scales.field);
    if (this.frame++ % 6) return;

    const { hist } = sim, s = this.scales, u = s.units;
    const o = hist.slotOf(hist.n - 1) * 6, b = hist.buf;
    // A charge coming to rest never quite arrives, and 10⁻²⁵ c is not worth its digits:
    // below a millionth of c, and of the acceleration that goes with it, it is at rest.
    const still = Math.hypot(b[o + 2], b[o + 3]) < 1e-6, calm = Math.hypot(b[o + 4], b[o + 5]) < 1e-6;
    const vx = still ? 0 : b[o + 2], vy = still ? 0 : b[o + 3], ax = calm ? 0 : b[o + 4], ay = calm ? 0 : b[o + 5];
    const v = Math.hypot(vx, vy), a = Math.hypot(ax, ay);
    value.v.textContent = `${sig(v, lang)} c = ${quantity(v * s.speed, this.unit(u.speed), lang, { prefix: false })}`;
    value.gamma.textContent = sig(1 / Math.sqrt(1 - v * v), lang, 4);
    // These three are where the particle's mass is; nothing else here has it, the field least of all.
    value.energy.textContent = quantity(kineticEV(sim.particle, v), this.unit('eV'), lang);
    value.momentum.textContent = quantity(momentumEV(sim.particle, v), this.unit('eV/c'), lang);
    value.accel.textContent = quantity(a * s.accel, this.unit(u.accel), lang, { prefix: false });
    value.force.textContent = this.q(PARTICLES[sim.particle].mass * s.mass * forcePerMass(vx, vy, ax, ay) * s.accel, u.force);
    // Which rows there are depends on what has been chosen, never on what the charge is
    // doing: a row that came and went as it crossed the speed of light in the medium
    // would push everything under it down and up again.  A number that has no meaning
    // at the moment is a dash.
    //
    // In a medium, above its light speed, Liénard's formula has nothing to say.
    const power = radiatedPower(vx, vy, ax, ay, sim.cm);
    value.power.textContent = Number.isNaN(power) ? NONE : this.q(power * s.power, u.power);
    const medium = sim.n > 1, nb = v * sim.n;
    for (const key of ['cm', 'nbeta', 'threshold', 'angle', 'photons']) value[key].parentElement.hidden = !medium;
    if (medium) {
      value.cm.textContent = `c/n = ${sig(sim.cm, lang)} c`;
      value.nbeta.textContent = sig(nb, lang);
      value.threshold.textContent = quantity(kineticEV(sim.particle, sim.cm), this.unit('eV'), lang);
      const cos = 1 / nb;
      value.angle.textContent = nb > 1 ? `${sig((Math.acos(cos) * 180) / Math.PI, lang)}°` : NONE;
      value.photons.textContent = nb > 1 ? sig(PHOTONS_PER_CM * (1 - cos * cos), lang) : NONE;
    }
    // What repeats has a frequency, and its waves a length.
    const om = sim.motion.om;
    value.freq.parentElement.hidden = value.lambda.parentElement.hidden = !om;
    if (om) {
      value.freq.textContent = quantity((om / (2 * Math.PI)) * s.frequency, this.unit('Hz'), lang);
      value.lambda.textContent = this.q(((2 * Math.PI * sim.cm) / om) * s.length, u.length);
    }
    value.slow.textContent = this.t('readout.slow.value', { x: sci(1 / (sim.rate * s.time), lang, 2) });
    // The pond: its slowest wave, the finger against it, and its own clock against the one on the wall.
    const w = sim.water;
    value.wslowest.parentElement.hidden = value.wfinger.parentElement.hidden = value.wtime.parentElement.hidden = !w.on;
    if (w.on) {
      const cms = this.unit('cm/s'), finger = v * sim.n * w.slowest, pace = sim.rate * w.tau;
      value.wslowest.textContent = `${sig(w.slowest, lang)} ${cms}`;
      value.wfinger.textContent = `${sig(finger, lang)} ${cms}`;
      value.wtime.textContent = pace < 1 ? this.t('readout.wtime.slow', { x: sig(1 / pace, lang) }) : this.t('readout.wtime.fast', { x: sig(pace, lang) });
    }

    if (sim.probeOn) {
      const now = this.probe.now;
      value['probe.e'].textContent = this.q(Math.hypot(now[0], now[1]) * s.field, u.field);
      value['probe.b'].textContent = this.q(Math.abs(now[2]) * s.magnetic, u.magnetic);
      // The plot's grid: a unit of the simulator's time across, a round number of the field's units up.
      value['probe.dt'].textContent = this.q(s.time, u.time);
      value['probe.df'].textContent = quantity(this.probe.division, this.unit(u.field), lang, { prefix: sim.units === 'si', digits: 1 });
    }
  }
}
