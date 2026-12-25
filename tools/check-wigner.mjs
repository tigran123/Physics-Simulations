#!/usr/bin/env node
// The phase-space simulator in a real browser, end to end: every scene loads and runs
// with nothing logged as an error, the two panes are of one moment, the picture a
// worker sends is the picture the same arithmetic makes on the page, and a state the
// graphics card carries is the state JavaScript makes, to what single precision allows.  `npm test` covers
// the physics alone, in Node; this covers what only a browser can show.  Needs an
// installed Chrome.
//
//     node tools/check-wigner.mjs            # or, with the first simulator's: npm run check

import { open } from './shot.mjs';

let failed = 0;
const fail = (what) => { failed++; console.log('  FAIL  ' + what); };
const say = (what, how) => console.log(`${what.padEnd(64)} ${how}`);
/** Waits until an expression is true in the page, looking five times a second; false if it never was. */
const until = async (page, expr, ms = 30000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (await page.eval(expr)) return true; await page.wait(200); }
  return false;
};
const W = 'window.wigner', SHOWN = `${W}.sim.shown`;
/** Every pane has the picture of the moment shown. */
const TOGETHER = `${W}.sim.panes.every((v) => v.picture && v.picture.k === ${W}.sim.shown)`;

// ------------------------------------------------- every scene, and some variations

const CASES = [
  'scene=free', 'scene=harmonic', 'scene=quartic', 'scene=double', 'scene=pendulum', 'scene=barrier', 'scene=morse', 'scene=relativistic',
  'scene=harmonic&omega=2&state=number&level=3',
  'scene=quartic&k=0.5&beta=0.3&state=cat&phase=90&lang=ru',
  'scene=double&a=2.5&h=4&state=mixture&theme=dark',
  'scene=pendulum&V=30&x0=2.9&p0=0&sx=0.3',                    // on top of the hill: over it both ways
  'scene=quartic&classical=0',                                 // the quantum pane alone
  'scene=morse&lattice=128',
  'scene=quartic&worker=0',                                    // no workers: the engines on the page's own thread
  'scene=double&card=0',                                       // no graphics card: the planes drawn in JavaScript
  'scene=quartic&hbar=0.4',                                    // Planck's constant scaled down: the same packet, now a mixture
  'scene=double&particle=proton',                              // the same picture, 1836 times slower
  'scene=harmonic&rel=1&mc=2',                                 // a well, with the relativistic energy and light made slow
  'scene=relativistic&mc=3&particle=muon&lang=ru',
  'scene=morse&curve=0&levels=0',
  'scene=quartic&current=1',                                   // the current of W, as arrows
  'scene=double&current=1&card=0&worker=0',
  // The quantum state carried by the graphics card (render/card.js), which it is of itself only from 512 a
  // side up and where the card is quick: asked for here on a small lattice, so that the check's own card,
  // which is no card, gets through it.  Every scene, and some of what changes the tables it is handed.
  ...['free', 'harmonic', 'quartic', 'double', 'pendulum', 'barrier', 'morse', 'relativistic'].map((scene) => `scene=${scene}&lattice=128&engine=card`),
  'scene=quartic&lattice=128&engine=card&hbar=0.4',
  'scene=double&lattice=128&engine=card&state=cat&phase=90',
  'scene=harmonic&lattice=128&engine=card&rel=1&mc=2&state=number&level=3',
  'scene=double&lattice=128&engine=card&particle=proton&classical=0',
  'scene=morse&lattice=128&engine=card&worker=0',              // what the card is handed made on the page's own thread
  'scene=quartic&lattice=128&engine=card&current=1',           // the current of W, reckoned on the card
  // (A cat is striped from the first, and a classical current has no standing places worth the name along a
  // striped W's lines of nothing: these two are of the quantum pane alone.)
  'scene=double&lattice=128&engine=card&current=1&state=cat&phase=90&classical=0',
  'scene=morse&lattice=128&engine=card&current=1',
  'scene=harmonic&lattice=128&engine=card&current=1&rel=1&mc=2&state=cat&classical=0',
  'scene=quartic&lattice=512&engine=js',                       // and the card kept out of it, where it would be in
];

