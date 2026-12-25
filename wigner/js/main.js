// Phase space: the Wigner function W(x, p, t) of one particle, under quantum mechanics
// and, beside it, under classical mechanics from the same beginning.
//
// The physics is in physics/, and none of it runs here: each pane has an engine in a
// worker of its own (runner.js), which sends pictures as it makes them.  This page keeps
// the clock, shows of each pane the picture of the same moment, and passes on what the
// reader asks for.

import { pickLang, translator, applyStrings, langSwitch } from '../../shared/i18n.js';
import { pickTheme, themeSwitch } from '../../shared/theme.js';
import { keepCopy } from '../../shared/app.js';
import { Tips } from '../../shared/tips.js';
import { quantity } from '../../shared/format.js';
import { STRINGS } from './strings.js';
import { SCENES, SCENE_IDS, defaults, physical } from './physics/scenes.js';
import { KINDS } from './physics/states.js';
import { WATCH } from './physics/observables.js';
import { Service } from './physics/service.js';
import { scales, SYSTEMS, PARTICLES, PARTICLE_IDS, C_AU } from './physics/units.js';
import { Runner } from './runner.js';
import { CardRunner } from './cardrunner.js';
import { cardAble, cardSpeed, cardForget } from './render/card.js';
import { Plane } from './render/plane.js';
import { Overlay } from './render/overlay.js';
import { Pane } from './render/pane.js';
import { PALETTE } from './render/palette.js';
import { Controls } from './ui/controls.js';
import { Numbers } from './ui/numbers.js';
import { Plots } from './ui/plots.js';
import { showFormulae } from './ui/formulas.js';

const KEPT = 'wigner';         // where the reader's choices of view and units are remembered
const SCENE = 'quartic';       // the scene a plain address begins with
const PICTURES = 64;           // pictures a second when time goes at ×1: half a swing of a well
const MOST = 8;                // pictures a frame, never more: a tab that slept does not wake to a burst
const AHEAD = 8;               // pictures asked for beyond the one shown, at most
const LATTICES = [128, 256, 512];         // the lattices JavaScript carries the quantum state on, in a worker
// From 512 a side up the graphics card carries it, where there is one that can and is
// quick enough (render/card.js): 512 at the clock's own pace, which JavaScript cannot
// keep there, and the larger ones, which JavaScript cannot run at all.  Which of the two
// does the arithmetic is nobody's business but this file's: the page does not say.
const ON_CARD = [512, 1024, 2048, 4096];
const AFFORD = 50;             // milliseconds a step may be reckoned to take, for a lattice to be offered
const SX = [0.2, 2];           // the widths a packet may be given
const STRIP = 1.6;             // a density's strip is this many times as high as the first state's density
const HBAR = [0.1, 1];         // how far Planck's constant may be scaled down

const q0 = new URLSearchParams(location.search);
const sim = {
  scene: SCENE,
  params: Object.fromEntries(SCENE_IDS.map((id) => [id, defaults(id)])),
  world: null,                 // the scene in force as physics has it: its potential, its box, its own packet
  // The state to begin from.  `own`: whether the reader has put it somewhere, or made it
  // some width; until then it is the scene's own packet, and follows the scene's sliders.
  state: { kind: 'packet', x0: 0, p0: 0, sx: 1, phase: 0, level: 1 },
  own: false,
  classical: true,
  // A small screen is a phone's, and a phone's processor is given a quarter of the work.
  lattice: Math.min(window.screen.width, window.screen.height) < 600 ? 128 : 256,
  // Who the particle is; Planck's constant as a share of the real one; and the energy:
  // p²/2m, or with `rel` the relativistic one, light made so slow that mc is `mc` (a
  // momentum, to be read against the p axis; really it is 137 for an electron).
  particle: 'electron', mass: 1, hbar: 1, rel: false, mc: C_AU, c: null,
  paused: false, reverse: false, rate: 1,
  shown: 0,                    // the picture on the screen, counted from the beginning
  want: null,                  // the picture being stepped to, while the clock is stopped
  epoch: 0,                    // how many beginnings there have been
  ended: false,                // whether the clock has been stopped at the end of an open scene
  dragging: false,
  panes: [],
  show: { curve: true, levels: true, current: false },   // the curve the classical flow carries; the curves of equal energy; the current of W
  curve: null,                 // that curve's points at the moment shown, from the classical pane
  tops: { W: 1, rho: 1, eta: 1, energy: 0, epoch: -1 },   // what is shown at full strength, from the first state
  full: false, units: 'atomic', tips: true, bare: false,
  zoom: 1,                     // how many times closer than the whole box the planes are shown: ?zoom=, for a card's picture
  theme: pickTheme(), lang: 'en', t: (key) => key,
};

