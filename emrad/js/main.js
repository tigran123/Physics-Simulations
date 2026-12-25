// The simulator: its state, its clock, and the wiring between the physics, the picture
// and the controls.

import { History, STEP, CAPACITY, VX, VY } from './physics/trajectory.js';
import { FieldLines } from './physics/lines.js';
import { fieldSum } from './physics/field.js';
import { traceLines, gridField, between } from './physics/tracer.js';
import { Undo } from './physics/undo.js';
import { PRESETS, ALL_IDS, MAX_CHARGES, defaults, makeMotion } from './physics/presets.js';
import { SYSTEMS, PARTICLES, PARTICLE_IDS, SCALE_MIN, SCALE_MAX } from './physics/units.js';
import { View } from '../../shared/view.js';
import { Painter } from './render/canvas.js';
import { FieldMap, MAP_MODES } from './render/glmap.js';
import { PondMap } from './render/pondmap.js';
import { SQUARES, slowestWave, waterSeconds } from './physics/water.js';
import { Controls } from './ui/controls.js';
import { PhysicsPanel } from './ui/readouts.js';
import { Probe } from './ui/probe.js';
import { Tips } from '../../shared/tips.js';
import { pickLang, translator, applyStrings, langSwitch } from '../../shared/i18n.js';
import { pickTheme, themeSwitch } from '../../shared/theme.js';
import { keepCopy } from '../../shared/app.js';
import { STRINGS } from './strings.js';

const RATE = 3;              // time units per second of the clock on the wall, to start with
const STEPS_PER_FRAME = 48;  // never more: a tab that slept does not wake to a burst
const ONE_STEP = 8;          // samples the "one step" button advances
const KEPT = 'emrad';        // where the reader's choices of view and units are remembered
const PARTICLE = 'proton';   // who the charge is unless a motion or the address says otherwise
// What is drawn, unless a motion or the address says otherwise.
const SHOW = { lines: true, count: 24, map: 'rad', gain: 0, arrows: false, fronts: false, grid: true, follow: false };
const DEPTH = 0.5;           // the pond's depth, cm, unless the address says otherwise: a ripple tank's
const DEPTH_MIN = 0.3, DEPTH_MAX = 30;
const SQUARE = 2;            // and what one grid square is on the water, cm: a finger's size of scene

// The charges there may be: each with a history of its own, and its own lines.  A motion
// (a scene, physics/presets.js) takes as many as it has parts.  The first is the lead:
// the charge the numbers are about, the one the camera follows, and all there is in a
// motion of one charge; sim.hist, sim.lines and sim.sign are its own.
const undo = new Undo(2048, ONE_STEP);       // what lets a step be taken back: 256 steps of it, 32 units of time
const pool = Array.from({ length: MAX_CHARGES }, () => {
  const h = new History(CAPACITY, STEP);
  return { hist: h, lines: new FieldLines(h), sign: 1 };
});
const hist = pool[0].hist;
const sim = {
  hist,
  lines: pool[0].lines,
  charges: [pool[0]],        // those in the motion in force, the lead first: { hist, lines, sign }
  hists: [hist],             // and their histories, as the motion wants them
  // How the field lines are drawn.  'own': one charge, its own exact lines (lines.js).
  // 'flux': several charges on one axis, the curves of constant flux, drawn by the map's
  // shader (flux.js).  'traced': several charges otherwise, followed through the summed
  // field every frame (tracer.js) and left in `traced`.
  lineMode: 'own',
  traced: null,
  traceMs: 0,
  // Lines to a charge.  The slider's number is for one charge or two; three get two
  // thirds of it each and four a half, so that the picture is no more crowded.
  get linesEach() {
    const n = this.charges.length, share = n <= 2 ? 1 : n === 3 ? 2 / 3 : 1 / 2;
    return Math.max(4, 2 * Math.round((this.show.count * share) / 2));
  },
  view: new View(),
  theme: pickTheme(),        // 'light' or 'dark': the palette everything is drawn in
  n: 1,                      // the medium's refractive index; 1 is vacuum
  cm: 1,                     // the speed of light in it, 1/n
  // Whether the exact field and its lines can be drawn: they can unless a charge is,
  // or lately was, faster than cm.  If it lately was, they can again from sample `from`
  // on, once the news of everything before that has left the screen.  Otherwise the
  // field is the history integral's, smoothed over the time `sigma`.
  exact: true,
  from: 0,
  sigma: 0.1,
  taper: 128,
  // Who the lead charge is, and its sign, which is that particle's: setParticle() keeps
  // the two together, and the other charges' signs with them (each is the lead's, or the
  // opposite, as the motion says).  The field knows only the signs; the mass is in the numbers.
  particle: PARTICLE,
  sign: PARTICLES[PARTICLE].sign,
  preset: 'free',
  params: Object.fromEntries(ALL_IDS.map((id) => [id, defaults(id)])),
  motion: null,
  show: { ...SHOW },
  mapWorks: false,           // whether this browser can draw the coloured map at all
  paused: false,
  rate: RATE,
  t: 0,
  pull: null,                // { x, y, of }: where the pointer is pulling a charge to, and which, while it is

  // The Full view: formulae, numbers in real units, the probe.
  full: window.matchMedia('(min-width: 46rem)').matches,
  units: 'si',
  tips: true,                // whether a name explains itself under the pointer
  dir: 1,                    // which way round the circle: +1 anticlockwise, −1 clockwise
  scale: 0,                  // one unit of length is 10^scale metres
  scaleLabel: '',
  probeOn: false,
  probe: null,

  // The pond beside the field: a finger on water, going where the charge goes.  `square`
  // is what one grid square is on the water, in cm.
  // `slowest` is the slowest wave on that water, cm/s, and `tau` the seconds of the water's
  // time to one unit of the simulator's; the rest are words for the picture.
  water: {
    on: false, depth: DEPTH, square: SQUARE, view: new View(), beside: true,
    slowest: 1, tau: 1, names: { light: '', water: '' }, caption: '', bar: '',
  },
};