for (const query of CASES) {
  const page = await open(`/wigner/?${query}&panel=0`);
  try {
    const moving = await until(page, `${SHOWN} >= 40 && ${TOGETHER}`);
    await page.eval(`${W}.act.playPause()`);
    await until(page, TOGETHER, 5000);
    const r = await page.eval(`(() => {
      const { sim, plane, PALETTE, selftest } = ${W};
      const out = { shown: sim.shown, panes: [], threaded: sim.panes.map((v) => v.runner.threaded), card: plane.card, mass: sim.mass, hbar: sim.hbar, c: sim.c, show: sim.show, drawn: !!sim.curve, lattice: sim.lattice, carried: ${W}.cardtest() };
      for (const v of sim.panes) {
        // (A state the card carries is read back from it.)
        const pic = v.picture, first = v.runner.first, Wv = pic.W || v.runner.read(), n = Math.round(Math.sqrt(Wv.length));
        // Where W is greatest, and what colour the plane is there.
        let top = 0, at = 0;
        for (let g = 0; g < Wv.length; g++) if (Math.abs(Wv[g]) > top) { top = Math.abs(Wv[g]); at = g; }
        const box = sim.world.box, x = box.x[0] + ((at % n) / n) * (box.x[1] - box.x[0]), p = box.p[0] + (Math.floor(at / n) / n) * (box.p[1] - box.p[0]);
        const here = plane.pixel(v.pane.sx(x), v.pane.sy(p)), back = PALETTE[sim.theme].back.map((c) => Math.round(255 * c));
        out.panes.push({
          id: v.id, k: pic.k, same: selftest(v.id), onCard: v.runner.onCard, norm: pic.obs.norm, purity: pic.obs.purity, purity0: first.obs.purity,
          negative: pic.obs.negative, negative0: first.obs.negative, energy: pic.obs.energy, energy0: first.obs.energy,
          note: v.note, steps: pic.steps, ms: pic.ms, fine: Math.max(pic.fine.x, pic.fine.p),
          area: pic.obs.area, area0: first.obs.area, curve: pic.curve ? pic.curve.length / 2 : 0, t: pic.t, dt: sim.world.dt,
          flow: pic.flow ? { n: pic.flow.n, arrows: pic.flow.J.length / 2, moving: Array.from(pic.flow.J).filter((v) => v !== 0).length, still: pic.flow.still.length / 3 } : null,
          tint: Math.max(...here.slice(0, 3).map((c, i) => Math.abs(c - back[i]))),
        });
      }
      return out;
    })()`);
    if (!moving) fail(`${query}: the clock is not running (picture ${r.shown})`);
    for (const p of r.panes) {
      const what = `${query}, ${p.id}`;
      if (p.k !== r.shown) fail(`${what}: its picture is of moment ${p.k}, and the clock says ${r.shown}`);
      // The same arithmetic in a worker and on the page gives the same picture, not a close one.  The card's is
      // another arithmetic, in single numbers: close, by some millionths of the greatest value.
      if (p.onCard ? !(p.same < 2e-5) : !(p.same === 0)) fail(`${what}: the picture differs from the same made on the page by ${p.same}`);
      if (p.onCard !== (p.id === 'quantum' && query.includes('engine=card'))) fail(`${what}: its state is ${p.onCard ? '' : 'not '}on the graphics card`);
      if (!(Math.abs(p.norm - 1) < 1e-4)) fail(`${what}: the total is ${p.norm}`);
      if (!(Math.abs(p.purity - p.purity0) < 1e-4)) fail(`${what}: the purity has gone from ${p.purity0} to ${p.purity}`);
      if (!(Math.abs(p.energy - p.energy0) < 2e-3 * (1 + Math.abs(p.energy0)))) fail(`${what}: the energy has gone from ${p.energy0} to ${p.energy}`);
      if (p.id === 'classical' && !(Math.abs(p.negative - p.negative0) < 1e-12)) fail(`${what}: the classical state's negative part has changed, from ${p.negative0} to ${p.negative}`);
      if (p.note && !(query.includes('scene=barrier') || query.includes('x0=2.9'))) fail(`${what}: the watch says "${p.note}"`);
      if (!(p.tint > 30)) fail(`${what}: nothing drawn where W is greatest (the plane is within ${p.tint} of the page's colour there)`);
      if (!(p.steps >= 1 && p.steps <= 8)) fail(`${what}: ${p.steps} steps to a picture`);
      if (!(Math.abs(p.t - p.k * p.dt) < 1e-9 * Math.abs(p.t))) fail(`${what}: picture ${p.k} is of the moment ${p.t}, and the scene's pictures are ${p.dt} apart`);
      // The curve the classical flow carries: there, unless the state is a level; and its area what it was.
      if (p.id === 'classical') {
        const level = query.includes('state=number');
        if (level ? p.area !== null : !(p.curve >= 256 && Math.abs(p.area / p.area0 - 1) < 1e-3)) fail(`${what}: the curve has ${p.curve} points and encloses ${p.area}, against ${p.area0} at first`);
      } else if (p.area !== undefined || p.curve) fail(`${what}: the quantum engine has a curve`);
    }
    if (query.includes('worker=0') ? r.threaded.some(Boolean) : !r.threaded.every(Boolean)) fail(`${query}: workers in use: ${r.threaded}`);
    if (query.includes('engine=card')) {
      // The numbers a card's picture carries are made of the card's own sums: against JavaScript's, in double.
      const c = r.carried;
      if (!c) fail(`${query}: the card has nothing to be held to`);
      else {
        if (!(c.norm < 1e-6 && c.purity < 1e-5 && c.energy < 1e-4 && c.x < 1e-4 && c.p < 1e-4)) fail(`${query}: the card's numbers are off JavaScript's by ${JSON.stringify(c)}`);
        if (c.steps[0] !== c.steps[1]) fail(`${query}: the card takes ${c.steps[0]} steps to a picture, JavaScript ${c.steps[1]}`);
        if (!(c.fine[0] < 1e-4) !== !(c.fine[1] < 1e-4)) fail(`${query}: the card finds ${c.fine[0]} of the state too fine for the lattice, JavaScript ${c.fine[1]}`);
        // The current, where it is shown: the arrows JavaScript's to a thousandth of the longest, and the same standing
        // places, but for the few that lie where the current is so nearly nothing that a last figure decides them.
        if (query.includes('current=1')) {
          const f = c.flow, [mine, theirs, shared] = f ? f.still : [0, 0, 0];
          if (!f || !(f.arrows < 1e-3)) fail(`${query}: the card's arrows are off JavaScript's by ${f && f.arrows} of the longest`);
          else if (!(shared >= 0.85 * Math.max(mine, theirs) && Math.abs(mine - theirs) <= Math.max(2, 0.1 * theirs))) fail(`${query}: the card finds ${mine} standing places, JavaScript ${theirs}, ${shared} of them the same`);
        } else if (c.flow) fail(`${query}: the card reckons a current nobody asked for`);
      }
    } else if (r.carried) fail(`${query}: the graphics card is carrying the state`);
    if (query.includes('lattice=512') && r.lattice !== 512) fail(`${query}: the lattice is ${r.lattice}`);
    if (r.card === query.includes('card=0')) fail(`${query}: the graphics card is ${r.card ? '' : 'not '}drawing`);
    if (r.panes.length !== (query.includes('classical=0') ? 1 : 2)) fail(`${query}: ${r.panes.length} panes`);
    if (query.includes('particle=proton') && !(Math.abs(r.mass - 1836.15) < 0.01 && r.panes[0].dt > 30)) fail(`${query}: the mass is ${r.mass}, the pictures ${r.panes[0].dt} apart`);
    if (query.includes('hbar=0.4') && !(r.hbar === 0.4 && Math.abs(r.panes[0].purity - 0.4) < 1e-3 && Math.abs(r.panes[1].purity - 0.4) < 1e-3)) fail(`${query}: ħ is ${r.hbar}, the purities ${r.panes.map((p) => p.purity)}`);
    if (query.includes('rel=1') && !(Math.abs(r.c - 2) < 1e-9)) fail(`${query}: c is ${r.c}`);
    if (query.includes('mc=3') && !(Math.abs(r.c * r.mass - 3) < 1e-6)) fail(`${query}: mc is ${r.c * r.mass}`);
    if (query.includes('curve=0') && (r.show.curve || r.show.levels)) fail(`${query}: the curves are shown`);
    for (const p of r.panes) {
      if (query.includes('current=1') ? !(p.flow && p.flow.arrows === p.flow.n * p.flow.n && p.flow.moving > 50) : p.flow !== null) fail(`${query}, ${p.id}: the current sent with the picture is ${JSON.stringify(p.flow)}`);
      // A classical current stands still only where a particle would: at most at a well's bottom or a wall's top.
      if (p.flow && p.id === 'classical' && p.flow.still > 3) fail(`${query}: the classical current has ${p.flow.still} standing places`);
    }
    for (const e of page.errors) fail(`${query}: ${e}`);
    say(query, `picture ${r.shown}; ${r.panes.map((p) => `${p.id} ${p.ms.toFixed(1)} ms, below nothing ${p.negative.toFixed(3)}`).join('; ')}`);
  } finally {
    await page.close();
  }
}