const canvas = document.getElementById('draw');
const panel = document.getElementById('panel');
const physics = document.getElementById('physics');
const topbar = document.querySelector('.topbar');
const transport = document.querySelector('.transport');
const plane = new Plane(document.getElementById('plane'), q0.get('card') === '0');
const overlay = new Overlay(canvas);
const noWorkers = q0.get('worker') === '0';

// Which lattices the card carries here.  One stage of its transform is timed at 1024 a
// side and the rest reckoned from that, by the lattice's places and the stages a step
// takes.  ?engine=js leaves everything to JavaScript; ?engine=card gives the card every
// lattice, the small ones too and however slow it is: for the check, which runs on a
// card that is not one, and for setting the two side by side.
const engine = q0.get('engine');
let cardSizes = [];
if (engine !== 'js' && plane.card && cardAble(plane.gl)) {
  const most = plane.gl.getParameter(plane.gl.MAX_TEXTURE_SIZE);
  if (engine === 'card') cardSizes = [...new Set([...LATTICES, ...ON_CARD])].filter((n) => n <= most);
  else {
    try {
      const stage = cardSpeed(plane.gl, 1024);
      cardSizes = ON_CARD.filter((n) => n <= most && stage * (n / 1024) ** 2 * (4 * Math.log2(n) + 2) <= AFFORD);
    } catch (err) {
      console.warn('The quantum state stays in JavaScript: the graphics card would not take its programs.', err);
    }
  }
}
const onCard = (n) => cardSizes.includes(n);
/** The lattices there are to choose from, and the list of them on the page. */
const sizes = () => [...new Set([...LATTICES, ...cardSizes])].sort((a, b) => a - b);
function listSizes() {
  document.getElementById('lattice').replaceChildren(...sizes().map((n) => {
    const option = document.createElement('option');
    option.value = String(n); option.textContent = `${n} × ${n}`;
    return option;
  }));
}
/** The largest lattice there is that is no larger than n. */
const within = (n) => sizes().filter((size) => size <= n).pop() ?? sizes()[0];

// --------------------------------------------- what is kept, and the address

// The view, the units and whether names explain themselves are the reader's own taste,
// and are kept between visits.
function readKept() {
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) || '{}');
    if (typeof kept.full === 'boolean') sim.full = kept.full;
    if (SYSTEMS.includes(kept.units)) sim.units = kept.units;
    if (typeof kept.tips === 'boolean') sim.tips = kept.tips;
  } catch { /* nothing kept, or nothing can be */ }
}
function keep() {
  try { localStorage.setItem(KEPT, JSON.stringify({ full: sim.full, units: sim.units, tips: sim.tips })); } catch { /* as above */ }
}

/** The energy a scene wants: the relativistic one, with light made slow, if it says so. */
function lightOf(id) {
  const d = SCENES[id].defaults;
  sim.rel = Boolean(d && d.relativistic);
  sim.mc = sim.rel ? d.c : C_AU * sim.mass;                  // a scene's own c is for an electron, whose mc is that number
  light();
}
/** The speed of light as the engines are told it: mc over the mass, or none for p²/2m. */
function light() { sim.c = sim.rel ? sim.mc / sim.mass : null; }
/** How slow light may be made: until mc is an eighth of the height, in p, of the scene's box as it is for p²/2m. */
const mcRange = () => [physical(sim.scene, sim.params[sim.scene], sim.mass).box.p[1] / 8, C_AU * sim.mass];

