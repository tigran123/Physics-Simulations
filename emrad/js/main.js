// The simulator: its state, its clock, and the wiring between the physics, the picture
// and the controls.

import { History, STEP, CAPACITY, VX, VY } from './physics/trajectory.js';
import { FieldLines } from './physics/lines.js';
import { PRESETS, PRESET_IDS, defaults, makeMotion } from './physics/presets.js';
import { SYSTEMS, PARTICLES, PARTICLE_IDS, SCALE_MIN, SCALE_MAX } from './physics/units.js';
import { View } from './render/view.js';
import { Painter } from './render/canvas.js';
import { FieldMap, MAP_MODES } from './render/glmap.js';
import { Controls } from './ui/controls.js';
import { PhysicsPanel } from './ui/readouts.js';
import { Probe } from './ui/probe.js';
import { pickLang, translator, applyStrings, langSwitch } from '../../shared/i18n.js';
import { pickTheme, themeSwitch } from '../../shared/theme.js';
import { STRINGS } from './strings.js';

const RATE = 3;              // time units per second of the clock on the wall, to start with
const STEPS_PER_FRAME = 48;  // never more: a tab that slept does not wake to a burst
const ONE_STEP = 8;          // samples the "one step" button advances
const KEPT = 'emrad';        // where the reader's choices of view and units are remembered
const PARTICLE = 'proton';   // who the charge is unless a motion or the address says otherwise

const hist = new History(CAPACITY, STEP);
const sim = {
  hist,
  lines: new FieldLines(hist),
  view: new View(),
  theme: pickTheme(),        // 'light' or 'dark': the palette everything is drawn in
  n: 1,                      // the medium's refractive index; 1 is vacuum
  cm: 1,                     // the speed of light in it, 1/n
  // Whether the exact field and its lines can be drawn: they can unless the charge is,
  // or lately was, faster than cm.  If it lately was, they can again from sample `from`
  // on, once the news of everything before that has left the screen.  Otherwise the
  // field is the history integral's, smoothed over the time `sigma`.
  exact: true,
  from: 0,
  sigma: 0.1,
  taper: 128,
  // Who the charge is, and its sign, which is that particle's: setParticle() keeps the
  // two together.  The field knows only the sign; the mass is in the numbers.
  particle: PARTICLE,
  sign: PARTICLES[PARTICLE].sign,
  preset: 'free',
  params: Object.fromEntries(PRESET_IDS.map((id) => [id, defaults(id)])),
  motion: null,
  show: { lines: true, count: 24, map: 'rad', gain: 0, arrows: false, fronts: false, grid: true, follow: false },
  mapWorks: false,           // whether this browser can draw the coloured map at all
  paused: false,
  rate: RATE,
  t: 0,
  pull: null,                // where the pointer is pulling the charge to, while it is

  // The Full view: formulae, numbers in real units, the probe.
  full: window.matchMedia('(min-width: 46rem)').matches,
  units: 'si',
  scale: 0,                  // one unit of length is 10^scale metres
  scaleLabel: '',
  probeOn: false,
  probe: null,
};

const canvas = document.getElementById('draw');
const panel = document.getElementById('panel');
const physics = document.getElementById('physics');
const topbar = document.querySelector('.topbar');
const painter = new Painter(canvas);
const map = new FieldMap(document.getElementById('map'));
sim.mapWorks = map.ok;
const probe = new Probe(document.getElementById('trace'));
sim.probe = probe;

// --------------------------------------------- what is kept, and the address

// The view and the units are the reader's own taste, and are kept between visits.
function readKept() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) || '{}');
    if (typeof kept.full === 'boolean') sim.full = kept.full;
    if (SYSTEMS.includes(kept.units)) sim.units = kept.units;
    if (Number.isInteger(kept.scale) && kept.scale >= SCALE_MIN && kept.scale <= SCALE_MAX) sim.scale = kept.scale;
  } catch { /* nothing kept, or nothing can be */ }
}
function keep() {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ full: sim.full, units: sim.units, scale: sim.scale }));
  } catch { /* as above */ }
}