// --------------------------------------------------------- the clock, both ways

{
  const page = await open('/wigner/?scene=quartic&at=40&panel=0');
  try {
    if (!await until(page, `${SHOWN} === 40 && ${W}.sim.want === null && ${TOGETHER}`)) fail('the clock: ?at=40 did not bring picture 40');
    const snap = `(() => ${W}.sim.panes.map((v) => ({ W: Array.from(v.picture.W), x: v.picture.obs.x, energy: v.picture.obs.energy, purity: v.picture.obs.purity })))()`;
    const before = await page.eval(snap);
    for (let i = 0; i < 3; i++) await page.key('.');
    if (!await until(page, `${SHOWN} === 43 && ${TOGETHER}`, 8000)) fail('the clock: three steps forward did not come to picture 43');
    const moved = await page.eval(snap);
    for (let i = 0; i < 3; i++) await page.key(',');
    if (!await until(page, `${SHOWN} === 40 && ${TOGETHER}`, 8000)) fail('the clock: three steps back did not come to picture 40');
    const after = await page.eval(snap);
    let worst = 0, went = 0;
    before.forEach((b, i) => {
      const top = Math.max(...b.W.map(Math.abs));
      for (let g = 0; g < b.W.length; g += 7) { worst = Math.max(worst, Math.abs(b.W[g] - after[i].W[g]) / top); went = Math.max(went, Math.abs(b.W[g] - moved[i].W[g]) / top); }
      if (!(Math.abs(b.x - after[i].x) < 1e-10 && Math.abs(b.energy - after[i].energy) < 1e-10)) fail(`the clock: three steps on and three back leave ⟨x⟩ off by ${Math.abs(b.x - after[i].x)}`);
    });
    if (!(went > 0.01)) fail(`the clock: three steps forward changed nothing (${went})`);
    if (!(worst < 1e-6)) fail(`the clock: three steps on and three back leave W off by ${worst}`);
    // Running backward, through the beginning and before it.
    await page.eval(`${W}.act.reverse()`); await page.key(' ');
    if (!await until(page, `${SHOWN} < -5`, 10000)) fail('the clock: time does not run backward');
    await page.key('r');
    if (!await until(page, `${SHOWN} > 10`, 10000)) fail('the clock: time does not run forward again');
    await page.key(' ');
    const stopped = await page.eval(SHOWN); await page.wait(600);
    if (await page.eval(SHOWN) !== stopped) fail('the clock: a stopped clock moved');
    for (const e of page.errors) fail(`the clock: ${e}`);
    say('the clock, both ways', `three on and three back: W within ${worst.toExponential(1)}; backward to before the beginning, and on again`);
  } finally {
    await page.close();
  }
}