// The address says what is on the screen, so that a link to it shows the same.
function readAddress() {
  const q = q0, number = (name) => (q.has(name) && q.get(name) !== '' && Number.isFinite(Number(q.get(name))) ? Number(q.get(name)) : null);
  if (SCENE_IDS.includes(q.get('scene'))) sim.scene = q.get('scene');
  if (number('zoom') !== null && number('zoom') >= 1 && number('zoom') <= 8) sim.zoom = number('zoom');
  for (const [name, def] of Object.entries(SCENES[sim.scene].params)) {
    const v = number(name);
    if (v !== null) sim.params[sim.scene][name] = Math.min(def.max, Math.max(def.min, v));
  }
  if (PARTICLE_IDS.includes(q.get('particle'))) { sim.particle = q.get('particle'); sim.mass = PARTICLES[sim.particle].mass; }
  const hbar = number('hbar');
  if (hbar !== null && hbar >= HBAR[0] && hbar <= HBAR[1]) sim.hbar = hbar;
  lightOf(sim.scene);
  world();
  if (q.has('rel')) sim.rel = q.get('rel') === '1';
  const mc = number('mc');
  if (mc !== null && mc > 0) sim.mc = Math.min(mcRange()[1], Math.max(mcRange()[0], mc));
  light();
  world();                     // again: with the relativistic energy a well's box is taller
  ownPacket();
  const s = sim.state, { box } = sim.world;
  if (KINDS.includes(q.get('state')) && (q.get('state') !== 'number' || sim.scene === 'harmonic')) s.kind = q.get('state');
  const x0 = number('x0'), p0 = number('p0'), sx = number('sx'), phase = number('phase'), level = number('level');
  if (x0 !== null) { s.x0 = Math.min(box.x[1], Math.max(box.x[0], x0)); sim.own = true; }
  if (p0 !== null) { s.p0 = Math.min(box.p[1], Math.max(box.p[0], p0)); sim.own = true; }
  if (sx !== null) { s.sx = Math.min(SX[1], Math.max(SX[0], sx)); sim.own = true; }
  if (phase !== null) s.phase = ((phase % 360) + 360) % 360;
  if (level !== null) s.level = Math.min(8, Math.max(0, Math.round(level)));
  if (q.get('classical') === '0') sim.classical = false;
  if (q.get('curve') === '0') sim.show.curve = false;
  if (q.get('levels') === '0') sim.show.levels = false;
  if (q.get('current') === '1') sim.show.current = true;
  // A lattice this device cannot run (an address made on another) is the largest it can.
  const lattice = number('lattice');
  if (lattice !== null && [...LATTICES, ...ON_CARD].includes(lattice)) sim.lattice = within(lattice);
  const rate = number('rate');
  if (rate !== null && rate >= 0.25 && rate <= 4) sim.rate = rate;
  if (q.get('paused') === '1') sim.paused = true;
  // ?at=: the picture to show, and to stop at.
  const at = number('at');
  if (at !== null && Number.isInteger(at) && Math.abs(at) <= 100000 && at !== 0) { sim.paused = true; sim.want = at; }
  if (q.get('panel') === '0') panel.hidden = true;
  if (q.get('view') === 'basic') sim.full = false;
  else if (q.get('view') === 'full') sim.full = true;
  if (SYSTEMS.includes(q.get('units'))) sim.units = q.get('units');
  // ?bare=1: the pictures alone, for a thumbnail or a frame in someone's page.
  if (q.get('bare') === '1') { sim.bare = true; document.body.classList.add('bare'); panel.hidden = true; sim.full = false; }
}

let addressTimer = 0;
function writeAddress() {
  clearTimeout(addressTimer);
  addressTimer = setTimeout(() => {
    const old = new URLSearchParams(location.search), q = new URLSearchParams(), s = sim.state;
    q.set('scene', sim.scene);
    for (const [name, v] of Object.entries(sim.params[sim.scene])) q.set(name, String(v));
    if (s.kind !== 'packet') q.set('state', s.kind);
    if (sim.own) { q.set('x0', String(s.x0)); q.set('p0', String(s.p0)); q.set('sx', String(s.sx)); }
    if (s.kind === 'cat' && s.phase) q.set('phase', String(s.phase));
    if (s.kind === 'number') q.set('level', String(s.level));
    if (sim.particle !== 'electron') q.set('particle', sim.particle);
    if (sim.hbar !== 1) q.set('hbar', String(sim.hbar));
    const usual = SCENES[sim.scene].defaults || {};
    if (sim.rel !== Boolean(usual.relativistic)) q.set('rel', sim.rel ? '1' : '0');
    if (sim.rel && sim.mc !== (usual.relativistic ? usual.c : C_AU * sim.mass)) q.set('mc', String(Number(sim.mc.toPrecision(4))));
    if (!sim.classical) q.set('classical', '0');
    if (!sim.show.curve) q.set('curve', '0');
    if (!sim.show.levels) q.set('levels', '0');
    if (sim.show.current) q.set('current', '1');
    if (old.has('lattice') || sim.latticeChosen) q.set('lattice', String(sim.lattice));
    if (sim.rate !== 1) q.set('rate', String(sim.rate));
    // The view and the units go into the address only once it has named them: a link
    // then shows what its maker saw, and a plain address leaves the reader's own.
    if (old.has('view')) q.set('view', sim.full ? 'full' : 'basic');
    if (old.has('units')) q.set('units', sim.units);
    for (const name of ['lang', 'theme', 'panel', 'bare', 'worker', 'card', 'engine', 'zoom']) if (old.has(name)) q.set(name, old.get(name));
    // A stopped clock is of a moment, and the address says which; a running one is not.
    if (sim.paused && (old.has('paused') || old.has('at'))) { if (sim.shown) q.set('at', String(sim.shown)); else q.set('paused', '1'); }
    history.replaceState(null, '', `${location.pathname}?${q}`);
  }, 300);
}

// ------------------------------------------------------------- the engines

/** The scene as physics has it, for the sliders as they stand. */
function world() {
  sim.world = physical(sim.scene, sim.params[sim.scene], sim.mass, sim.c);
  for (const view of sim.panes) view.pane.box = seen();
}