function setParticle(id) {
  sim.particle = id;
  sim.sign = PARTICLES[id].sign;
}

// The address says what is on the screen, so that a link to it shows the same.
function readAddress() {
  const q = new URLSearchParams(location.search);
  if (PRESET_IDS.includes(q.get('preset'))) sim.preset = q.get('preset');
  for (const [name, def] of Object.entries(PRESETS[sim.preset].params)) {
    const v = Number(q.get(name));
    if (q.has(name) && Number.isFinite(v)) sim.params[sim.preset][name] = Math.min(def.max, Math.max(def.min, v));
  }
  sim.show.follow = !!PRESETS[sim.preset].follow;
  Object.assign(sim.show, PRESETS[sim.preset].show);
  const flag = (name, into) => { if (q.has(name)) sim.show[into] = q.get(name) !== '0'; };
  flag('lines', 'lines'); flag('fronts', 'fronts'); flag('grid', 'grid'); flag('follow', 'follow');
  flag('arrows', 'arrows');
  if (MAP_MODES.includes(q.get('map'))) sim.show.map = q.get('map');
  const gain = Number(q.get('gain'));
  if (q.has('gain') && gain >= -1 && gain <= 1) sim.show.gain = gain;
  const count = Number(q.get('count'));
  if (count >= 4 && count <= 64) sim.show.count = 2 * Math.round(count / 2);
  // The particle: the motion's own, or the one the address names.  An address may also
  // name the sign alone, as older links do: the particle of that sign and the same mass.
  if (PRESETS[sim.preset].particle) setParticle(PRESETS[sim.preset].particle);
  if (PARTICLE_IDS.includes(q.get('particle'))) setParticle(q.get('particle'));
  if (q.has('sign') && [1, -1].includes(Number(q.get('sign'))) && Number(q.get('sign')) !== sim.sign) setParticle(PARTICLES[sim.particle].anti);
  const n = Number(q.get('n'));
  if (q.has('n') && n >= 1 && n <= N_MAX) setMedium(n);
  else if (PRESETS[sim.preset].medium) setMedium(PRESETS[sim.preset].medium);
  const rate = Number(q.get('rate'));
  if (rate >= 0.25 && rate <= 8) sim.rate = rate;
  if (q.get('paused') === '1') sim.paused = true;
  if (q.get('panel') === '0') panel.hidden = true;

  if (q.get('view') === 'basic') sim.full = false;
  else if (q.get('view') === 'full') sim.full = true;
  if (SYSTEMS.includes(q.get('units'))) sim.units = q.get('units');
  const scale = Number(q.get('scale'));
  if (q.has('scale') && Number.isInteger(scale) && scale >= SCALE_MIN && scale <= SCALE_MAX) sim.scale = scale;
  const at = (q.get('probe') || '').split(',').map(Number);
  if (at.length === 2 && at.every(Number.isFinite)) { sim.probeOn = true; probe.x = at[0]; probe.y = at[1]; }

  // ?bare=1: the picture alone, for a thumbnail or a frame in someone's page.
  if (q.get('bare') === '1') { document.body.classList.add('bare'); panel.hidden = true; sim.full = false; }
}

