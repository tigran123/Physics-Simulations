// The controls: the panel at the side, the clock at the bottom.  They hold no state of
// their own: they show what is in `sim` and tell `act` what was asked for.

import { SCENES, SCENE_IDS } from '../physics/scenes.js';
import { KINDS } from '../physics/states.js';
import { scales } from '../physics/units.js';
import { quantity } from '../../../shared/format.js';

const $ = (id) => document.getElementById(id);

export class Controls {
  /**
   * act: { scene(id), param(name, value), kind(id), sx(v), phase(degrees), level(n),
   *        particle(id), hbar(v), rel(on), mc(v),
   *        classical(on), show(name, on), lattice(n), rate(r), playPause(), step(), back(), reverse(),
   *        reset(), panel(open), view(full) }
   */
  /** `ranges`: { hbar: [least, most], mc: () => [least, most] }, the two sliders that run evenly in the logarithm. */
  constructor(sim, act, ranges) {
    this.sim = sim;
    this.act = act;
    this.ranges = ranges;
    this.t = (key) => key;
    this.lang = 'en';

    const button = (box, key, value, label, press) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset[key] = value;
      b.dataset.i18n = label;
      b.addEventListener('click', press);
      $(box).append(b);
      return b;
    };
    this.sceneButtons = SCENE_IDS.map((id) => button('scenes', 'scene', id, `scene.${id}`, () => act.scene(id)));
    this.kindButtons = KINDS.map((id) => button('kinds', 'kind', id, `kind.${id}`, () => act.kind(id)));