/** The part of the scene's box that a pane shows: all of it, or with ?zoom=, its middle. */
function seen() {
  const { x, p } = sim.world.box, about = (a, b) => [(a + b) / 2 - (b - a) / (2 * sim.zoom), (a + b) / 2 + (b - a) / (2 * sim.zoom)];
  return sim.zoom === 1 ? sim.world.box : { x: about(x[0], x[1]), p: about(p[0], p[1]) };
}

/** The state is the scene's own packet again. */
function ownPacket() {
  const p = sim.world.packet;
  Object.assign(sim.state, { x0: p.x0, p0: p.p0, sx: Number(p.sx.toFixed(3)) });
  sim.own = false;
}

/** The state as an engine is told it. */
// (A packet, and each packet of a mixture, is given the width in p that goes with its
// width in x for the real Planck's constant: scaled down, the constant leaves the first
// state what it was, which is then no longer a pure one.  A cat and a level are states
// of one wave function, and are made with the constant as it stands.)
const spec = () => {
  const s = sim.state;
  return { kind: s.kind, x0: s.x0, p0: s.p0, sx: s.sx, sp: 1 / (2 * s.sx), phase: (s.phase * Math.PI) / 180, n: s.level };
};
// The classical picture is made of points followed one by one, and a whorl wants all
// the fineness it can be given: it is drawn on a lattice of at least 256 a side, whatever
// the quantum state's.  (Its two densities are reckoned on the quantum lattice's own
// places and momenta.)  And of at most 512, with as many bins to its densities: a point
// to each place of the card's lattices would be millions of points for JavaScript to
// follow, and the picture would be no truer for them.
const describe = (quantum) => ({
  scene: sim.scene, params: { ...sim.params[sim.scene] }, mass: sim.mass, hbar: sim.hbar, c: sim.c,
  quantum, n: quantum ? sim.lattice : Math.min(512, Math.max(256, sim.lattice)), bins: Math.min(512, sim.lattice), state: spec(),
});

/** A pane's runner: the quantum state's on the card, where the lattice is one of the card's. */
function runnerFor(id) {
  const told = (picture) => plots.note(id, picture);
  return id === 'quantum' && onCard(sim.lattice) ? new CardRunner(told, plane.gl, noWorkers, noRoom) : new Runner(told, noWorkers);
}
/** The card has not the room for this lattice after all: it and the larger are struck off, and the next one down taken. */
function noRoom(n) {
  cardSizes = cardSizes.filter((size) => size < n);
  listSizes();
  sim.lattice = within(n);
  begin();
  currents();
  said();
}
// A browser may take the graphics card away from a page (another page wanted it more, or
// the page asked for more than there was) and give it back empty.  Everything is then
// made again, from the first state: a state the card carried is gone with the card.  And
// if the card was carrying a large lattice, that lattice is not tried again.
if (plane.gl) {
  plane.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  plane.canvas.addEventListener('webglcontextrestored', () => {
    cardForget(plane.gl);
    plane.restore();
    const lost = onCard(sim.lattice) && sim.lattice > ON_CARD[0] ? sim.lattice : null;
    for (const view of sim.panes) {
      view.picture = null;
      if (view.runner.onCard) { view.runner.close(); view.runner = runnerFor(view.id); }
    }
    if (lost) noRoom(lost);
    else { begin(); currents(); }
  });
}

// The current of W is reckoned by whoever carries the state, an engine in its worker or
// the card, and only while it is shown.
function currents() {
  for (const view of sim.panes) view.runner.flow(sim.show.current);
}

function fresh() { sim.epoch++; sim.shown = 0; sim.want = null; sim.ended = false; owed = 0; }
/** Engines made afresh: another scene, or other settings of this one. */
function begin() {
  fresh();
  for (const view of sim.panes) {
    // Another lattice may be the other's to carry: the card's, or JavaScript's.
    if (view.id === 'quantum' && view.runner.onCard !== onCard(sim.lattice)) {
      view.runner.close();
      view.runner = runnerFor(view.id);
    }
    view.runner.make(describe(view.id === 'quantum'), sim.epoch);
  }
}
/** The engines in hand, from the beginning with another state. */
function restate() {
  fresh();
  for (const view of sim.panes) view.runner.state(spec(), sim.epoch);
}

/** One pane, or two: the quantum picture, and the classical beside it if it is wanted. */
function setPanes() {
  const ids = sim.classical ? ['quantum', 'classical'] : ['quantum'];
  for (const view of sim.panes) if (!ids.includes(view.id)) view.runner.close();
  sim.panes = ids.map((id) => sim.panes.find((v) => v.id === id) || (() => {
    const view = { id, pane: new Pane(id), runner: runnerFor(id), picture: null, note: null };
    // A pane that comes late begins at the beginning and catches the other up.
    view.runner.make(describe(id === 'quantum'), sim.epoch);
    if (sim.show.current) view.runner.flow(true);
    return view;
  })());
  if (sim.world) for (const view of sim.panes) view.pane.box = seen();
}

