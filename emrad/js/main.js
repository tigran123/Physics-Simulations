// The simulator: its state, its clock, and the wiring between the physics, the picture
// and the controls.

import { History, STEP, CAPACITY, VX, VY } from './physics/trajectory.js';
import { FieldLines } from './physics/lines.js';
import { PRESETS, PRESET_IDS, defaults, makeMotion } from './physics/presets.js';
import { View } from './render/view.js';
import { Painter } from './render/canvas.js';
import { FieldMap, MAP_MODES } from './render/glmap.js';
import { Controls } from './ui/controls.js';
import { pickLang, translator, applyStrings, langSwitch } from '../../shared/i18n.js';
import { STRINGS } from './strings.js';

const RATE = 3;              // time units per second of the clock on the wall, to start with
const STEPS_PER_FRAME = 48;  // never more: a tab that slept does not wake to a burst
const ONE_STEP = 8;          // samples the "one step" button advances

const hist = new History(CAPACITY, STEP);
const sim = {
  hist,
  lines: new FieldLines(hist),
  view: new View(),
  cm: 1,                     // the speed of light in the medium; 1 is vacuum
  sign: 1,
  preset: 'free',
  params: Object.fromEntries(PRESET_IDS.map((id) => [id, defaults(id)])),
  motion: null,
  show: { lines: true, count: 24, map: 'rad', gain: 0, arrows: false, fronts: false, grid: true, follow: false },
  mapWorks: false,           // whether this browser can draw the coloured map at all
  paused: false,
  rate: RATE,
  t: 0,
  pull: null,                // where the pointer is pulling the charge to, while it is
};

const canvas = document.getElementById('draw');
const panel = document.getElementById('panel');
const painter = new Painter(canvas);
const map = new FieldMap(document.getElementById('map'));
sim.mapWorks = map.ok;

// ------------------------------------------------------------- the address

// The address says what is on the screen, so that a link to it shows the same.
function readAddress() {
  const q = new URLSearchParams(location.search);
  if (PRESET_IDS.includes(q.get('preset'))) sim.preset = q.get('preset');
  for (const [name, def] of Object.entries(PRESETS[sim.preset].params)) {
    const v = Number(q.get(name));
    if (q.has(name) && Number.isFinite(v)) sim.params[sim.preset][name] = Math.min(def.max, Math.max(def.min, v));
  }
  sim.show.follow = !!PRESETS[sim.preset].follow;
  const flag = (name, into) => { if (q.has(name)) sim.show[into] = q.get(name) !== '0'; };
  flag('lines', 'lines'); flag('fronts', 'fronts'); flag('grid', 'grid'); flag('follow', 'follow');
  flag('arrows', 'arrows');
  if (MAP_MODES.includes(q.get('map'))) sim.show.map = q.get('map');
  const gain = Number(q.get('gain'));
  if (q.has('gain') && gain >= -1 && gain <= 1) sim.show.gain = gain;
  const count = Number(q.get('count'));
  if (count >= 4 && count <= 64) sim.show.count = 2 * Math.round(count / 2);
  if (q.get('sign') === '-1') sim.sign = -1;
  const rate = Number(q.get('rate'));
  if (rate >= 0.25 && rate <= 8) sim.rate = rate;
  if (q.get('paused') === '1') sim.paused = true;
  if (q.get('panel') === '0') panel.hidden = true;
  // ?bare=1: the picture alone, for a thumbnail or a frame in someone's page.
  if (q.get('bare') === '1') { document.body.classList.add('bare'); panel.hidden = true; }
}

let addressTimer = 0;
function writeAddress() {
  clearTimeout(addressTimer);
  addressTimer = setTimeout(() => {
    const old = new URLSearchParams(location.search);
    const q = new URLSearchParams();
    q.set('preset', sim.preset);
    for (const [name, v] of Object.entries(sim.params[sim.preset])) q.set(name, String(v));
    if (sim.sign < 0) q.set('sign', '-1');
    if (!sim.show.lines) q.set('lines', '0');
    if (sim.show.count !== 24) q.set('count', String(sim.show.count));
    if (sim.show.map !== 'rad') q.set('map', sim.show.map);
    if (sim.show.gain !== 0) q.set('gain', String(sim.show.gain));
    if (sim.show.arrows) q.set('arrows', '1');
    if (sim.show.fronts) q.set('fronts', '1');
    if (!sim.show.grid) q.set('grid', '0');
    if (sim.show.follow !== !!PRESETS[sim.preset].follow) q.set('follow', sim.show.follow ? '1' : '0');
    if (sim.rate !== RATE) q.set('rate', String(sim.rate));
    for (const keep of ['lang', 'paused', 'panel', 'bare']) if (old.has(keep)) q.set(keep, old.get(keep));
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }, 300);
}