const canvas = document.getElementById('draw');
const panel = document.getElementById('panel');
const physics = document.getElementById('physics');
const topbar = document.querySelector('.topbar');
const painter = new Painter(canvas);
const map = new FieldMap(document.getElementById('map'));
sim.mapWorks = map.ok;
const pond = new PondMap(document.getElementById('pond'), new URLSearchParams(location.search).get('pond'));
const probe = new Probe(document.getElementById('trace'));
sim.probe = probe;

// --------------------------------------------- what is kept, and the address

// The view, the units and whether names explain themselves are the reader's own taste,
// and are kept between visits.
function readKept() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) || '{}');
    if (typeof kept.full === 'boolean') sim.full = kept.full;
    if (SYSTEMS.includes(kept.units)) sim.units = kept.units;
    if (typeof kept.tips === 'boolean') sim.tips = kept.tips;
    if (Number.isInteger(kept.scale) && kept.scale >= SCALE_MIN && kept.scale <= SCALE_MAX) sim.scale = kept.scale;
  } catch { /* nothing kept, or nothing can be */ }
}
function keep() {
  try {
    localStorage.setItem(KEPT, JSON.stringify({ full: sim.full, units: sim.units, scale: sim.scale, tips: sim.tips }));
  } catch { /* as above */ }
}

function setParticle(id) {
  sim.particle = id;
  sim.sign = PARTICLES[id].sign;
  signs();
}
/** Gives every charge its sign: the lead's, or the opposite, as its part of the motion says. */
function signs() {
  if (!sim.motion) return;
  sim.charges.forEach((c, i) => { c.sign = sim.sign * sim.motion.parts[i].sign; });
}