// ----------------------------------------------------------------- the clock

let last = 0, owed = 0;

/** How far every pane has pictures in hand from the one shown, going `dir`, without a gap. */
function reach(dir) {
  let least = Infinity;
  for (const view of sim.panes) least = Math.min(least, Math.abs(view.runner.reach(sim.shown, dir) - sim.shown));
  return least;
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  let goal;
  if (!sim.paused && !sim.dragging) {
    // Time runs: on by as many pictures as the clock says and the engines have ready,
    // and the engines are asked for a little more than that.
    const dir = sim.reverse ? -1 : 1;
    owed = Math.min(owed + dt * sim.rate * PICTURES, MOST);
    const ready = reach(dir), go = Math.min(Math.floor(owed), ready);
    sim.shown += dir * go;
    owed -= go;
    if (!ready && owed > 1) owed = 1;                    // the engines are behind: no debt is run up against them
    goal = sim.shown + dir * Math.min(AHEAD, Math.ceil((sim.rate * PICTURES) / 60) + 1);
  } else {
    owed = 0;
    if (sim.want !== null) {
      const dir = Math.sign(sim.want - sim.shown);
      if (dir) sim.shown += dir * Math.min(reach(dir), Math.abs(sim.want - sim.shown));
      if (sim.shown === sim.want) { sim.want = null; writeAddress(); }
    }
    // A picture far off is gone to a few at a time: the engines are never asked for
    // more than the page keeps (runner.js), or the pictures between would be lost.
    goal = sim.want === null ? null : sim.shown + Math.sign(sim.want - sim.shown) * Math.min(AHEAD, Math.abs(sim.want - sim.shown));
  }
  for (const view of sim.panes) {
    // A stopped clock asks for nothing: an engine that had got ahead is left where it is,
    // not walked back.  Except a pane that came late and has yet to catch the moment up.
    if (goal !== null) view.runner.target(goal);
    else if (!view.runner.pictures.has(sim.shown)) view.runner.target(sim.shown);
    // A state the card carries is taken to the moment now, and no further than reach() allowed.
    view.runner.show(sim.shown);
    const picture = view.runner.pictures.get(sim.shown);
    if (picture && picture !== view.picture) {
      view.picture = picture;
      if (picture.W) {
        const n = Math.round(Math.sqrt(picture.W.length));
        plane.set(view.id, picture.W, n, n);
      }
    }
    // (On the card the state is not in the same texture from one moment to the next.)
    if (view.runner.texture) plane.use(view.id, view.runner.texture, view.runner.n, view.runner.n);
    const first = view.runner.first;
    if (first && view.id === 'quantum' && sim.tops.epoch !== first.epoch) scale(first);
    view.runner.prune(sim.shown);
  }
  const classical = sim.panes.find((view) => view.id === 'classical');
  sim.curve = classical && classical.picture ? classical.picture.curve : null;
  watch();
  const c = PALETTE[sim.theme];
  const part = [0.5 - 0.5 / sim.zoom, 0.5 - 0.5 / sim.zoom, 1 / sim.zoom, 1 / sim.zoom];
  plane.draw(sim.panes.filter((view) => view.picture).map((view) => ({ name: view.id, rect: view.pane.plot, ring: sim.world.wrap, top: sim.tops.W, part })), c);
  overlay.draw(sim);
  const s = scales(sim.units);
  controls.clock(quantity(sim.shown * sim.world.dt * s.time, sim.t(`unit.${s.units.time}`), sim.lang, { prefix: s.prefix, digits: 4 }).replace('-', '−'));
  numbers.update();
  plots.update();
  requestAnimationFrame(frame);
}

/** What is drawn at full strength: the first state's own greatest values. */
function scale(first) {
  let top = first.top ?? 0, rho = 0, eta = 0;
  if (first.W) for (const w of first.W) top = Math.max(top, Math.abs(w));
  for (const v of first.rho) rho = Math.max(rho, v);
  for (const v of first.eta) eta = Math.max(eta, v);
  sim.tops = { W: top || 1, rho: STRIP * rho || 1, eta: STRIP * eta || 1, energy: first.obs.energy, epoch: first.epoch };
}

/**
 * The two watches (physics/observables.js), as words on the picture; and where nothing
 * holds the particle, the clock is stopped when it comes to the end of the box.  Once:
 * a reader who sets it going again means it.
 */