// ------------------------------------------------ the state on the graphics card

{
  const page = await open('/wigner/?scene=double&lattice=128&engine=card&paused=1&panel=0');
  try {
    const AT = (k) => `${SHOWN} === ${k} && ${W}.sim.want === null && ${TOGETHER}`;
    if (!await until(page, `${W}.sim.panes.every((v) => v.picture)`)) fail('the card: no first picture');
    const purity0 = await page.eval(`${W}.sim.panes[0].picture.obs.purity`);
    // Far on, by small steps of the clock's own; and held to JavaScript there.
    await page.eval(`${W}.sim.want = 200`);
    if (!await until(page, AT(200), 60000)) fail(`the card: picture 200 did not come (it is at ${await page.eval(SHOWN)})`);
    const far = await page.eval(`${W}.cardtest()`), purity = await page.eval(`${W}.sim.panes[0].picture.obs.purity`);
    if (!(far.same < 2e-5)) fail(`the card: after 200 pictures W is off JavaScript's by ${far.same}`);
    // Nothing in the physics moves the purity, and nothing in the card's arithmetic may: it once fell by 3e-7 a picture.
    if (!(Math.abs(purity - purity0) < 5e-6)) fail(`the card: the purity went from ${purity0} to ${purity} in 200 pictures`);
    if (far.steps[0] !== far.steps[1]) fail(`the card: ${far.steps[0]} steps to a picture, JavaScript ${far.steps[1]}`);
    // And all the way back: computed, not remembered, to the state it began as.
    await page.eval(`${W}.sim.want = 0`);
    if (!await until(page, AT(0), 60000)) fail('the card: the way back did not come to the beginning');
    const back = await page.eval(`${W}.selftest()`);
    if (!(back < 2e-5)) fail(`the card: 200 pictures on and 200 back leave W off by ${back}`);
    // The current of W, asked for of a state that stands still: the picture in hand comes again with it, and
    // again without it when it is no longer wanted; no step is taken for either.
    const FLOW = `(() => { const p = ${W}.sim.panes[0].picture; return p.flow ? p.flow.J.length : 0; })()`;
    await page.eval(`${W}.act.show('current', true)`);
    if (!await until(page, `${FLOW} === 2 * 32 * 32`, 20000)) fail('the card: the current did not come when it was asked for');
    const arrows = await page.eval(`${W}.cardtest()`);
    if (!(arrows.flow && arrows.flow.arrows < 1e-3 && arrows.k === 0)) fail(`the card: the current asked for at a standstill: ${JSON.stringify(arrows.flow)}, at picture ${arrows.k}`);
    await page.eval(`${W}.act.show('current', false)`);
    if (!await until(page, `${FLOW} === 0`, 20000)) fail('the card: the current did not go when it was no longer wanted');
    // Another state, and another scene.
    await page.eval(`${W}.act.sx(0.8)`);
    await page.eval(`${W}.act.param('h', 3)`);
    if (!await until(page, `(() => { const r = ${W}.sim.panes[0].runner; return !r.meanwhile && r.first && r.first.epoch === ${W}.sim.epoch; })()`, 20000)) fail('the card: no state after a slider was moved');
    await page.eval(`${W}.act.step()`);
    if (!await until(page, AT(1), 20000)) fail('the card: no step after a slider was moved');
    const moved = await page.eval(`${W}.cardtest()`);
    if (!(moved && moved.same < 2e-5)) fail(`the card: after another scene, W is off by ${moved && moved.same}`);
    // The card taken away and given back: everything is made again, and the page goes on.
    await page.eval(`(() => { const lose = ${W}.plane.gl.getExtension('WEBGL_lose_context'); window.lose = lose; lose.loseContext(); })()`);
    await page.wait(300);
    await page.eval(`window.lose.restoreContext()`);
    if (!await until(page, `(() => { const v = ${W}.sim.panes[0]; return v.picture && !v.runner.meanwhile && v.picture.epoch === ${W}.sim.epoch && ${W}.sim.shown === 0; })()`, 20000)) fail('the card: no picture after the context was lost and given back');
    await page.eval(`${W}.act.step()`);
    if (!await until(page, AT(1), 20000)) fail('the card: no step after the context was lost and given back');
    const again = await page.eval(`${W}.cardtest()`);
    if (!(again && again.same < 2e-5)) fail(`the card: after the context came back, W is off by ${again && again.same}`);
    const tint = await page.eval(`(() => { const v = ${W}.sim.panes[0], Wv = v.runner.read(), n = v.runner.n, box = ${W}.sim.world.box; let top = 0, at = 0; for (let g = 0; g < Wv.length; g++) if (Math.abs(Wv[g]) > top) { top = Math.abs(Wv[g]); at = g; }
      const x = box.x[0] + ((at % n) / n) * (box.x[1] - box.x[0]), p = box.p[0] + (Math.floor(at / n) / n) * (box.p[1] - box.p[0]);
      const here = ${W}.plane.pixel(v.pane.sx(x), v.pane.sy(p)), back = ${W}.PALETTE[${W}.sim.theme].back.map((c) => Math.round(255 * c)); return Math.max(...here.slice(0, 3).map((c, i) => Math.abs(c - back[i]))); })()`);
    if (!(tint > 30)) fail(`the card: nothing drawn after the context came back (within ${tint} of the page's colour)`);
    // (A browser says so when it takes the context away: that line is its own, and no fault of the page's.)
    for (const e of page.errors) if (!/CONTEXT_LOST|context lost|loseContext/i.test(e)) fail(`the card: ${e}`);
    say('the state on the graphics card', `200 pictures on: W within ${far.same.toExponential(1)} of JavaScript's, the purity moved by ${Math.abs(purity - purity0).toExponential(1)}; and back: ${back.toExponential(1)}; a lost context survived`);
  } finally {
    await page.close();
  }
}

