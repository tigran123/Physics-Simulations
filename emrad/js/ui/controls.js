// The controls: the panel at the side, the clock at the bottom.  They hold no state of
// their own: they show what is in `sim` and tell `act` what was asked for.

import { PRESETS, PRESET_IDS, SCENE_IDS } from '../physics/presets.js';
import { SQUARES, regime } from '../physics/water.js';

const $ = (id) => document.getElementById(id);

// The motions that go round, and can be turned to go round the other way.
const TURNS = ['circular', 'ring'];

// The way round the circle, drawn anticlockwise; clockwise is its mirror image (emrad.css).
const TURN = '<svg class="turn" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.3 6.7A7.5 7.5 0 1 0 17.3 17.3M13.1 17.3h4.2v4.2"/></svg>';

// The depth slider runs from 0 to 1 over 3 mm to 30 cm, evenly in the logarithm.
const DEPTH_LOW = 0.3, DEPTH_SPAN = 100;
const depthOf = (s) => Number((DEPTH_LOW * DEPTH_SPAN ** s).toPrecision(2));
const sliderOf = (cm) => Math.log(cm / DEPTH_LOW) / Math.log(DEPTH_SPAN);

export class Controls {
  /**
   * act: { preset(id), param(name, value), sign(±1), show(name, bool), count(n), rate(r),
   *        medium(n), water(on), depth(cm), square(cm), playPause(), step(), back(), reset(), panel(open) }
   */
  constructor(sim, act) {
    this.sim = sim;
    this.act = act;
    this.t = (key) => key;
    this.lang = 'en';

    this.presetButtons = [...PRESET_IDS, ...SCENE_IDS].map((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.preset = id;
      if (TURNS.includes(id)) {
        // Its name, and an arrow for the way round: pressed again, this button turns the charge.
        const name = document.createElement('span');
        name.dataset.i18n = `preset.${id}`;
        b.append(name);
        b.insertAdjacentHTML('beforeend', TURN);
      } else b.dataset.i18n = `preset.${id}`;
      b.addEventListener('click', () => act.preset(id));
      $(SCENE_IDS.includes(id) ? 'scenes' : 'presets').append(b);
      return b;
    });

    for (const b of $('sign').querySelectorAll('button')) {
      b.addEventListener('click', () => act.sign(Number(b.dataset.sign)));
    }
    for (const name of ['lines', 'arrows', 'fronts', 'grid', 'follow']) {
      $(`show-${name}`).addEventListener('change', (e) => act.show(name, e.target.checked));
    }
    $('medium').addEventListener('input', (e) => act.medium(Number(e.target.value)));
    for (const b of $('media').querySelectorAll('button')) b.addEventListener('click', () => act.medium(Number(b.dataset.n)));
    $('water-on').addEventListener('change', (e) => act.water(e.target.checked));
    $('water-depth').addEventListener('input', (e) => act.depth(depthOf(Number(e.target.value))));
    for (const b of $('depths').querySelectorAll('button')) b.addEventListener('click', () => act.depth(Number(b.dataset.depth)));
    $('water-square').max = SQUARES.length - 1;
    $('water-square').addEventListener('input', (e) => act.square(SQUARES[Number(e.target.value)]));
    for (const b of $('sizes').querySelectorAll('button')) b.addEventListener('click', () => act.square(Number(b.dataset.square)));
    $('show-map').addEventListener('change', (e) => act.show('map', e.target.value));
    $('show-gain').addEventListener('input', (e) => act.show('gain', Number(e.target.value)));
    $('show-count').addEventListener('input', (e) => act.count(Number(e.target.value)));
    $('rate').addEventListener('input', (e) => act.rate(Number(e.target.value)));
    $('play').addEventListener('click', () => act.playPause());
    $('step').addEventListener('click', () => act.step());
    $('back').addEventListener('click', () => act.back());
    $('reset').addEventListener('click', () => act.reset());
    $('panel-toggle').addEventListener('click', () => act.panel($('panel').hidden));
    for (const b of $('view').querySelectorAll('button')) {
      b.addEventListener('click', () => act.view(b.dataset.view === 'full'));
    }
  }