function watch() {
  const { world: w } = sim;
  for (const view of sim.panes) {
    const picture = view.picture;
    if (!picture) { view.note = null; continue; }
    const o = picture.obs, edge = Math.max(o.edgeP, w.wrap ? 0 : o.edgeX), fine = Math.max(picture.fine.x, picture.fine.p);
    view.note = w.open ? (edge > WATCH.end ? 'end' : null) : edge > WATCH.edge ? 'edge' : null;
    if (!view.note && fine > WATCH.fine) view.note = 'fine';
  }
  if (!sim.paused && !sim.reverse && w.open && !sim.ended && sim.panes.some((view) => view.note === 'end')) {
    sim.paused = true; sim.ended = true;
    controls.refresh();
  }
}

// ---------------------------------------------------------------- the window

function layout() {
  const W = window.innerWidth, H = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  document.body.classList.toggle('full', sim.full);
  physics.hidden = !sim.full;
  // The panels hang below the top bar, which on a narrow screen may take two rows.
  const bar = Math.round(topbar.getBoundingClientRect().bottom);
  document.documentElement.style.setProperty('--topbar', `${bar}px`);
  // What the bars and the panels leave free of the window.
  let left = 8, right = W - 8, top = sim.bare ? 8 : bar + 4, bottom = sim.bare ? H - 8 : transport.getBoundingClientRect().top - 6;
  for (const el of [panel, physics]) {
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.width > W * 0.6) {                            // a sheet across the screen: below the middle, or above it
      if (r.top + r.bottom > H) bottom = Math.min(bottom, r.top - 6); else top = Math.max(top, r.bottom + 6);
    } else if (r.left > W / 2) right = Math.min(right, r.left - 8);
    else left = Math.max(left, r.right + 8);
  }
  // Two panes go beside each other or one above the other, whichever leaves each the
  // nearer to square.
  const fw = Math.max(80, right - left), fh = Math.max(80, bottom - top), n = sim.panes.length, gap = sim.bare ? 8 : 12;
  const oblong = (w, h) => Math.max(w / h, h / w);
  const across = n === 2 && oblong((fw - gap) / 2, fh) <= oblong(fw, (fh - gap) / 2);
  sim.panes.forEach((view, i) => {
    const opts = { bare: sim.bare };
    if (n === 1) view.pane.place(left, top, fw, fh, opts);
    else if (across) view.pane.place(left + (i * (fw + gap)) / 2, top, (fw - gap) / 2, fh, opts);
    else view.pane.place(left, top + (i * (fh + gap)) / 2, fw, (fh - gap) / 2, opts);
  });
  plane.resize(W, H, dpr);
  overlay.resize(W, H, dpr);
}
window.addEventListener('resize', layout);

// --------------------------------------------------------------- the pointer

// A press on a plane puts the state there, and a drag moves it; of two packets, the
// nearer is the one taken hold of.  While it is held, time waits.
let grip = null, twin = false;
function pullTo(e) {
  const { box } = grip, s = sim.state, round = (v) => Number(v.toFixed(2));
  let x = Math.min(box.x[1], Math.max(box.x[0], grip.wx(e.clientX)));
  let p = Math.min(box.p[1], Math.max(box.p[0], grip.wp(e.clientY)));
  if (twin) { x = 2 * sim.world.centre - x; p = -p; }
  s.x0 = round(x); s.p0 = round(p);
  sim.own = true;
  restate();
  writeAddress();
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button > 0 || sim.bare) return;
  const view = sim.panes.find((v) => v.pane.holds(e.clientX, e.clientY));
  if (!view) return;
  grip = view.pane;
  const s = sim.state, far = (x, p) => Math.hypot(grip.sx(x) - e.clientX, grip.sy(p) - e.clientY);
  twin = (s.kind === 'cat' || s.kind === 'mixture') && far(2 * sim.world.centre - s.x0, -s.p0) < far(s.x0, s.p0);
  sim.dragging = true;
  canvas.setPointerCapture(e.pointerId);
  document.body.classList.add('grabbing');
  pullTo(e);
});
canvas.addEventListener('pointermove', (e) => { if (sim.dragging) pullTo(e); });
const letGo = () => { sim.dragging = false; document.body.classList.remove('grabbing'); };
canvas.addEventListener('pointerup', letGo);
canvas.addEventListener('pointercancel', letGo);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement
      || e.target instanceof HTMLAnchorElement || e.target instanceof HTMLSelectElement) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); act.playPause(); }
  // The keys by their place on the keyboard as well as by what they type: in the
  // Russian layout they type «ю», «б» and «к».
  else if (e.key === 'ArrowRight' || e.key === '.' || e.code === 'Period') { e.preventDefault(); act.step(); }
  else if (e.key === 'ArrowLeft' || e.key === ',' || e.code === 'Comma') { e.preventDefault(); act.back(); }
  else if (e.key === 'r' || e.key === 'R' || e.code === 'KeyR') { e.preventDefault(); act.reverse(); }
});