let addressTimer = 0;
function writeAddress() {
  clearTimeout(addressTimer);
  addressTimer = setTimeout(() => {
    const old = new URLSearchParams(location.search);
    const q = new URLSearchParams();
    q.set('preset', sim.preset);
    for (const [name, v] of Object.entries(sim.params[sim.preset])) q.set(name, String(v));
    if (sim.particle !== (PRESETS[sim.preset].particle || PARTICLE)) q.set('particle', sim.particle);
    if (sim.n !== (PRESETS[sim.preset].medium || 1)) q.set('n', String(sim.n));
    const usual = { lines: true, count: 24, map: 'rad', gain: 0, arrows: false, fronts: false, grid: true, ...PRESETS[sim.preset].show };
    if (!sim.show.lines) q.set('lines', '0');
    if (sim.show.count !== 24) q.set('count', String(sim.show.count));
    if (sim.show.map !== usual.map) q.set('map', sim.show.map);
    if (sim.show.gain !== 0) q.set('gain', String(sim.show.gain));
    if (sim.show.arrows) q.set('arrows', '1');
    if (sim.show.fronts !== usual.fronts) q.set('fronts', sim.show.fronts ? '1' : '0');
    if (!sim.show.grid) q.set('grid', '0');
    if (sim.show.follow !== !!PRESETS[sim.preset].follow) q.set('follow', sim.show.follow ? '1' : '0');
    if (sim.rate !== RATE) q.set('rate', String(sim.rate));
    // The view and the units go into the address only once it has named them: a link
    // then shows what its maker saw, and a plain address leaves the reader's own.
    if (old.has('view')) q.set('view', sim.full ? 'full' : 'basic');
    if (old.has('units')) q.set('units', sim.units);
    if (old.has('scale')) q.set('scale', String(sim.scale));
    if (sim.probeOn && sim.full) q.set('probe', `${probe.x.toFixed(2)},${probe.y.toFixed(2)}`);
    for (const name of ['lang', 'theme', 'paused', 'panel', 'bare']) if (old.has(name)) q.set(name, old.get(name));
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }, 300);
}

// ---------------------------------------------------------------- the medium

const N_MAX = 2.5;

function setMedium(n) {
  sim.n = n;
  sim.cm = 1 / n;
  sigma();
}

/**
 * The history integral's smoothing time: what light takes over five pixels of the screen,
 * or over two and a half of the coarser grid the map is drawn on if that is more (a
 * shock front thinner than the grid would come out as a staircase), and never less than
 * the history's own step allows (field.js says why).
 */
function sigma() {
  const pixels = Math.max(5, 2.5 * map.coarse);
  sim.sigma = Math.max(pixels / (sim.view.scale * sim.cm), 2.5 * (1 + 1 / sim.cm) * STEP);
}

/**
 * Settles whether the exact field can be drawn (see `exact` in sim).  A sample is done
 * with when the light it sent has passed every corner of the screen.
 */
function exactness() {
  const { view, cm } = sim, last = sim.lines.fastSerial - hist.first;       // the newest too-fast sample
  sim.from = 0; sim.exact = true;
  if (last < 0) return;
  sim.exact = false;
  if (last >= hist.n - 2) return;
  const b = hist.buf, corners = [view.left, view.bottom, view.right, view.bottom, view.left, view.top, view.right, view.top];
  for (let j = 0; j <= last + 1; j++) {
    const o = hist.slotOf(j) * 6, reach = cm * (hist.n - 1 - j) * hist.h;
    for (let c = 0; c < 8; c += 2) {
      if (Math.hypot(corners[c] - b[o], corners[c + 1] - b[o + 1]) > reach) return;
    }
  }
  sim.from = last + 1; sim.exact = true;
}

// ---------------------------------------------------------------- the motion

/** Begins the motion in force from its beginning. */
function start() {
  sim.motion = makeMotion(sim.preset);
  sim.motion.start(hist, sim.t, sim.params[sim.preset]);
  sim.lines.seed(sim.cm);
  sim.pull = null;
  sim.view.cx = 0; sim.view.cy = 0;
  probe.clear();
  camera();
  exactness();
}

function stepOnce() {
  sim.t += STEP;
  sim.motion.step(hist, sim.t, sim.params[sim.preset]);
  sim.lines.append(sim.cm);
  if (sim.probeOn && sim.full) probe.sample(sim);
}