// The address says what is on the screen, so that a link to it shows the same.
function readAddress() {
  const q = new URLSearchParams(location.search);
  if (ALL_IDS.includes(q.get('preset'))) sim.preset = q.get('preset');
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
  if (q.get('dir') === 'cw') sim.dir = -1;
  if (q.get('water') === '1') sim.water.on = true;
  const depth = Number(q.get('depth'));
  if (q.has('depth') && depth >= DEPTH_MIN && depth <= DEPTH_MAX) sim.water.depth = depth;
  if (SQUARES.includes(Number(q.get('square')))) sim.water.square = Number(q.get('square'));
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
    if (sim.dir < 0 && sim.motion.turn) q.set('dir', 'cw');
    if (sim.water.on) {
      q.set('water', '1');
      if (sim.water.depth !== DEPTH) q.set('depth', String(sim.water.depth));
      if (sim.water.square !== SQUARE) q.set('square', String(sim.water.square));
    }
    const usual = { ...SHOW, ...PRESETS[sim.preset].show };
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
    for (const name of ['lang', 'theme', 'panel', 'bare', 'pond', 'trace']) if (old.has(name)) q.set(name, old.get(name));
    if (old.has('paused') && sim.paused) q.set('paused', '1');       // a clock set running again is not a stopped one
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
 * with when the light it sent has passed every corner of the screen.  With several
 * charges it is all or none: the newest too-fast sample of any of them counts for all
 * (their histories keep step, so one sample number serves).
 */
function exactness() {
  const { view, cm } = sim;
  let last = -1;                                    // the newest too-fast sample
  for (const c of sim.charges) last = Math.max(last, c.lines.fastSerial - c.hist.first);
  sim.from = 0; sim.exact = true;
  if (last < 0) return;
  sim.exact = false;
  if (last >= hist.n - 2) return;
  const corners = [view.left, view.bottom, view.right, view.bottom, view.left, view.top, view.right, view.top];
  for (const c of sim.charges) {
    const b = c.hist.buf;
    for (let j = 0; j <= last + 1; j++) {
      const o = c.hist.slotOf(j) * 6, reach = cm * (hist.n - 1 - j) * hist.h;
      for (let k = 0; k < 8; k += 2) {
        if (Math.hypot(corners[k] - b[o], corners[k + 1] - b[o + 1]) > reach) return;
      }
    }
  }
  sim.from = last + 1; sim.exact = true;
}

// ------------------------------------------------------------------ the pond

/**
 * Sees that the pond is the one the pane, the water and the medium call for, and begins
 * it afresh if it is a new one, or if asked to.
 */
function tendPond(afresh = false) {
  const w = sim.water;
  w.slowest = slowestWave(w.depth).c;
  w.tau = waterSeconds(w.square, w.depth, sim.n);
  if (!sim.water.on || !sim.motion) return;
  if ((pond.fit(sim) || afresh) && pond.pond) pond.restart(sim);
}

// ---------------------------------------------------------------- the motion

/** Begins the motion in force from its beginning: the clock at nothing, and no step to take back. */
function start() {
  sim.t = 0;
  sim.motion = makeMotion(sim.preset, sim.params[sim.preset]);
  sim.charges = pool.slice(0, sim.motion.parts.length);
  sim.hists = sim.charges.map((c) => c.hist);
  sim.lineMode = sim.charges.length === 1 ? 'own' : sim.motion.axis && map.ok ? 'flux' : 'traced';
  waterWords();                // one charge or several: the panes are named accordingly
  signs();
  if (sim.motion.turn) sim.motion.dir = sim.dir;
  sim.motion.start(sim.hists, sim.t, sim.params[sim.preset]);
  for (const c of sim.charges) c.lines.seed(sim.cm);
  undo.clear(sim.charges.length);
  sim.pull = null;
  sim.view.cx = 0; sim.view.cy = 0;
  probe.clear();
  camera();
  exactness();
  tendPond(true);
}

/** The charges one sample on, and their lines with them; what that overwrites is kept, for a step back. */
function advance() {
  undo.before(sim.charges, sim.motion);
  sim.t += STEP;
  sim.motion.step(sim.hists, sim.t, sim.params[sim.preset]);
  for (const c of sim.charges) c.lines.append(sim.cm);
  undo.after(sim.charges);
}

function stepOnce() {
  advance();
  if (sim.water.on && pond.pond) pond.advance(sim);
  if (sim.probeOn && sim.full) probe.sample(sim);
}

/** Where the camera looks: at the lead charge, or where it was, cutting ahead when the charge leaves. */
function camera() {
  const { view } = sim, other = sim.water.on ? sim.water.view : view;
  const o = hist.slotOf(hist.n - 1) * 6;
  const x = hist.buf[o], y = hist.buf[o + 1];
  if (sim.show.follow) { view.cx = x; view.cy = y; }
  else {
    // With two panes the charge is kept in sight in both: within what both of them show.
    other.cx = view.cx; other.cy = view.cy;
    const left = Math.max(view.left, other.left), right = Math.min(view.right, other.right);
    const bottom = Math.max(view.bottom, other.bottom), top = Math.min(view.top, other.top);
    const m = 0.8;
    if (x > right + m) view.cx += x - left + m;
    else if (x < left - m) view.cx -= right - x + m;
    if (y > top + m) view.cy += y - bottom + m;
    else if (y < bottom - m) view.cy -= top - y + m;
  }
  other.cx = view.cx; other.cy = view.cy;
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

// --------------------------------------------------------- lines to be followed

// ?trace=cpu: follow the lines through the exact field, as where the card cannot hand a
// grid of it back.  It is slow, so half the lines, each a little less exactly.
const exactOnly = new URLSearchParams(location.search).get('trace') === 'cpu';
const four = new Float64Array(4);
const exactField = (x, y, out) => { fieldSum(sim.charges, sim.cm, x, y, hist.tLast, four, sim.from); out[0] = four[0]; out[1] = four[1]; };

/** What the tracer is told: the box to stay in is the screen and a fifth of it beyond each edge. */
function tracing(count = sim.linesEach, tol) {
  const { view } = sim, mx = 0.2 * (view.right - view.left), my = 0.2 * (view.top - view.bottom);
  return { cm: sim.cm, t: hist.tLast, count, tol, from: sim.from, box: [view.left - mx, view.bottom - my, view.right + mx, view.top + my] };
}

/**
 * How fine a grid of the field the lines are to be followed through: CSS pixels to a
 * cell.  The faster a charge, the thinner the shells its turns send out (a charge at
 * 0.8 c on a circle sends a front a few hundredths of a unit thick), and a line that
 * crosses one must find it in the grid.  Measured against lines followed through the
 * exact field: at 0.47 c (the atom's electron) five pixels a cell leave one line in ten
 * three pixels out and three keep them within one and a half; at 0.8 c five leave them
 * tens of pixels out, three about ten, two under five.  A finer grid costs the card
 * little (one millisecond at five pixels, four at two, on the card this was written
 * with, for a screen of 1920 by 1080) and the read-back in proportion to its points.
 */
function cellFor() {
  let top = 0;
  for (const c of sim.charges) top = Math.max(top, c.hist.maxSpeed());
  top /= sim.cm;
  return top < 0.35 ? 5 : top < 0.6 ? 3 : 2;
}

/** Follows the field lines of several charges, for this frame's picture (sim.traced). */
function trace() {
  sim.traced = null;
  if (sim.lineMode !== 'traced' || !sim.show.lines || !sim.exact) return;
  const grid = exactOnly ? null : map.grid(sim, cellFor());
  if (grid) sim.traced = traceLines(sim.charges, gridField(grid, sim.charges, sim.cm, hist.tLast, sim.from), tracing());
  else sim.traced = traceLines(sim.charges, exactField, tracing(Math.max(4, 2 * Math.round(sim.linesEach / 4)), 5e-4));
}

/**
 * Lines followed through the card's grid against the same lines followed through the
 * exact field: how far apart, in CSS pixels, each pair is at worst, as the lines are
 * drawn.  The middle one of those, the one nine tenths of the way up, and the worst.
 * A line is the same line in both if it has the same charge and the same place in its
 * fan; `unpaired` counts those drawn in one and not in the other (a minus's line that
 * just reaches a plus by one field and just misses it by the other).
 */
function linesSelftest() {
  if (sim.lineMode !== 'traced' || !sim.exact) return { skipped: 'no lines to follow here' };
  const grid = map.grid(sim, cellFor());
  if (!grid) return { skipped: 'the card hands back no grid' };
  const a = traceLines(sim.charges, gridField(grid, sim.charges, sim.cm, hist.tLast, sim.from), tracing());
  const b = traceLines(sim.charges, exactField, tracing());
  const key = (l) => `${l.of}:${l.slot}`, other = new Map(b.map((l) => [key(l), l]));
  const pairs = a.filter((l) => other.has(key(l))).map((l) => [l, other.get(key(l))]);
  if (!pairs.length) return { lines: a.length, unpaired: a.length + b.length };
  const { view } = sim, q = [0, 0];
  const drawn = (line) => {
    const poly = [];
    for (let k = 0; k + 1 < line.n; k++) for (let m = 0; m < 6; m++) { between(line, k, m / 6, q); poly.push(q[0], q[1]); }
    return poly;
  };
  const off = pairs.map(([line, twin]) => {
    const mine = drawn(line), poly = drawn(twin);
    let worst = 0;
    for (let v = 0; v < mine.length; v += 2) {
      const x = mine[v], y = mine[v + 1];
      if (x < view.left || x > view.right || y < view.bottom || y > view.top) continue;
      let best = Infinity;
      for (let j = 0; j + 3 < poly.length; j += 2) {
        const ax = poly[j], ay = poly[j + 1], bx = poly[j + 2] - ax, by = poly[j + 3] - ay, L = bx * bx + by * by;
        const u = L > 0 ? Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / L)) : 0;
        best = Math.min(best, Math.hypot(x - ax - u * bx, y - ay - u * by));
      }
      worst = Math.max(worst, best);
    }
    return worst * view.scale;
  }).sort((p, r) => p - r);
  return { lines: a.length, unpaired: a.length + b.length - 2 * pairs.length, median: off[off.length >> 1], ninth: off[Math.floor(0.9 * (off.length - 1))], worst: off[off.length - 1] };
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
  if (sim.water.on) pond.tune(now - before);
  before = now;
  sigma();
  // The lines first: their grid is read back from the card, which makes the card finish
  // what it has been asked for, and that should be the small grid and not the whole map.
  const began = performance.now();
  trace();
  sim.traceMs += 0.1 * (performance.now() - began - sim.traceMs);      // what following the lines costs a frame, smoothed
  map.draw(sim);
  if (sim.water.on) {
    tendPond();              // a pond of another size may have been asked for, or the card may have lost this one
    if (pond.pond) { pond.follow(sim); pond.draw(sim); }
  }
  painter.draw(sim);
  const o = hist.slotOf(hist.n - 1) * 6;
  controls.speed(Math.hypot(hist.buf[o + VX], hist.buf[o + VY]));
  controls.clock(sim.t, undo.target >= 0);
  physicsPanel.update();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- the window

function layout() {
  const { view } = sim, W = window.innerWidth, H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  document.body.classList.toggle('full', sim.full);
  physics.hidden = !sim.full;
  // The panels hang below the top bar, which on a narrow screen may take two rows.
  const bar = Math.round(topbar.getBoundingClientRect().bottom);
  document.documentElement.style.setProperty('--topbar', `${bar}px`);
  // What the panels leave free of the window.
  let left = 0, right = W, top = 0, bottom = H;
  const covers = [];
  for (const el of [panel, physics]) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    covers.push(r);
    if (r.width > W * 0.6) {                            // a sheet across the screen: below the middle, or above it
      if (r.top + r.bottom > H) bottom = Math.min(bottom, r.top); else top = Math.max(top, r.bottom);
    } else if (r.left > W / 2) right = Math.min(right, r.left);
    else left = Math.max(left, r.right);
  }
  // One pane, or two: the field's and the pond's, beside each other or one above the
  // other, whichever leaves the free part of each nearer to square.
  const panes = [[view, 0, 0, W, H]];
  if (sim.water.on) {
    const fw = right - left, fh = bottom - top, oblong = (w, h) => Math.max(w / h, h / w);
    sim.water.beside = oblong(fw / 2, fh) <= oblong(fw, fh / 2);
    if (sim.water.beside) {
      const x = Math.round((left + right) / 2);
      panes[0] = [view, 0, 0, x, H]; panes.push([sim.water.view, x, 0, W - x, H]);
    } else {
      const y = Math.round((top + bottom) / 2);
      panes[0] = [view, 0, 0, W, y]; panes.push([sim.water.view, 0, y, W, H - y]);
    }
  }
  const scale = Math.sqrt((W * H) / panes.length) / 15;
  for (const [v, x0, y0, w, h] of panes) {
    v.place(x0, y0, w, h, dpr, scale);
    // The charge's place is the middle of what is free of this pane.
    const f = v.free;
    f.left = Math.max(left, x0) - x0; f.right = Math.min(right, x0 + w) - x0;
    f.top = Math.max(top, y0) - y0; f.bottom = Math.min(bottom, y0 + h) - y0;
    v.offX = (f.left + f.right) / 2 - w / 2;
    v.offY = (f.top + f.bottom) / 2 - h / 2;
    // The pane's name goes under the top bar, and its scale bar where no panel hides it.
    v.head = Math.max(f.top, bar - y0);
    const bx = x0 + 18, by = y0 + h - 22;
    v.barX = covers.some((r) => bx >= r.left && bx <= r.right && by >= r.top && by <= r.bottom) ? f.left + 18 : 18;
  }
  const put = (el, v) => {
    el.style.left = `${v.x0}px`; el.style.top = `${v.y0}px`; el.style.right = 'auto'; el.style.bottom = 'auto';
    el.style.width = `${v.w}px`; el.style.height = `${v.h}px`;
  };
  put(map.canvas, view);
  pond.canvas.hidden = !sim.water.on;
  if (sim.water.on) put(pond.canvas, sim.water.view);
  sigma();
  painter.resize(W, H, dpr);
  tendPond();
}
window.addEventListener('resize', layout);