// On a lattice larger than 256 a beginning is shown at once, made on the page on one of 256, until the card has its own.
{
  const page = await open('/wigner/?scene=quartic&lattice=512&engine=card&paused=1&panel=0&classical=0');
  try {
    const OWN = `(() => { const r = ${W}.sim.panes[0].runner; return r.onCard && !r.meanwhile && !!r.first && r.first.epoch === ${W}.sim.epoch && r.first.n === 512; })()`;
    if (!await until(page, OWN, 30000)) fail('a lattice of 512 on the card: no first state');
    const first = await page.eval(`${W}.sim.panes[0].runner.meanwhiles`);
    await page.eval(`${W}.act.sx(0.8)`);
    const shown = await page.eval(`(() => { const v = ${W}.sim.panes[0], p = v.runner.pictures.get(0); return { n: p.n, epoch: p.epoch === ${W}.sim.epoch, x: p.obs.x, sx: p.obs.sx }; })()`);
    if (!await until(page, OWN, 30000)) fail('a lattice of 512 on the card: no state of its own after the packet was made wider');
    const r = await page.eval(`(() => { const v = ${W}.sim.panes[0], p = v.runner.first; return { count: v.runner.meanwhiles, sx: p.obs.sx, x: p.obs.x }; })()`);
    if (first !== 1 || r.count !== 2) fail(`a lattice of 512 on the card: ${first}, then ${r.count} beginnings shown meanwhile`);
    // (If the worker was the quicker, what is there at once is already the card's own: either way it is the state asked for.)
    if (!(shown.epoch && (shown.n === 256 || shown.n === 512) && Math.abs(shown.sx - r.sx) < 1e-3 && Math.abs(shown.x - r.x) < 1e-3)) fail(`a lattice of 512 on the card: shown meanwhile ${JSON.stringify(shown)}, then ${JSON.stringify(r)}`);
    await page.eval(`${W}.act.step()`);
    if (!await until(page, `${SHOWN} === 1 && ${W}.sim.want === null && ${TOGETHER}`, 60000)) fail('a lattice of 512 on the card: no step');
    const c = await page.eval(`${W}.cardtest()`);
    if (!(c && c.same < 2e-5 && c.steps[0] === c.steps[1])) fail(`a lattice of 512 on the card: ${JSON.stringify(c)}`);
    for (const e of page.errors) fail(`a lattice of 512 on the card: ${e}`);
    say('a lattice of 512 on the card', `shown at once from one of ${shown.n}; then its own, W within ${c.same.toExponential(1)} of JavaScript's`);
  } finally {
    await page.close();
  }
}

// An address that asks for a lattice this device cannot run gets the largest it can.
{
  const page = await open('/wigner/?scene=quartic&lattice=4096&paused=1&panel=0');
  try {
    await until(page, `!!${W}.sim.panes[0].picture && !${W}.sim.panes[0].runner.meanwhile`, 60000);
    const r = await page.eval(`({ lattice: ${W}.sim.lattice, sizes: ${W}.sizes(), onCard: ${W}.sim.panes[0].runner.onCard, cards: ${W}.onCard(${W}.sim.lattice), listed: [...document.querySelectorAll('#lattice option')].map((o) => Number(o.value)), chosen: Number(document.getElementById('lattice').value) })`);
    if (r.lattice !== Math.max(...r.sizes) || r.chosen !== r.lattice || r.listed.join() !== r.sizes.join()) fail(`a lattice of 4096 asked for: ${JSON.stringify(r)}`);
    if (r.onCard !== r.cards) fail(`a lattice of ${r.lattice}: its state is ${r.onCard ? '' : 'not '}on the card, and the page reckons it ${r.cards ? 'is' : 'is not'}`);
    for (const e of page.errors) fail(`a lattice of 4096 asked for: ${e}`);
    say('a lattice of 4096 asked for', `this card runs up to ${Math.max(...r.sizes)}, and that is what is shown${r.onCard ? ', on the card' : ''}`);
  } finally {
    await page.close();
  }
}

// ------------------------------------------- where nothing holds the particle