  /** A number the way the language writes it: 0.85 or 0,85. */
  num(x, digits = 2) {
    return x.toLocaleString(this.lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  /** A length on the water, given in cm, in the unit that suits it: 5 mm, 2 cm. */
  length(cm) {
    const mm = cm < 1, x = Number((mm ? 10 * cm : cm).toPrecision(2));
    return `${x.toLocaleString(this.lang)} ${this.t(mm ? 'unit.mm' : 'unit.cm')}`;
  }

  /** A speed on the water, cm/s, to three figures. */
  pace(cms) {
    return `${Number(cms.toPrecision(3)).toLocaleString(this.lang)} ${this.t('unit.cm/s')}`;
  }

  setLanguage(t, lang) {
    this.t = t;
    this.lang = lang;
    this.buildParams();
    this.refresh();
  }

  /** The sliders of the motion in force. */
  buildParams() {
    const { sim, t } = this;
    const box = $('params');
    box.replaceChildren();
    for (const [name, def] of Object.entries(PRESETS[sim.preset].params)) {
      if (def.flag) {
        // A switch: a box to tick.
        const row = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span');
        row.className = 'check';
        input.type = 'checkbox';
        input.id = `param-${name}`;
        input.checked = !!sim.params[sim.preset][name];
        text.textContent = t(`param.${name}`);
        input.addEventListener('change', () => this.act.param(name, input.checked ? 1 : 0));
        row.append(input, text);
        box.append(row);
        continue;
      }
      const row = document.createElement('div');
      row.className = 'slider';
      const label = document.createElement('label');
      const own = `param.${name}.${sim.preset}`;
      label.textContent = t(own) === own ? t(`param.${name}`) : t(own);
      label.htmlFor = `param-${name}`;
      const out = document.createElement('output');
      const input = document.createElement('input');
      input.type = 'range';
      input.id = `param-${name}`;
      input.min = def.min; input.max = def.max; input.step = def.step;
      input.value = sim.params[sim.preset][name];
      const digits = def.digits ?? 2;                 // a number of things, or of degrees, has no decimals
      out.textContent = this.num(Number(input.value), digits);
      input.addEventListener('input', () => {
        out.textContent = this.num(Number(input.value), digits);
        this.act.param(name, Number(input.value));
      });
      row.append(label, out, input);
      box.append(row);
    }
  }

  /** Makes everything on the page agree with `sim`. */
  refresh() {
    const { sim, t } = this;
    for (const b of this.presetButtons) b.setAttribute('aria-pressed', String(b.dataset.preset === sim.preset));
    for (const id of TURNS) {
      const round = document.querySelector(`.presets [data-preset="${id}"]`);
      round.querySelector('.turn').classList.toggle('cw', sim.dir < 0);
      round.setAttribute('aria-label', `${t(`preset.${id}`)}, ${t(sim.dir < 0 ? 'turn.cw' : 'turn.acw')}`);
    }
    $('hint').textContent = t(`hint.${sim.preset}`);
    for (const b of $('sign').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.sign) === sim.sign));
    }
    for (const name of ['lines', 'arrows', 'fronts', 'grid', 'follow']) $(`show-${name}`).checked = sim.show[name];
    $('medium').value = sim.n;
    $('medium-out').textContent = this.num(sim.n);
    for (const b of $('media').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === sim.n));
    // No lines, and a smoothed map, while the charge is or lately was faster than light
    // there.  The note that says so is shown with the medium, not with the moment: a
    // note that came and went with the charge's speed would make the panel jump.
    $('medium-note').hidden = sim.n === 1;
    $('show-lines').parentElement.classList.toggle('off', !sim.exact);
    $('water-on').checked = sim.water.on;
    $('water-box').hidden = !sim.water.on;
    $('water-depth').value = sliderOf(sim.water.depth);
    $('water-depth-out').textContent = this.length(sim.water.depth);
    for (const b of $('depths').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.depth) === sim.water.depth));
    $('water-square').value = SQUARES.indexOf(sim.water.square);
    $('water-square-out').textContent = this.length(sim.water.square);
    for (const b of $('sizes').querySelectorAll('button')) b.setAttribute('aria-pressed', String(Number(b.dataset.square) === sim.water.square));
    // What to look for on the water in this motion, and what kind of water this is.
    $('water-hint').textContent = t(`whint.${sim.preset}`);
    $('water-note').textContent = `${t(`note.water.${regime(sim.water.square, sim.water.depth)}`, { c: this.pace(sim.water.slowest) })} ${t('note.water.small')}`;
    $('show-map').value = sim.show.map;
    $('show-map').disabled = !sim.mapWorks;
    $('map-note').hidden = sim.mapWorks;
    // What the chosen map shows, in a sentence or two.  Faster than light in a medium
    // the field has no radiation part to be shown apart (the history integral gives the
    // whole of it), and "radiation field" is then the whole magnetic field.
    $('fronts-about').hidden = !sim.show.fronts;         // what the circles are, while they are shown
    $('map-about').hidden = sim.show.map === 'off' || !sim.mapWorks;
    if (sim.show.map !== 'off') {
      // (In a medium the radiation's map has a rider, for when the charge outruns light there.)
      const more = sim.show.map === 'rad' && sim.n > 1 ? ` ${t('about.rad.whole')}` : '';
      $('map-about').textContent = t(`about.${sim.show.map}`) + more;
    }
    $('show-gain').value = sim.show.gain;
    $('show-gain-out').textContent = '×' + this.num(Math.pow(10, sim.show.gain), sim.show.gain < 0 ? 2 : 1);
    $('gain-row').classList.toggle('off', sim.show.map === 'off' || !sim.mapWorks);
    $('show-count').value = sim.show.count;
    $('show-count-out').textContent = String(sim.show.count);
    $('count-row').classList.toggle('off', !sim.show.lines || !sim.exact);
    // How the lines of several charges are drawn, while they are: said with the scene, not with the moment.
    const how = !sim.show.lines || sim.lineMode === 'own' ? '' : `about.lines.${sim.lineMode}`;
    $('lines-about').hidden = !how;
    // (Charges that add up to nothing have a rider: far from them there are no lines to follow.)
    const neutral = sim.lineMode === 'traced' && sim.charges.reduce((sum, c) => sum + c.sign, 0) === 0;
    if (how) $('lines-about').textContent = t(how) + (neutral ? ` ${t('about.lines.neutral')}` : '');
    $('rate').value = sim.rate;
    $('rate-out').textContent = '×' + this.num(sim.rate / 3, 2);
    document.body.classList.toggle('paused', sim.paused);
    const play = $('play'), what = t(sim.paused ? 'time.play' : 'time.pause');
    play.title = what;
    play.setAttribute('aria-label', what);
    document.body.classList.toggle('grab', !!(sim.motion && sim.motion.pull));
    $('panel-toggle').setAttribute('aria-expanded', String(!$('panel').hidden));
    for (const b of $('view').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String((b.dataset.view === 'full') === sim.full));
    }
  }

  /**
   * The moment the picture is of, in the simulator's units of time; and whether there
   * is a step kept to go back to, which is what the button for it goes by.
   */
  clock(t, canGoBack) {
    const text = this.t('readout.clock', { t: this.num(t, 3) });
    if (text !== this.lastClock) { $('clock').textContent = text; this.lastClock = text; }
    if (canGoBack !== this.couldGoBack) { $('back').disabled = !canGoBack; this.couldGoBack = canGoBack; }
  }

  /** The speed of the charge, as a fraction of c. */
  speed(v) {
    const text = this.t('readout.speed', { v: this.num(v, 3) });
    if (text !== this.lastSpeed) { $('speed').textContent = text; this.lastSpeed = text; }
  }
}