// --------------------------------------------------------------- the pointer

let dragging = null;         // 'charge' or 'probe'
let grip = sim.view;         // the pane the pointer went down in: a charge can be pulled in either
function pullTo(e) {
  const view = grip;
  const x = Math.min(view.right - 0.3, Math.max(view.left + 0.3, view.wx(e.clientX - view.x0)));
  const y = Math.min(view.top - 0.3, Math.max(view.bottom + 0.3, view.wy(e.clientY - view.y0)));
  if (dragging === 'probe') {
    probe.x = x; probe.y = y;
    probe.clear();
    writeAddress();
  } else {
    // A new hold is of the charge nearest the pointer, among those that can be pulled.
    const of = sim.pull ? sim.pull.of : sim.motion.grab(sim.hists, x, y);
    sim.pull = { x, y, of };
    sim.motion.pull(x, y);
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  grip = sim.water.on && sim.water.view.holds(e.clientX, e.clientY) ? sim.water.view : sim.view;
  if (sim.full && sim.probeOn && grip === sim.view && probe.hit(sim.view, e.clientX - sim.view.x0, e.clientY - sim.view.y0)) dragging = 'probe';
  else if (sim.motion.pull) dragging = 'charge';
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
  // The two keys by their place on the keyboard as well as by what they type: in the
  // Russian layout they type «ю» and «б».
  else if (e.key === 'ArrowRight' || e.key === '.' || e.code === 'Period') { e.preventDefault(); act.step(); }
  else if (e.key === 'ArrowLeft' || e.key === ',' || e.code === 'Comma') { e.preventDefault(); act.back(); }
});