// -------------------------------------------------------------- the controls

const said = () => { controls.refresh(); formulae(); writeAddress(); };
const act = {
  scene(id) {
    if (id === sim.scene) return;
    sim.scene = id;
    lightOf(id);
    if (sim.state.kind === 'number' && id !== 'harmonic') sim.state.kind = 'packet';
    world();
    ownPacket();
    begin();
    controls.buildParams();
    said();
  },
  // A slider of the scene: the well changes, and with it its box; the packet too, if
  // it is still the scene's own.
  param(name, value) {
    sim.params[sim.scene][name] = value;
    world();
    if (!sim.own) ownPacket();
    begin();
    said();
  },
  kind(id) {
    if (id === sim.state.kind || (id === 'number' && sim.scene !== 'harmonic')) return;
    sim.state.kind = id;
    restate();
    said();
  },
  sx(v) { sim.state.sx = v; sim.own = true; restate(); said(); },
  phase(degrees) { sim.state.phase = degrees; restate(); said(); },
  level(n) { sim.state.level = n; restate(); said(); },
  classical(on) { sim.classical = on; setPanes(); layout(); numbers.refresh(); said(); },
  // (The current is reckoned by the engines, and only while it is asked for.)
  show(name, on) {
    sim.show[name] = on;
    if (name === 'current') currents();
    said();
  },
  lattice(n) { sim.lattice = n; sim.latticeChosen = true; begin(); currents(); said(); },
  // Another particle: the same picture, slower by its mass, in a well weaker by it
  // (physics/scenes.js); and with light made slow, mc stays what it was set to.
  particle(id) {
    const real = sim.mc === C_AU * sim.mass;
    sim.particle = id; sim.mass = PARTICLES[id].mass;
    if (real) sim.mc = C_AU * sim.mass;
    light(); world(); begin(); numbers.refresh(); said();
  },
  hbar(v) { sim.hbar = v; begin(); said(); },
  rel(on) { sim.rel = on; light(); world(); begin(); said(); },
  mc(v) { sim.mc = v; light(); world(); begin(); said(); },
  rate(r) { sim.rate = r; said(); },
  playPause() { sim.paused = !sim.paused; sim.want = null; said(); },
  // One picture on, or back: computed either way, for the method runs backward as well
  // as forward, and nothing has to be remembered.
  step() { sim.paused = true; sim.want = (sim.want ?? sim.shown) + 1; controls.refresh(); },
  back() { sim.paused = true; sim.want = (sim.want ?? sim.shown) - 1; controls.refresh(); },
  reverse() { sim.reverse = !sim.reverse; controls.refresh(); },
  // Start again: the scene from its beginning, with its sliders, its packet and the
  // speed of time as choosing this scene afresh would have them.  The clock is put at
  // nothing and left as it is found, running or stopped, so that a scene can be stepped
  // through from its beginning.  Left alone is how the reader has arranged the screen:
  // the view, the panels, the units, the lattice, whether the classical picture is out.
  reset() {
    Object.assign(sim.params[sim.scene], defaults(sim.scene));
    Object.assign(sim.state, { kind: 'packet', phase: 0, level: 1 });
    sim.rate = 1; sim.reverse = false;
    sim.particle = 'electron'; sim.mass = 1; sim.hbar = 1;
    lightOf(sim.scene);
    world();
    ownPacket();
    begin();
    controls.buildParams();
    said();
  },
  panel(open) { panel.hidden = !open; layout(); controls.refresh(); },
  view(full) {
    sim.full = full;
    // On a narrow screen the two panels together leave no room for the picture.
    if (full && !window.matchMedia('(min-width: 46rem)').matches) panel.hidden = true;
    keep(); layout(); numbers.refresh(); said();
  },
  units(system) { sim.units = system; keep(); numbers.refresh(); writeAddress(); },
  tips(on) { sim.tips = on; tips.set(on); keep(); numbers.refresh(); },
};

readKept();
readAddress();
listSizes();
const controls = new Controls(sim, act, { hbar: HBAR, mc: mcRange });
const numbers = new Numbers(sim, act);
const plots = new Plots(sim);
const formulae = () => { if (sim.full) showFormulae(document.getElementById('formulae'), sim, sim.t); };
const tips = new Tips(document.getElementById('tip'), sim.tips);

function speak(lang) {
  const t = translator(STRINGS, lang);
  sim.t = t; sim.lang = lang;
  applyStrings(document, t, lang);
  document.title = t('title');
  controls.setLanguage(t, lang);
  numbers.setLanguage(t, lang);
  formulae();
  tips.setLanguage(t);
}