// ---------------------------------------------------------------- the motion

/** Begins the motion in force from its beginning. */
function start() {
  sim.motion = makeMotion(sim.preset);
  sim.motion.start(hist, sim.t, sim.params[sim.preset]);
  sim.lines.seed(sim.cm);
  sim.pull = null;
  sim.view.cx = 0; sim.view.cy = 0;
  camera();
}

function stepOnce() {
  sim.t += STEP;
  sim.motion.step(hist, sim.t, sim.params[sim.preset]);
  sim.lines.append(sim.cm);
}

/** Where the camera looks: at the charge, or where it was, cutting ahead when the charge leaves. */
function camera() {
  const { view } = sim;
  const o = hist.slotOf(hist.n - 1) * 6;
  const x = hist.buf[o], y = hist.buf[o + 1];
  if (sim.show.follow) { view.cx = x; view.cy = y; return; }
  const m = 0.8;
  if (x > view.right + m) view.cx += x - view.left + m;
  else if (x < view.left - m) view.cx -= view.right - x + m;
  if (y > view.top + m) view.cy += y - view.bottom + m;
  else if (y < view.bottom - m) view.cy -= view.top - y + m;
}

// ----------------------------------------------------------------- the clock

let last = 0, owed = 0;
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
  map.draw(sim);
  painter.draw(sim);
  const o = hist.slotOf(hist.n - 1) * 6;
  controls.speed(Math.hypot(hist.buf[o + VX], hist.buf[o + VY]));
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- the window

function layout() {
  const { view } = sim;
  view.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
  // The charge's place is the middle of what the panel leaves free.
  view.offX = 0; view.offY = 0;
  if (!panel.hidden) {
    const r = panel.getBoundingClientRect();
    if (r.width < view.w * 0.6) view.offX = -(view.w - r.left) / 2;
    else view.offY = -(view.h - r.top) / 2 + 24;
  }
  painter.resize(view);
  map.resize(view);
}
window.addEventListener('resize', layout);

// --------------------------------------------------------------- the pointer

function pullTo(e) {
  const { view } = sim;
  const x = Math.min(view.right - 0.3, Math.max(view.left + 0.3, view.wx(e.clientX)));
  const y = Math.min(view.top - 0.3, Math.max(view.bottom + 0.3, view.wy(e.clientY)));
  sim.pull = { x, y };
  sim.motion.pull(x, y);
}
canvas.addEventListener('pointerdown', (e) => {
  if (sim.preset !== 'free' || e.button > 0) return;
  canvas.setPointerCapture(e.pointerId);
  document.body.classList.add('grabbing');
  pullTo(e);
});
canvas.addEventListener('pointermove', (e) => { if (sim.pull && sim.preset === 'free') pullTo(e); });
const letGo = () => { sim.pull = null; document.body.classList.remove('grabbing'); };
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement) return;
  if (e.key === ' ') { e.preventDefault(); act.playPause(); }
  else if (e.key === 'ArrowRight' || e.key === '.') { e.preventDefault(); act.step(); }
});

// -------------------------------------------------------------- the controls

const act = {
  preset(id) {
    if (id === sim.preset) return;
    sim.preset = id;
    sim.show.follow = !!PRESETS[id].follow;
    start();
    controls.buildParams();
    controls.refresh();
    writeAddress();
  },
  param(name, value) {
    sim.params[sim.preset][name] = value;
    // A steady motion with a new amplitude is another motion: its history is rewritten.
    if (sim.motion.restartOnChange) {
      sim.motion.start(hist, sim.t, sim.params[sim.preset]);
      sim.lines.seed(sim.cm);
    }
    writeAddress();
  },
  sign(s) { sim.sign = s; controls.refresh(); writeAddress(); },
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
};

readAddress();
const controls = new Controls(sim, act);

function speak(lang) {
  const t = translator(STRINGS, lang);
  applyStrings(document, t, lang);
  document.title = t('title');
  controls.setLanguage(t, lang);
}
const lang = pickLang();
langSwitch(document.getElementById('lang'), lang, speak);
speak(lang);

layout();
start();
requestAnimationFrame((now) => { last = now; frame(now); });

// For tools/shot.mjs and for a curious console.
window.emrad = { sim, act, painter, map, STEP, selftest: () => map.selftest(sim) };