// -------------------------------------------------------------- the controls

const act = {
  preset(id) {
    // The button of the motion in force does nothing, except the circle's: it turns the charge round.
    if (id === sim.preset) { if (sim.motion.turn) act.turn(); return; }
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
    if (PRESETS[sim.preset].params[name].remake) {
      // Another number of charges is another scene: begun afresh.
      start();
      controls.refresh();
      physicsPanel.refresh();
    } else if (sim.motion.restartOnChange) {
      // A steady motion with a new amplitude is another motion: its history is rewritten.
      sim.motion.start(sim.hists, sim.t, sim.params[sim.preset]);
      for (const c of sim.charges) c.lines.seed(sim.cm);
      undo.clear();                  // the past has been rewritten: there is none of the old to go back to
      probe.clear();
      exactness();
    }
    writeAddress();
  },
  // The charge on its circle slows, stops and goes back the other way; nothing is
  // rewritten, and the field shows the turn as it shows a stop.
  turn() { sim.dir = -sim.dir; sim.motion.turn(sim.dir); controls.refresh(); writeAddress(); },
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
    for (const c of sim.charges) c.lines.seed(sim.cm);      // the same motion, against another light speed
    undo.clear();
    probe.clear();
    exactness();
    tendPond();                      // and the finger against the water's waves as the charge against light
    waterWords();
    controls.refresh();
    physicsPanel.refresh();
    writeAddress();
  },
  water(on) { sim.water.on = on; layout(); waterWords(); controls.refresh(); physicsPanel.refresh(); writeAddress(); },
  depth(cm) { sim.water.depth = Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, cm)); tendPond(); waterWords(); controls.refresh(); writeAddress(); },
  square(cm) { sim.water.square = cm; tendPond(); waterWords(); controls.refresh(); writeAddress(); },
  show(name, on) { sim.show[name] = on; controls.refresh(); writeAddress(); },
  count(n) { sim.show.count = n; controls.refresh(); writeAddress(); },
  rate(r) { sim.rate = r; controls.refresh(); writeAddress(); },
  playPause() { sim.paused = !sim.paused; controls.refresh(); },
  step() {
    if (!sim.paused) { sim.paused = true; controls.refresh(); }
    for (let i = 0; i < ONE_STEP; i++) stepOnce();
  },
  // One step back: the charges, their past and their field as they were a step ago,
  // exactly (physics/undo.js).  The pond cannot be run backward, its damping being one
  // way: it is begun afresh from the past as it now stands, as after a cut of the camera.
  back() {
    if (!sim.paused) sim.paused = true;
    const t0 = sim.t;
    const undone = undo.back(sim.charges, sim.motion, (again, gone) => { sim.t = t0 - gone * STEP; for (let i = 0; i < again; i++) advance(); });
    if (undone) {
      sim.t = t0 - undone * STEP;
      if (sim.motion.dir) sim.dir = sim.motion.dir;        // a turn round the circle, taken back with the rest
      sim.pull = null;
      if (sim.probeOn && sim.full) { probe.back(undone + 1); probe.sample(sim); }
      camera();
      exactness();
      tendPond(true);
    }
    controls.refresh();
    writeAddress();
  },
  // Start again: the motion from its beginning, with every setting as choosing this
  // motion afresh would have it: its sliders, the way round, the particle, the medium,
  // what is drawn, the pond's depth and size, where the probe stands, the speed of time.
  // The clock is put at nothing and left as it is found: running if it was running, and
  // stopped if it was stopped, so that a motion can be stepped through from its beginning.  (A steady motion has no beginning to go back to: begun again
  // with the settings it had, a circle would show the same picture with the charge moved.)
  // Left alone is how the reader has arranged the screen: the view and the panels, the
  // units and the scale, whether the pond and the probe are out, the language, the theme.
  reset() {
    const id = sim.preset;
    Object.assign(sim.params[id], defaults(id));
    sim.dir = 1;
    Object.assign(sim.show, SHOW, { follow: !!PRESETS[id].follow }, PRESETS[id].show);
    setParticle(PRESETS[id].particle || PARTICLE);
    setMedium(PRESETS[id].medium || 1);
    sim.water.depth = DEPTH; sim.water.square = SQUARE;
    sim.rate = RATE;
    probe.home();
    start();
    waterWords();
    controls.buildParams();
    controls.refresh();
    physicsPanel.refresh();
    writeAddress();
  },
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
  tips(on) { sim.tips = on; tips.set(on); keep(); physicsPanel.refresh(); },
};