/** Where the camera looks: at the charge, or where it was, cutting ahead when the charge leaves. */
function camera() {
  const { view } = sim;
  const o = hist.slotOf(hist.n - 1) * 6;
  const x = hist.buf[o], y = hist.buf[o + 1];
  if (sim.show.follow) { view.cx = x; view.cy = y; }
  else {
    const m = 0.8;
    if (x > view.right + m) view.cx += x - view.left + m;
    else if (x < view.left - m) view.cx -= view.right - x + m;
    if (y > view.top + m) view.cy += y - view.bottom + m;
    else if (y < view.bottom - m) view.cy -= view.top - y + m;
  }
  // The probe stands in the lab.  When the camera has left it behind, the next one along
  // comes into view at the other edge.
  const w = view.right - view.left, h = view.top - view.bottom;
  if (probe.x < view.left || probe.x > view.right) {
    probe.x = view.left + ((((probe.x - view.left) % w) + w) % w);
    probe.clear();
  }
  if (probe.y < view.bottom || probe.y > view.top) {
    probe.y = view.bottom + ((((probe.y - view.bottom) % h) + h) % h);
    probe.clear();
  }
}

// ----------------------------------------------------------------- the clock

let last = 0, owed = 0, before = 0, wasExact = true;
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!sim.paused) {
    owed += dt * sim.rate;
    let steps = Math.floor(owed / STEP);
    owed -= steps * STEP;
    if (steps > STEPS_PER_FRAME) { steps = STEPS_PER_FRAME; owed = 0; }
    for (let i = 0; i < steps; i++) stepOnce();
  }
  camera();
  exactness();
  if (sim.exact !== wasExact) { wasExact = sim.exact; controls.refresh(); }
  map.tune(now - before);
  before = now;
  sigma();
  map.draw(sim);
  painter.draw(sim);
  const o = hist.slotOf(hist.n - 1) * 6;
  controls.speed(Math.hypot(hist.buf[o + VX], hist.buf[o + VY]));
  physicsPanel.update();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- the window

function layout() {
  const { view } = sim;
  document.body.classList.toggle('full', sim.full);
  physics.hidden = !sim.full;
  view.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
  // The panels hang below the top bar, which on a narrow screen may take two rows.
  document.documentElement.style.setProperty('--topbar', `${Math.round(topbar.getBoundingClientRect().bottom)}px`);
  // The charge's place is the middle of what the panels leave free.
  let left = 0, right = view.w, top = 0, bottom = view.h;
  for (const el of [panel, physics]) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.width > view.w * 0.6) {                       // a sheet across the screen
      if (r.top > view.h / 2) bottom = Math.min(bottom, r.top); else top = Math.max(top, r.bottom);
    } else if (r.left > view.w / 2) right = Math.min(right, r.left);
    else left = Math.max(left, r.right);
  }
  view.offX = (left + right) / 2 - view.w / 2;
  view.offY = (top + bottom) / 2 - view.h / 2;
  sigma();
  painter.resize(view);
}
window.addEventListener('resize', layout);

// --------------------------------------------------------------- the pointer

let dragging = null;         // 'charge' or 'probe'
function pullTo(e) {
  const { view } = sim;
  const x = Math.min(view.right - 0.3, Math.max(view.left + 0.3, view.wx(e.clientX)));
  const y = Math.min(view.top - 0.3, Math.max(view.bottom + 0.3, view.wy(e.clientY)));
  if (dragging === 'probe') {
    probe.x = x; probe.y = y;
    probe.clear();
    writeAddress();
  } else {
    sim.pull = { x, y };
    sim.motion.pull(x, y);
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  if (sim.full && sim.probeOn && probe.hit(sim.view, e.clientX, e.clientY)) dragging = 'probe';
  else if (sim.preset === 'free') dragging = 'charge';
  else return;
  canvas.setPointerCapture(e.pointerId);
  document.body.classList.add('grabbing');
  pullTo(e);
});
canvas.addEventListener('pointermove', (e) => { if (dragging) pullTo(e); });
const letGo = () => { dragging = null; sim.pull = null; document.body.classList.remove('grabbing'); };
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement
      || e.target instanceof HTMLAnchorElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === ' ') { e.preventDefault(); act.playPause(); }
  else if (e.key === 'ArrowRight' || e.key === '.') { e.preventDefault(); act.step(); }
});