{
  const page = await open('/wigner/?scene=barrier&panel=0&rate=4');
  try {
    if (!await until(page, `${W}.sim.paused`, 40000)) fail('the hill: the clock was not stopped at the end of the box');
    const r = await page.eval(`({ shown: ${SHOWN}, notes: ${W}.sim.panes.map((v) => v.note), fine: ${W}.sim.panes.map((v) => Math.max(v.picture.fine.x, v.picture.fine.p)) })`);
    if (!r.notes.includes('end')) fail(`the hill: stopped without saying why (${r.notes})`);
    if (!(r.shown > 80 && r.shown < 400)) fail(`the hill: stopped at picture ${r.shown}`);
    if (!(r.fine[0] < 1e-4)) fail(`the hill: the lattice had lost the state before the end (${r.fine[0]})`);
    // Set going again it goes: the reader means it.
    await page.key(' '); await page.wait(1200);
    if (!(await page.eval(SHOWN) > r.shown)) fail('the hill: it would not go on when asked to');
    for (const e of page.errors) fail(`the hill: ${e}`);
    say('a packet at a hill', `stopped at picture ${r.shown}, at the end of the box; and goes on if asked`);
  } finally {
    await page.close();
  }
}

// ------------------------------------------------------- putting the packet

{
  const page = await open('/wigner/?scene=harmonic');
  try {
    await until(page, `${SHOWN} >= 5`);
    const plot = await page.eval(`${W}.sim.panes[1].pane.plot`);
    const from = [plot.x + 0.3 * plot.w, plot.y + 0.3 * plot.h], to = [plot.x + 0.7 * plot.w, plot.y + 0.25 * plot.h];
    await page.press(from); await page.move(to, 300);
    const held = await page.eval(`({ shown: ${SHOWN}, dragging: ${W}.sim.dragging, grabbing: document.body.classList.contains('grabbing') })`);
    await page.wait(400);
    const still = await page.eval(SHOWN);
    await page.release();
    const r = await page.eval(`(() => { const { sim } = ${W}, pane = sim.panes[1].pane; return { x0: sim.state.x0, p0: sim.state.p0, own: sim.own, wx: pane.wx(${to[0]}), wp: pane.wp(${to[1]}), search: location.search }; })()`);
    if (!held.dragging || !held.grabbing) fail('a drag: the packet was not taken hold of');
    if (held.shown !== 0 || still !== 0) fail(`a drag: time ran while the packet was held (picture ${held.shown}, then ${still})`);
    if (!(Math.abs(r.x0 - r.wx) < 0.011 && Math.abs(r.p0 - r.wp) < 0.011) || !r.own) fail(`a drag: the packet is at (${r.x0}, ${r.p0}), and the pointer left it at (${r.wx}, ${r.wp})`);
    if (!await until(page, `${SHOWN} > 20 && ${TOGETHER}`, 8000)) fail('a drag: time does not run on after it');
    const there = await page.eval(`(() => { const o = ${W}.sim.panes.map((v) => v.runner.first.obs); return o.map((q) => [q.x, q.p]); })()`);
    for (const [x, p] of there) if (!(Math.abs(x - r.x0) < 1e-3 && Math.abs(p - r.p0) < 1e-3)) fail(`a drag: the state begins at (${x}, ${p}), not where it was put`);
    await page.wait(500);
    const search = await page.eval('location.search');
    if (!search.includes(`x0=${r.x0}`) || !search.includes(`p0=${r.p0}`)) fail(`a drag: the address does not say where the packet is: ${search}`);
    for (const e of page.errors) fail(`a drag: ${e}`);
    say('a packet dragged, in the classical pane', `to (${r.x0}, ${r.p0}); time waits while it is held`);
  } finally {
    await page.close();
  }
}

// ---------------------------------------------------- the address, and start again