readKept();
readAddress();
const controls = new Controls(sim, act);
const physicsPanel = new PhysicsPanel(sim, probe, act);
const tips = new Tips(document.getElementById('tip'), sim.tips);

function speak(lang) {
  const t = translator(STRINGS, lang);
  applyStrings(document, t, lang);
  document.title = t('title');
  controls.setLanguage(t, lang);
  physicsPanel.setLanguage(t, lang);
  tips.setLanguage(t);
  sim.scaleLabel = physicsPanel.scaleLabel();
  say = t;
  waterWords();
}

/** The words on the picture of the pond: what makes the waves, how deep, how big. */
let say = (key) => key;
function waterWords() {
  const w = sim.water, who = w.square <= 0.5 ? 'needle' : w.square >= 10 ? 'duck' : 'finger';
  const many = sim.charges.length > 1 ? '.many' : '';
  w.names = { light: say(`pane.light${many}`), water: say(`pane.water.${who}${many}`) };
  w.caption = say('water.caption', { depth: controls.length(w.depth), c: controls.pace(w.slowest) });
  w.bar = controls.length(w.square);
}
const lang = pickLang();
themeSwitch(document.getElementById('theme'), sim.theme, (theme) => { sim.theme = theme; });
langSwitch(document.getElementById('lang'), lang, speak);

layout();
start();
speak(lang);
layout();                    // again: the panels have their text now, and their size
requestAnimationFrame((now) => { last = now; frame(now); });

// The site as an app: a copy of it kept by this browser, to open without a network (shared/app.js).
keepCopy();

// For tools/shot.mjs and for a curious console.
window.emrad = { sim, act, painter, map, pond, probe, tips, undo, numbers: physicsPanel, STEP, selftest: () => map.selftest(sim), linesSelftest };