// -------------------------------------------------------------- the controls

const act = {
  preset(id) {
    if (id === sim.preset) return;
    sim.preset = id;
    sim.show.follow = !!PRESETS[id].follow;
    // A motion may bring a medium with it, and things worth seeing in it; it does not
    // take away a medium already chosen.
    if (PRESETS[id].medium && sim.n === 1) setMedium(PRESETS[id].medium);
    Object.assign(sim.show, PRESETS[id].show);
    if (PRESETS[id].particle) setParticle(PRESETS[id].particle);
    start();
    controls.buildParams();
    controls.refresh();
    physicsPanel.refresh();
    writeAddress();
  },
  param(name, value) {
    sim.params[sim.preset][name] = value;
    // A steady motion with a new amplitude is another motion: its history is rewritten.
    if (sim.motion.restartOnChange) {
      sim.motion.start(hist, sim.t, sim.params[sim.preset]);
      sim.lines.seed(sim.cm);
      probe.clear();
      exactness();
    }
    writeAddress();
  },
  // Turning the sign turns the particle into its antiparticle; choosing a particle
  // chooses its sign.  Either way the two controls say the same thing afterwards.
  sign(s) { if (s !== sim.sign) act.particle(PARTICLES[sim.particle].anti); },
  particle(id) {
    const turned = PARTICLES[id].sign !== sim.sign;
    setParticle(id);
    if (turned) probe.clear();
    controls.refresh(); physicsPanel.refresh(); writeAddress();
  },
  medium(n) {
    setMedium(n);
    sim.lines.seed(sim.cm);          // the same motion, against another light speed
    probe.clear();
    exactness();
    controls.refresh();
    physicsPanel.refresh();
    writeAddress();
  },
  show(name, on) { sim.show[name] = on; controls.refresh(); writeAddress(); },
  count(n) { sim.show.count = n; controls.refresh(); writeAddress(); },
  rate(r) { sim.rate = r; controls.refresh(); writeAddress(); },
  playPause() { sim.paused = !sim.paused; controls.refresh(); },
  step() {
    if (!sim.paused) { sim.paused = true; controls.refresh(); }
    for (let i = 0; i < ONE_STEP; i++) stepOnce();
  },
  reset() { start(); },
  panel(open) { panel.hidden = !open; layout(); controls.refresh(); },

  view(full) {
    sim.full = full;
    // On a narrow screen the two panels together leave no room for the picture.
    if (full && !window.matchMedia('(min-width: 46rem)').matches) panel.hidden = true;
    keep(); layout(); controls.refresh(); physicsPanel.refresh(); writeAddress();
  },
  units(system) { sim.units = system; keep(); sim.scaleLabel = physicsPanel.scaleLabel(); physicsPanel.refresh(); writeAddress(); },
  scale(exponent) { sim.scale = exponent; keep(); sim.scaleLabel = physicsPanel.scaleLabel(); physicsPanel.refresh(); writeAddress(); },
  probe(on) { sim.probeOn = on; probe.clear(); physicsPanel.refresh(); writeAddress(); },
};

readKept();
readAddress();
const controls = new Controls(sim, act);
const physicsPanel = new PhysicsPanel(sim, probe, act);

function speak(lang) {
  const t = translator(STRINGS, lang);
  applyStrings(document, t, lang);
  document.title = t('title');
  controls.setLanguage(t, lang);
  physicsPanel.setLanguage(t, lang);
  sim.scaleLabel = physicsPanel.scaleLabel();
}
const lang = pickLang();
themeSwitch(document.getElementById('theme'), sim.theme, (theme) => { sim.theme = theme; });
langSwitch(document.getElementById('lang'), lang, speak);

layout();
start();
speak(lang);
layout();                    // again: the panels have their text now, and their size
requestAnimationFrame((now) => { last = now; frame(now); });

// For tools/shot.mjs and for a curious console.
window.emrad = { sim, act, painter, map, probe, STEP, selftest: () => map.selftest(sim) };