const lang = pickLang();
themeSwitch(document.getElementById('theme'), sim.theme, (theme) => { sim.theme = theme; });
langSwitch(document.getElementById('lang'), lang, speak);

const wanted = sim.want;       // the address's ?at=, which a beginning would forget
sim.epoch = 1;
setPanes();
currents();
sim.want = wanted;
layout();
speak(lang);
layout();                      // again: the panels have their text now, and their size
requestAnimationFrame((now) => { last = now; frame(now); });

/** A pane's picture of the moment on the screen, made here, on the page's own thread, in JavaScript, from the same beginning. */
function madeHere(view) {
  let mine = null;
  const service = new Service((picture) => { mine = picture; });
  service.handle({ epoch: 0, make: describe(view.id === 'quantum') });
  if (sim.show.current) service.handle({ epoch: 0, flow: true });
  service.handle({ epoch: 0, target: view.picture.k });
  while (service.tick());
  return mine;
}

/**
 * The picture on the screen against the same picture made here: the greatest
 * difference, as a share of the greatest value.  Nothing, if the worker and the page
 * run the same arithmetic.  And where the graphics card carries the state, how far its
 * single numbers have come from JavaScript's double ones: some millionths.
 */
function selftest(id = 'quantum') {
  const view = sim.panes.find((v) => v.id === id);
  if (!view || !view.picture || view.picture.k < 0) return null;
  const mine = madeHere(view), shown = view.picture.W || view.runner.read();
  let worst = 0, top = 0;
  for (let i = 0; i < mine.W.length; i++) { worst = Math.max(worst, Math.abs(mine.W[i] - shown[i])); top = Math.max(top, Math.abs(mine.W[i])); }
  return worst / top;
}

/**
 * The card against JavaScript in everything a picture carries, at the moment on the
 * screen: W (`same`, as selftest), the numbers made of the card's own sums, the share of
 * the state in waves too fine, and how many steps each settled on for a picture.
 */
function cardtest() {
  const view = sim.panes.find((v) => v.id === 'quantum');
  if (!view || !view.runner.onCard || !view.picture || view.picture.k < 0) return null;
  const mine = madeHere(view), o = view.picture.obs, m = mine.obs, shown = view.runner.read();
  let worst = 0, top = 0;
  for (let i = 0; i < mine.W.length; i++) { worst = Math.max(worst, Math.abs(mine.W[i] - shown[i])); top = Math.max(top, Math.abs(mine.W[i])); }
  const off = (name) => Math.abs(o[name] - m[name]) / (1 + Math.abs(m[name]));
  // The current, where it is shown: the arrows, as a share of the longest; and the standing places, how many
  // each finds and how many of the card's are JavaScript's too: turned round the same way, in the same lattice
  // square or the next.  (A place that lies on a line of the lattice, as those of a state that is its own
  // mirror image do, is put on one side of it or the other by the last figure of a number.)
  let flow = null;
  const a = view.picture.flow, b = mine.flow;
  if (a && b) {
    let far = 0, long = 0;
    for (let i = 0; i < b.J.length; i++) { far = Math.max(far, Math.abs(a.J[i] - b.J[i])); long = Math.max(long, Math.abs(b.J[i])); }
    const { box } = sim.world, n = view.runner.n, dx = (box.x[1] - box.x[0]) / n, dp = (box.p[1] - box.p[0]) / n;
    const taken = new Set();
    let shared = 0;
    for (let i = 0; i < a.still.length / 3; i++) {
      for (let j = 0; j < b.still.length / 3; j++) {
        if (taken.has(j) || a.still[3 * i + 2] !== b.still[3 * j + 2]) continue;
        if (Math.abs(a.still[3 * i] - b.still[3 * j]) < 1.01 * dx && Math.abs(a.still[3 * i + 1] - b.still[3 * j + 1]) < 1.01 * dp) { taken.add(j); shared++; break; }
      }
    }
    flow = { arrows: far / long, still: [a.still.length / 3, b.still.length / 3, shared] };
  }
  return {
    k: view.picture.k, same: worst / top, flow,
    norm: off('norm'), purity: off('purity'), energy: off('energy'), x: off('x'), p: off('p'), negative: off('negative'),
    fine: [Math.max(view.picture.fine.x, view.picture.fine.p), Math.max(mine.fine.x, mine.fine.p)],
    steps: [view.picture.steps, mine.steps],
  };
}

// The site as an app: a copy of it kept by this browser, to open without a network (shared/app.js).
keepCopy();

// For tools/shot.mjs and for a curious console.
window.wigner = { sim, act, plane, overlay, controls, numbers, plots, tips, selftest, cardtest, onCard, sizes, WATCH, PICTURES, PALETTE, mcRange };