{
  const query = 'scene=double&a=2.4&h=3.5&state=cat&x0=-1.5&p0=0.8&sx=0.6&phase=45&particle=muon&hbar=0.5&rel=1&mc=4&classical=0&levels=0&lattice=128&rate=2&view=full&units=si&at=25';
  const page = await open(`/wigner/?${query}`);
  const state = `(() => { const { sim } = ${W}; return JSON.stringify({ scene: sim.scene, params: sim.params[sim.scene], state: sim.state, own: sim.own, particle: sim.particle, hbar: sim.hbar, rel: sim.rel, mc: sim.mc, show: sim.show, classical: sim.classical, lattice: sim.lattice, rate: sim.rate, full: sim.full, units: sim.units, paused: sim.paused, shown: sim.shown }); })()`;
  try {
    if (!await until(page, `${SHOWN} === 25 && ${TOGETHER}`)) fail('the address: ?at=25 was not reached');
    const first = await page.eval(state);
    await page.eval(`${W}.act.rate(2)`);                       // any act writes the address
    await page.wait(600);
    const search = await page.eval('location.search');
    await page.eval(`location.href = location.pathname + ${JSON.stringify('')} + location.search`);
    await page.wait(600);
    if (!await until(page, `${W} && ${SHOWN} === 25 && ${TOGETHER}`)) fail('the address: loaded again, it did not come to the same picture');
    const again = await page.eval(state);
    if (first !== again) fail(`the address does not bring the same page back:\n    ${first}\n    ${again}\n    ${search}`);
    const s = JSON.parse(first);
    if (s.scene !== 'double' || s.params.a !== 2.4 || s.state.kind !== 'cat' || s.state.phase !== 45 || s.classical || s.lattice !== 128 || !s.full || s.units !== 'si' || !s.paused) fail(`the address was not read: ${first}`);
    if (s.particle !== 'muon' || s.hbar !== 0.5 || !s.rel || s.mc !== 4 || s.show.levels || !s.show.curve) fail(`the address was not read: ${first}`);
    // Start again: the scene's own sliders and packet, the clock at nothing and still stopped.
    await page.eval(`document.getElementById('reset').click()`);
    await until(page, `${SHOWN} === 0 && ${TOGETHER}`, 8000);
    const fresh = JSON.parse(await page.eval(state));
    if (fresh.params.a !== 2 || fresh.params.h !== 2 || fresh.state.kind !== 'packet' || fresh.own || fresh.rate !== 1 || fresh.shown !== 0) fail(`start again left ${JSON.stringify(fresh)}`);
    if (fresh.particle !== 'electron' || fresh.hbar !== 1 || fresh.rel) fail(`start again left the particle and the constants as ${fresh.particle}, ${fresh.hbar}, ${fresh.rel}`);
    if (!fresh.paused) fail('start again set a stopped clock going');
    if (fresh.classical || fresh.lattice !== 128 || !fresh.full || fresh.units !== 'si') fail('start again changed how the screen is arranged');
    await page.key('.');
    if (!await until(page, `${SHOWN} === 1`, 5000)) fail('after start again, a step from the beginning does not come to picture 1');
    for (const e of page.errors) fail(`the address: ${e}`);
    say('the address, and start again', search);
  } finally {
    await page.close();
  }
}

// --------------------------------------------------------- the panels and the words

for (const lang of ['en', 'ru']) {
  const page = await open(`/wigner/?scene=quartic&view=full&lang=${lang}`);
  const look = `(() => {
    const box = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
    const rows = [...document.querySelectorAll('#readouts > div, #method > div')].map((d) => Math.round(d.getBoundingClientRect().height));
    const cut = [...document.querySelectorAll('.readouts.two dd')].filter((d) => d.scrollWidth > d.clientWidth + 1).map((d) => d.textContent);
    return { physics: box('physics'), panel: box('panel'), rows, cut, shown: ${SHOWN} };
  })()`;
  try {
    await until(page, `${SHOWN} >= 10 && ${TOGETHER}`);
    const a = await page.eval(look);
    await page.wait(2500);
    const b = await page.eval(look);
    if (a.physics.join() !== b.physics.join() || a.panel.join() !== b.panel.join()) fail(`the panels, in ${lang}: they changed size as time ran, ${JSON.stringify(a)} to ${JSON.stringify(b)}`);
    if (new Set(b.rows).size !== 1) fail(`the panels, in ${lang}: rows of different heights: ${b.rows}`);
    if (b.cut.length) fail(`the panels, in ${lang}: numbers that do not fit their column: ${b.cut.join(' | ')}`);
    if (!(b.shown > a.shown)) fail(`the panels, in ${lang}: time did not run`);
    // Every text has its words, in this language.
    const words = await page.eval(`(() => {
      const bad = [];
      for (const el of document.querySelectorAll('[data-i18n]')) if (!el.textContent.trim() || el.textContent === el.dataset.i18n) bad.push(el.dataset.i18n);
      for (const el of document.querySelectorAll('[data-i18n-title]')) if (!el.title || el.title === el.dataset.i18nTitle) bad.push(el.dataset.i18nTitle);
      for (const id of ['hint', 'about', 'clock']) if (/^[a-z]+\\.[a-z.]+$/.test(document.getElementById(id).textContent.trim()) || !document.getElementById(id).textContent.trim()) bad.push('#' + id);
      return { bad, hint: document.getElementById('hint').textContent, title: document.title, lang: document.documentElement.lang, play: document.getElementById('play').title };
    })()`);
    if (words.bad.length) fail(`the words, in ${lang}: without text: ${words.bad.join(', ')}`);
    if (words.lang !== lang || /[а-яё]/i.test(words.hint) !== (lang === 'ru') || /[а-яё]/i.test(words.title) !== (lang === 'ru')) fail(`the words: the page is not in ${lang}: "${words.title}"`);
    // The formulae are set, the classical part and the quantum part each in its colour; and the plots have lines in them.
    const more = await page.eval(`(() => {
      const ink = (id) => { const c = document.getElementById(id), px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 0) n++; return n / (c.width * c.height); };
      const f = document.getElementById('formulae');
      return { math: f.querySelectorAll('math').length, cl: f.querySelectorAll('.f-cl').length, qu: f.querySelectorAll('.f-qu').length, notes: [...f.querySelectorAll('p')].map((p) => p.textContent).filter((t) => !t.trim() || /^f\\./.test(t)).length, x: ink('plot-x'), neg: ink('plot-neg'), kept: ${W}.plots.xq.to - ${W}.plots.xq.from };
    })()`);
    if (!(more.math >= 5 && more.cl === 1 && more.qu === 1) || more.notes) fail(`the formulae, in ${lang}: ${JSON.stringify(more)}`);
    if (!(more.x > 0.02 && more.neg > 0.02 && more.kept > 50)) fail(`the plots, in ${lang}: ${JSON.stringify(more)}`);
    // An explanation comes for a name with one.
    const tip = await page.eval(`(() => { const dt = document.querySelector('#readouts dt[data-tip="tip.negative"]'); ${W}.tips.show(dt); const card = document.getElementById('tip'); return { hidden: card.hidden, text: card.textContent }; })()`);
    if (tip.hidden || tip.text.length < 60) fail(`the words, in ${lang}: no explanation came: "${tip.text}"`);
    for (const e of page.errors) fail(`the panels, in ${lang}: ${e}`);
    say(`the panels and the words, in ${lang}`, `${b.rows.length} rows of ${b.rows[0]} px, still while time runs; "${words.play}"`);
  } finally {
    await page.close();
  }
}