    $('sx').addEventListener('input', (e) => act.sx(Number(e.target.value)));
    $('phase').addEventListener('input', (e) => act.phase(Number(e.target.value)));
    $('level').addEventListener('input', (e) => act.level(Number(e.target.value)));
    for (const b of $('particle').querySelectorAll('button')) b.addEventListener('click', () => act.particle(b.dataset.particle));
    // Both sliders run from 0 to 1 over their range, evenly in the logarithm.
    const between = ([lo, hi], u) => Number((lo * (hi / lo) ** u).toPrecision(3));
    $('hbar').addEventListener('input', (e) => act.hbar(between(ranges.hbar, Number(e.target.value))));
    $('rel').addEventListener('change', (e) => act.rel(e.target.checked));
    $('mc').addEventListener('input', (e) => act.mc(between(ranges.mc(), Number(e.target.value))));
    $('show-classical').addEventListener('change', (e) => act.classical(e.target.checked));
    for (const name of ['curve', 'levels', 'current']) $(`show-${name}`).addEventListener('change', (e) => act.show(name, e.target.checked));
    $('lattice').addEventListener('change', (e) => act.lattice(Number(e.target.value)));
    $('rate').addEventListener('input', (e) => act.rate(Number(e.target.value)));
    $('play').addEventListener('click', () => act.playPause());
    $('step').addEventListener('click', () => act.step());
    $('back').addEventListener('click', () => act.back());
    $('reverse').addEventListener('click', () => act.reverse());
    $('reset').addEventListener('click', () => act.reset());
    $('panel-toggle').addEventListener('click', () => act.panel($('panel').hidden));
    for (const b of $('view').querySelectorAll('button')) b.addEventListener('click', () => act.view(b.dataset.view === 'full'));
  }

  /** A number the way the language writes it: 0.85 or 0,85. */
  num(x, digits = 2) {
    return x.toLocaleString(this.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  /** A momentum in the units chosen, to three figures: for mc. */
  momentum(p) {
    const s = scales(this.sim.units);
    return quantity(p * s.momentum, this.t(`unit.${s.units.momentum}`), this.lang, { prefix: s.prefix });
  }

  setLanguage(t, lang) {
    this.t = t;
    this.lang = lang;
    this.buildParams();
    this.refresh();
  }

  /** The sliders of the scene in force. */
  buildParams() {
    const { sim, t } = this, box = $('params');
    box.replaceChildren();
    for (const [name, def] of Object.entries(SCENES[sim.scene].params)) {
      const row = document.createElement('div');
      row.className = 'slider';
      const label = document.createElement('label'), own = `param.${name}.${sim.scene}`;
      label.textContent = t(own) === own ? t(`param.${name}`) : t(own);
      label.htmlFor = `param-${name}`;
      const out = document.createElement('output'), input = document.createElement('input');
      input.type = 'range';
      input.id = `param-${name}`;
      input.min = def.min; input.max = def.max; input.step = def.step;
      input.value = sim.params[sim.scene][name];
      out.textContent = this.num(Number(input.value));
      input.addEventListener('input', () => {
        out.textContent = this.num(Number(input.value));
        this.act.param(name, Number(input.value));
      });
      row.append(label, out, input);
      box.append(row);
    }
  }

  /** Makes everything on the page agree with `sim`. */
  refresh() {
    const { sim, t } = this;
    for (const b of this.sceneButtons) b.setAttribute('aria-pressed', String(b.dataset.scene === sim.scene));
    $('hint').textContent = t(`hint.${sim.scene}`);
    for (const b of this.kindButtons) {
      b.setAttribute('aria-pressed', String(b.dataset.kind === sim.state.kind));
      // A level is a level of the harmonic well, and of no other.
      if (b.dataset.kind === 'number') b.disabled = sim.scene !== 'harmonic';
    }
    $('about').textContent = t(`about.${sim.state.kind}`);
    $('sx').value = sim.state.sx;
    $('sx-out').textContent = this.num(sim.state.sx);
    $('sx').parentElement.classList.toggle('off', sim.state.kind === 'number');
    $('sx').disabled = sim.state.kind === 'number';
    // The sliders a kind of state does not use stay where they are, greyed: a row that
    // came and went would make the panel jump.
    $('phase').value = sim.state.phase;
    $('phase-out').textContent = `${Math.round(sim.state.phase)}°`;
    $('phase-row').classList.toggle('off', sim.state.kind !== 'cat');
    $('phase').disabled = sim.state.kind !== 'cat';
    $('level').value = sim.state.level;
    $('level-out').textContent = String(sim.state.level);
    $('level-row').classList.toggle('off', sim.state.kind !== 'number');
    $('level').disabled = sim.state.kind !== 'number';
    for (const b of $('particle').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.particle === sim.particle));
    const where = ([lo, hi], v) => Math.log(v / lo) / Math.log(hi / lo);
    $('hbar').value = where(this.ranges.hbar, sim.hbar);
    $('hbar-out').textContent = '×' + this.num(sim.hbar, 2);
    $('rel').checked = sim.rel;
    $('mc').value = where(this.ranges.mc(), Math.min(this.ranges.mc()[1], Math.max(this.ranges.mc()[0], sim.mc)));
    $('mc-out').textContent = this.momentum(sim.mc);
    $('mc').disabled = !sim.rel;
    $('mc').parentElement.classList.toggle('off', !sim.rel);
    $('show-classical').checked = sim.classical;
    for (const name of ['curve', 'levels', 'current']) $(`show-${name}`).checked = sim.show[name];
    // The curve is the classical engine's: without the classical picture there is none to show.
    $('show-curve').disabled = !sim.classical;
    $('show-curve').parentElement.classList.toggle('off', !sim.classical);
    $('lattice').value = String(sim.lattice);
    $('rate').value = sim.rate;
    $('rate-out').textContent = '×' + this.num(sim.rate, 2);
    document.body.classList.toggle('paused', sim.paused);
    const play = $('play'), what = t(sim.paused ? 'time.play' : 'time.pause');
    play.title = what;
    play.setAttribute('aria-label', what);
    $('reverse').setAttribute('aria-pressed', String(sim.reverse));
    $('panel-toggle').setAttribute('aria-expanded', String(!$('panel').hidden));
    for (const b of $('view').querySelectorAll('button')) b.setAttribute('aria-pressed', String((b.dataset.view === 'full') === sim.full));
  }

  /** The moment the picture is of, already written out. */
  clock(text) {
    if (text !== this.lastClock) { $('clock').textContent = this.t('readout.clock', { t: text }); this.lastClock = text; }
  }
}