// ---------------------------------------------------------------- the two themes

{
  const page = await open('/wigner/?scene=quartic&paused=1');
  const look = `(() => {
    const { sim, plane, PALETTE } = ${W};
    const page = getComputedStyle(document.body).backgroundColor.match(/\\d+/g).slice(0, 3).map(Number);
    const back = PALETTE[sim.theme].back.map((c) => Math.round(255 * c));
    // A corner of the plane, far from the state: the colour of W where W is nothing.
    const r = sim.panes[0].pane.plot;
    return { theme: sim.theme, page, back, corner: plane.pixel(r.x + 4, r.y + r.h - 4).slice(0, 3) };
  })()`;
  const judge = (r, theme) => {
    if (r.theme !== theme) fail(`the themes: the page is ${r.theme}, not ${theme}`);
    if (r.page.join() !== r.back.join()) fail(`the themes, ${theme}: the page is rgb(${r.page}) and the palette takes it for rgb(${r.back})`);
    if (Math.max(...r.corner.map((c, i) => Math.abs(c - r.page[i]))) > 1) fail(`the themes, ${theme}: where W is nothing the plane is rgb(${r.corner}), and the page rgb(${r.page})`);
  };
  try {
    await until(page, TOGETHER);
    await page.wait(300);
    judge(await page.eval(look), 'light');
    await page.eval(`document.querySelector('#theme button[data-theme="dark"]').click()`);
    await page.wait(400);
    judge(await page.eval(look), 'dark');
    for (const e of page.errors) fail(`the themes: ${e}`);
    say('the themes of /wigner/', 'the plane where W is nothing is the page, light and dark');
  } finally {
    await page.close();
  }
}

// ------------------------------------------------------------------ a phone, and the home page

{
  const page = await open('/wigner/?scene=double', { width: 390, height: 844, dpr: 3, touch: true });
  try {
    await until(page, `${SHOWN} >= 10 && ${TOGETHER}`);
    const r = await page.eval(`({ lattice: ${W}.sim.lattice, plots: ${W}.sim.panes.map((v) => v.pane.plot), wide: document.documentElement.scrollWidth, bar: document.querySelector('.transport').getBoundingClientRect().width })`);
    if (r.lattice !== 128) fail(`a phone: a lattice of ${r.lattice}`);
    for (const p of r.plots) if (!(p.w >= 120 && p.h >= 150 && p.x >= 0 && p.x + p.w <= 390)) fail(`a phone: a plane of ${p.w} by ${p.h} at ${p.x}`);
    if (r.wide > 390) fail(`a phone: the page is ${r.wide} px wide`);
    for (const e of page.errors) fail(`a phone: ${e}`);
    say('a phone, 390 by 844', `two planes of ${r.plots[0].w} by ${r.plots[0].h}, a lattice of ${r.lattice}`);
  } finally {
    await page.close();
  }
}
{
  const page = await open('/');
  try {
    await page.wait(700);
    const look = `[...document.querySelectorAll('#cards .card')].map((c) => ({ href: c.querySelector('a').getAttribute('href'), title: c.querySelector('h2').textContent, text: c.querySelector('p').textContent.length, img: c.querySelector('img').naturalWidth, src: c.querySelector('img').getAttribute('src') }))`;
    const light = await page.eval(look);
    await page.eval(`document.querySelector('#theme button[data-theme="dark"]').click()`);
    await page.wait(500);
    const dark = await page.eval(look);
    const card = (list) => list.find((c) => c.href === 'wigner/');
    for (const [theme, list] of [['light', light], ['dark', dark]]) {
      const c = card(list);
      if (!c) { fail('the home page has no card for wigner/'); continue; }
      if (!(c.img > 0) || !c.src.includes(theme)) fail(`the home page, ${theme}: the card's picture ${c.src} did not load`);
      if (!c.title || c.title.includes('.title') || c.text < 100) fail(`the home page: the card has no words: "${c.title}"`);
    }
    if (light.length !== 2) fail(`the home page has ${light.length} cards`);
    for (const e of page.errors) fail(`the home page: ${e}`);
    say('the home page', `${light.length} cards; "${card(light).title}", with its picture in both themes`);
  } finally {
    await page.close();
  }
}

console.log(failed ? `\n${failed} failure(s)` : '\nall good');
process.exit(failed ? 1 : 0);
