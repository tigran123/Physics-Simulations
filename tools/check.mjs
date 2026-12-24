#!/usr/bin/env node
// The simulator in a real browser, end to end: every motion loads and runs with nothing
// logged as an error, the picture is not blank, and the field the graphics card computes
// is the field physics/field.js computes.  `npm test` covers the physics alone, in Node;
// this covers what only a browser can show.  Needs an installed Chrome.
//
//     node tools/check.mjs            # or: npm run check

import { open } from './shot.mjs';

// The address of each case, and whether the exact field is expected to be in use: it is
// not while the charge is faster than light in the medium, and then the shader compared
// is the history integral's.
const CASES = [
  ['preset=free', true],
  ['preset=uniform&beta=0.5', true],
  ['preset=uniform&beta=0.99', true],
  ['preset=kink', true],
  ['preset=harmonic&beta=0.4', true],
  ['preset=harmonic&beta=0.95&amp=1', true],
  ['preset=circular&beta=0.5', true],
  ['preset=circular&beta=0.95&radius=3', true],
  ['preset=circular&beta=0.9&sign=-1&map=b&arrows=1&fronts=1&lang=ru', true],
  ['preset=bump', true],
  ['preset=atom', true],
  ['preset=hyperbolic', true],
  ['preset=random', true],
  ['preset=uniform&beta=0.5&n=1.5', true],                    // in glass, below its light speed
  ['preset=harmonic&beta=0.6&n=1.33&arrows=1', true],
  ['preset=cherenkov', false],
  ['preset=cherenkov&beta=0.99&n=2.42&arrows=1', false],
  ['preset=circular&beta=0.9&radius=1.5&n=1.5', false],       // a spiral shock
  ['preset=kink&beta=0.9&n=1.33', null],                      // in and out of it: either
  // Several charges: the shader must add their fields up as the JavaScript does.
  ['preset=dipole', true],
  ['preset=atom&nucleus=0', true],                            // the electron's field alone, as it used to be
  ['preset=ring&charges=2&beta=0.7&sign=-1', true],
  ['preset=hertz', true],
  ['preset=hertz&gap=1.5&beta=0.9&amp=1&map=s', true],
  ['preset=pair&map=e&fronts=1', true],
  ['preset=sources', true],
  ['preset=sources&charges=4&phase=60&sign=-1&lang=ru', true],
  ['preset=ring&charges=4&map=b&arrows=1&fronts=1', true],
  ['preset=ring&charges=4&alt=1', true],                      // plus and minus by turns: a turning quadrupole
  ['preset=sources&charges=4&alt=1&phase=30', true],
  ['preset=sources&charges=3&beta=0.5&n=1.5', true],            // in glass, below its light speed
  // Three charges faster than light in glass: the history integral, summed.  On the
  // software renderer its first frames take over a second each, until the map has made
  // its grid coarser: it is given longer to get going.
  ['preset=ring&charges=3&beta=0.9&n=1.5', false, 6000],
];
const TOLERANCE = 5e-3;      // of the field's size; a float's rounding stays well inside it

let failed = 0;
const fail = (what) => { failed++; console.log('  FAIL  ' + what); };
/** Waits until an expression is true in the page, looking five times a second; false if it never was. */
const until = async (page, expr, ms = 20000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (await page.eval(expr)) return true; await page.wait(200); }
  return false;
};

for (const [query, exact, wait = 1500] of CASES) {
  const page = await open(`/emrad/?${query}&panel=0`);
  try {
    await page.wait(wait);
    const r = await page.eval(`(() => {
      const { sim } = window.emrad;
      const test = window.emrad.selftest(), followed = window.emrad.linesSelftest();
      // how much of the lines' canvas has anything on it
      const c = document.getElementById('draw');
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let inked = 0;
      for (let i = 3; i < px.length; i += 4 * 97) if (px[i] > 0) inked++;
      return { test, followed, inked, n: sim.hist.n, fastest: Math.max(...sim.charges.map((c) => c.hist.maxSpeed())), exact: sim.exact, t: sim.t };
    })()`);
    const notes = [];
    if (r.test.skipped) notes.push(`field map not compared: ${r.test.skipped}`);
    else if (!(r.test.worst < TOLERANCE)) fail(`${query}: the shader's field differs from the reference by ${r.test.worst} at ${r.test.worstAt}`);
    // Charges on one axis: the flux function their lines are drawn from, too.  (It runs from 0 to a few units.)
    if (r.test.flux !== undefined) {
      if (!(r.test.flux < 1e-4)) fail(`${query}: the shader's flux function differs from the reference by ${r.test.flux}`);
      notes.push(`flux function ${r.test.flux.toExponential(1)}`);
    }
    // Several charges not on one axis: their lines, followed through the grid the card
    // hands back, against the same lines followed through the exact field.  Nine in ten
    // within three pixels, as the lines are drawn.
    if (r.followed.lines) {
      if (!(r.followed.ninth < 3) || r.followed.unpaired > 2) fail(`${query}: lines through the card's grid are ${JSON.stringify(r.followed)} pixels from the exact ones`);
      notes.push(`${r.followed.lines} lines within ${r.followed.ninth.toFixed(2)} px`);
    }
    if (!(r.fastest < 1)) fail(`${query}: the charge reached light speed (${r.fastest})`);
    if (exact !== null && r.exact !== exact) fail(`${query}: the exact field ${r.exact ? 'is' : 'is not'} in use`);
    if (r.inked < 20) fail(`${query}: almost nothing drawn (${r.inked} sampled pixels)`);
    // (Headless Chrome draws with a software renderer, and the history integral is slow
    // on it; the simulator slows its clock rather than skip, so little time may have passed.)
    if (!(r.t > 0.2)) fail(`${query}: the clock is not running (t = ${r.t})`);
    for (const e of page.errors) fail(`${query}: ${e}`);
    const worst = r.test.skipped ? 'n/a' : r.test.worst.toExponential(1);
    console.log(`${query.padEnd(64)} ${r.exact ? 'exact   ' : 'integral'} shader vs reference ${worst}  ${notes.join('; ')}`);
  } finally {
    await page.close();
  }
}

// The hand: a drag must move the charge, radiate, and leave it below light speed.
{
  const page = await open('/emrad/?preset=free&panel=0');
  try {
    await page.wait(400);
    await page.drag([[640, 400], [900, 300], [400, 220], [300, 600], [800, 640]], 1400);
    await page.wait(300);
    const r = await page.eval(`(() => {
      const { sim } = window.emrad, h = sim.hist;
      let moved = 0, accel = 0;
      for (let j = 0; j < h.n; j++) {
        const o = h.slotOf(j) * 6;
        moved = Math.max(moved, Math.hypot(h.buf[o], h.buf[o + 1]));
        accel = Math.max(accel, Math.hypot(h.buf[o + 4], h.buf[o + 5]));
      }
      return { moved, accel, fastest: h.maxSpeed(), test: window.emrad.selftest() };
    })()`);
    if (!(r.moved > 1)) fail(`drag: the charge did not move (${r.moved})`);
    if (!(r.accel > 0.5)) fail(`drag: no acceleration recorded (${r.accel})`);
    if (!(r.fastest < 1)) fail(`drag: the charge reached light speed (${r.fastest})`);
    if (!r.test.skipped && !(r.test.worst < TOLERANCE)) fail(`drag: shader differs from the reference by ${r.test.worst}`);
    for (const e of page.errors) fail(`drag: ${e}`);
    console.log(`${'a drag across the screen'.padEnd(64)} fastest ${r.fastest.toFixed(3)} c, shader vs reference ${r.test.skipped ? 'n/a' : r.test.worst.toExponential(1)}`);
  } finally {
    await page.close();
  }
}

// Two charges that can be pulled: the pointer takes the nearer, and the other does not stir.
{
  const page = await open('/emrad/?preset=dipole&panel=0');
  try {
    await page.wait(400);
    const at = await page.eval(`(() => { const v = window.emrad.sim.view; return [v.x0 + v.sx(1), v.y0 + v.sy(0)]; })()`);
    await page.drag([[at[0] + 12, at[1] + 6], [at[0] + 150, at[1] - 130], [at[0] + 60, at[1] - 200], [at[0] + 190, at[1] - 110]], 1200);
    await page.wait(300);
    const r = await page.eval(`(() => {
      const { sim } = window.emrad;
      const now = (h) => { const o = h.slotOf(h.n - 1) * 6; return [h.buf[o], h.buf[o + 1]]; };
      return { plus: now(sim.charges[0].hist), minus: now(sim.charges[1].hist), signs: sim.charges.map((c) => c.sign),
        fastest: Math.max(...sim.charges.map((c) => c.hist.maxSpeed())), test: window.emrad.selftest() };
    })()`);
    if (r.signs.join() !== '1,-1') fail(`dipole: the signs are ${r.signs}`);
    if (!(Math.hypot(r.minus[0] - 1, r.minus[1]) > 1)) fail(`dipole: the charge under the pointer did not move (${r.minus})`);
    if (r.plus.join() !== '-1,0') fail(`dipole: the other charge moved, to ${r.plus}`);
    if (!(r.fastest < 1)) fail(`dipole: a charge reached light speed (${r.fastest})`);
    if (!r.test.skipped && !(r.test.worst < TOLERANCE)) fail(`dipole: shader differs from the reference by ${r.test.worst}`);
    for (const e of page.errors) fail(`dipole: ${e}`);
    console.log(`${'one of two charges pulled about'.padEnd(64)} fastest ${r.fastest.toFixed(3)} c, shader vs reference ${r.test.skipped ? 'n/a' : r.test.worst.toExponential(1)}`);
  } finally {
    await page.close();
  }
}

// Charges on one axis have their lines from a formula, and the map's shader draws them:
// with no map under them, at the screen's own resolution, with arrowheads; switched off
// they are gone.  The scenes' buttons choose such charges, a slider says how many, and
// "start again" puts that back.
for (const [lang, dpr] of [['en', 1], ['ru', 2]]) {
  const page = await open(`/emrad/?preset=harmonic&map=off&grid=0&view=basic&lang=${lang}`, { dpr });
  const state = `(() => {
    const { sim, map } = window.emrad;
    const shown = map.canvas.style.visibility !== 'hidden';
    // What the card has drawn: how much of it is not the page's colour.  (Read at once: the card does not keep its picture.)
    let lined = 0;
    if (shown) {
      map.draw(sim);
      const gl = map.gl, w = map.canvas.width, h = map.canvas.height, px = new Uint8Array(4 * w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const tally = new Map();
      for (let i = 0; i < px.length; i += 4 * 53) { const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]; tally.set(k, (tally.get(k) || 0) + 1); }
      const page = [...tally].sort((a, b) => b[1] - a[1])[0][0], back = [page >> 16, (page >> 8) & 255, page & 255];
      let n = 0;
      for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i] - back[0]) + Math.abs(px[i + 1] - back[1]) + Math.abs(px[i + 2] - back[2]) > 90) n++;
      lined = n / (w * h);
    }
    // Arrowheads: solid ink on the 2D canvas away from every charge (a charge's glow is not solid).
    const c = document.getElementById('draw'), s = c.width / window.innerWidth, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const at = sim.charges.map((q) => { const o = q.hist.slotOf(q.hist.n - 1) * 6; return [(sim.view.x0 + sim.view.sx(q.hist.buf[o])) * s, (sim.view.y0 + sim.view.sy(q.hist.buf[o + 1])) * s]; });
    let heads = 0;
    for (let y = 0; y < c.height; y += 2) for (let x = 0; x < c.width; x += 2) {
      if (d[(y * c.width + x) * 4 + 3] > 250 && at.every(([qx, qy]) => Math.hypot(x - qx, y - qy) > 45 * s)) heads++;
    }
    const button = (id) => { const b = document.querySelector('[data-preset="' + id + '"]'), r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const about = document.getElementById('lines-about');
    return { preset: sim.preset, charges: sim.charges.length, mode: sim.lineMode, each: sim.linesEach, map: sim.show.map, shown, lined, heads,
      buffer: map.canvas.width, wide: Math.round(sim.view.w * window.devicePixelRatio), rough: map.rough, about: about.hidden ? '' : about.textContent,
      pressed: [...document.querySelectorAll('.presets button[aria-pressed="true"][data-preset]')].map((b) => b.dataset.preset).join(),
      group: document.querySelector('#scenes').previousElementSibling.textContent,
      hertz: button('hertz'), pair: button('pair'), sources: button('sources'), address: location.search };
  })()`;
  const what = `lines from the flux function, ${lang}`;
  try {
    await page.wait(500);
    const one = await page.eval(state);
    if (one.mode !== 'own' || one.shown || one.about) fail(`${what}: one charge, yet mode ${one.mode}, map shown ${one.shown}, note "${one.about}"`);
    if (one.group !== (lang === 'ru' ? 'Несколько зарядов' : 'Several charges')) fail(`${what}: the scenes are headed "${one.group}"`);
    // (On the software renderer a screen of twice the pixels is slow until the map has
    // made itself coarser: what is waited for here is the thing itself, not a time.)
    await page.click(one.hertz);
    await until(page, `location.search.includes('preset=hertz')`);
    await page.wait(600);
    const h = await page.eval(state);
    if (h.preset !== 'hertz' || h.charges !== 2 || h.mode !== 'flux' || h.pressed !== 'hertz' || !h.address.includes('preset=hertz')) fail(`${what}: the button gave ${JSON.stringify({ ...h, about: undefined })}`);
    // as fine as the screen, however coarse the picture the field is worked out in
    if (!h.shown || h.buffer !== h.wide) fail(`${what}: the lines' canvas is ${h.shown ? 'shown' : 'hidden'}, ${h.buffer} pixels wide on a screen of ${h.wide}`);
    if (!(h.lined > 0.004 && h.lined < 0.2)) fail(`${what}: lines cover ${(100 * h.lined).toFixed(2)}% of the picture`);
    if (!(h.heads > 60 * dpr * dpr)) fail(`${what}: arrowheads make ${h.heads} sampled pixels`);
    if (!(h.about.length > 100)) fail(`${what}: nothing says how the lines are drawn`);
    // The field worked out as coarsely as it ever is (a point to four CSS pixels): the
    // lines are still drawn at the screen's pixels, and are no thicker for it.
    await page.eval(`(() => { const p = window.emrad.map.exactPace; p.level = p.top; p.bar = 1e12; p.patience = 1e9; p.rest(); })()`);
    await page.wait(400);
    const coarse = await page.eval(state);
    const board = await page.eval(`(() => { const m = window.emrad.map; return [m.board.w, Math.round(window.emrad.sim.view.w / 4), m.rough]; })()`);
    if (board[0] !== board[1] || board[2] !== 4) fail(`${what}: the field was to be worked out ${board[1]} points across, at level 4, and is ${board[0]} at level ${board[2]}`);
    if (coarse.buffer !== coarse.wide || !(coarse.lined > 0.6 * h.lined && coarse.lined < 1.4 * h.lined)) fail(`${what}: with the field at its coarsest the lines cover ${(100 * coarse.lined).toFixed(2)}% (${(100 * h.lined).toFixed(2)}% at its finest), on a canvas ${coarse.buffer} wide`);
    await page.eval(`(() => { const p = window.emrad.map.exactPace; p.level = 0; p.bar = 0; p.patience = 60; p.rest(); })()`);
    // switched off, and on again
    await page.eval(`document.getElementById('show-lines').click()`);
    await page.wait(300);
    const off = await page.eval(state);
    if (off.shown || off.heads !== 0 || off.about) fail(`${what}: with the lines off, the canvas is ${off.shown ? 'shown' : 'hidden'}, ${off.heads} pixels of arrowheads, note "${off.about}"`);
    await page.eval(`document.getElementById('show-lines').click()`);
    await page.click(h.pair);
    await until(page, `(() => { const { sim } = window.emrad, h = sim.hist; return sim.preset === 'pair' && h.buf[h.slotOf(h.n - 1) * 6] > 1.5; })()`);      // the two have parted
    const pr = await page.eval(state);
    if (pr.preset !== 'pair' || pr.charges !== 2 || pr.mode !== 'flux' || !(pr.lined > 0.004)) fail(`${what}: the pair: ${JSON.stringify({ ...pr, about: undefined })}`);
    await page.click(h.sources);
    await until(page, `location.search.includes('preset=sources')`);
    const two = await page.eval(state);
    if (two.preset !== 'sources' || two.charges !== 2 || two.mode !== 'flux' || two.map !== 's' || two.each !== 24) fail(`${what}: the row of sources: ${JSON.stringify({ ...two, about: undefined })}`);
    // four of them, by the slider: twelve lines each
    await page.eval(`(() => { const i = document.getElementById('param-charges'); i.value = 4; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await until(page, `location.search.includes('charges=4')`);
    const four = await page.eval(state);
    if (four.charges !== 4 || four.each !== 12 || four.mode !== 'flux' || !four.address.includes('charges=4') || !(four.heads > 60)) fail(`${what}: four sources: ${JSON.stringify({ ...four, about: undefined })}`);
    // plus and minus by turns, by the switch
    await page.eval(`document.getElementById('param-alt').click()`);
    await until(page, `location.search.includes('alt=1')`);
    const signs = await page.eval(`window.emrad.sim.charges.map((c) => c.sign).join()`);
    if (signs !== '1,-1,1,-1') fail(`${what}: with the signs alternated they are ${signs}`);
    await page.eval(`document.getElementById('reset').click()`);
    await until(page, `!location.search.includes('charges=4')`);
    const again = await page.eval(state);
    if (again.charges !== 2 || again.preset !== 'sources' || again.map !== 's') fail(`${what}: start again left ${again.charges} sources, map ${again.map}`);
    for (const e of page.errors) fail(`${what}: ${e}`);
    console.log(`${what.padEnd(64)} lines cover ${(100 * h.lined).toFixed(1)}% of the picture, at ${h.buffer} pixels across`);
  } finally {
    await page.close();
  }
}

// Charges that are not on one axis have their lines followed through the summed field,
// every frame: the dipole's, the ring's, the atom's with its nucleus.  The scenes' buttons
// choose them, the ring's turns it round as the circle's does, the atom's switch makes
// its nucleus a charge or a dot; with the lines off there are none; and where the card
// hands back no grid of the field (?trace=cpu stands for that) there are still lines, fewer.
{
  const page = await open('/emrad/?preset=harmonic&map=off&grid=0&view=basic');
  const state = `(() => {
    const { sim } = window.emrad;
    const button = (id) => { const b = document.querySelector('[data-preset="' + id + '"]'), r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const about = document.getElementById('lines-about'), ring = document.querySelector('[data-preset="ring"]'), box = document.getElementById('param-nucleus');
    const h = sim.hist, o = h.slotOf(h.n - 1) * 6;
    return { preset: sim.preset, charges: sim.charges.length, signs: sim.charges.map((c) => c.sign).join(), mode: sim.lineMode,
      lines: sim.traced ? sim.traced.length : 0, ended: sim.traced ? sim.traced.filter((l) => l.to >= 0).length : 0, each: sim.linesEach,
      spin: h.buf[o] * h.buf[o + 3] - h.buf[o + 1] * h.buf[o + 2], dot: !!sim.motion.nucleus, box: box ? box.checked : null,
      about: about.hidden ? '' : about.textContent, cw: ring.querySelector('.turn').classList.contains('cw'), name: ring.getAttribute('aria-label'),
      dipole: button('dipole'), ring: button('ring'), atom: button('atom'), address: location.search };
  })()`;
  const brief = (r) => JSON.stringify({ ...r, about: r.about.length, dipole: undefined, ring: undefined, atom: undefined });
  try {
    await page.wait(500);
    const one = await page.eval(state);
    await page.click(one.dipole);
    await until(page, `window.emrad.sim.traced && location.search.includes('preset=dipole')`);
    const d = await page.eval(state);
    // 24 lines leave the plus; those that stay on the screen end on the minus, and the minus draws those of its own that do not end on the plus
    if (d.preset !== 'dipole' || d.signs !== '1,-1' || d.mode !== 'traced' || !(d.lines >= 24 && d.lines <= 48) || !(d.ended >= 12)) fail(`followed lines: the dipole: ${brief(d)}`);
    if (!(d.about.length > 150)) fail(`followed lines: the dipole: nothing says how the lines are drawn, or that far off there are none (${d.about.length} letters)`);
    await page.eval(`document.getElementById('show-lines').click()`);
    await page.wait(300);
    const off = await page.eval(state);
    if (off.lines !== 0 || off.about) fail(`followed lines: switched off, there are ${off.lines}, and the note is "${off.about}"`);
    await page.eval(`document.getElementById('show-lines').click()`);

    await page.click(d.ring);
    await until(page, `window.emrad.sim.traced && location.search.includes('preset=ring')`);
    const r = await page.eval(state);
    if (r.preset !== 'ring' || r.charges !== 2 || r.signs !== '1,1' || r.lines !== 48 || r.ended !== 0 || !(r.spin > 0) || r.cw || !/anticlockwise/.test(r.name)) fail(`followed lines: the ring: ${brief(r)}`);
    if (r.about.length > 200) fail(`followed lines: the ring, whose charges do not add up to nothing, is told that far off there are no lines`);
    await page.click(d.ring);                       // again: round the other way
    await until(page, `(() => { const h = window.emrad.sim.hist, o = h.slotOf(h.n - 1) * 6; return h.buf[o] * h.buf[o + 3] - h.buf[o + 1] * h.buf[o + 2] < -0.45; })()`);
    const t = await page.eval(state);
    if (!t.cw || !/, clockwise/.test(t.name) || !t.address.includes('dir=cw') || t.charges !== 2) fail(`followed lines: the ring turned round: ${brief(t)}`);

    await page.click(d.atom);
    await until(page, `window.emrad.sim.traced && location.search.includes('preset=atom')`);
    const a = await page.eval(state);
    if (a.charges !== 2 || a.signs !== '-1,1' || a.dot || a.box !== true || !(a.lines >= 24) || !(a.ended >= 6)) fail(`followed lines: the atom with its nucleus: ${brief(a)}`);
    await page.eval(`document.getElementById('param-nucleus').click()`);
    await until(page, `location.search.includes('nucleus=0')`);
    const bare = await page.eval(state);
    if (bare.charges !== 1 || !bare.dot || bare.mode !== 'own' || bare.box !== false || bare.about) fail(`followed lines: the atom without it: ${brief(bare)}`);
    await page.eval(`document.getElementById('reset').click()`);
    await until(page, `!location.search.includes('nucleus=0')`);
    const again = await page.eval(state);
    if (again.charges !== 2 || again.box !== true) fail(`followed lines: start again leaves the atom with ${again.charges} charge(s)`);
    for (const e of page.errors) fail(`followed lines: ${e}`);
    console.log(`${'lines followed through the summed field'.padEnd(64)} dipole ${d.lines} (${d.ended} end on the minus), ring ${r.lines}, atom ${a.lines}`);
  } finally {
    await page.close();
  }
  const slow = await open('/emrad/?preset=dipole&trace=cpu&panel=0');
  try {
    await until(slow, `!!window.emrad.sim.traced`);
    const r = await slow.eval(`(() => { const { sim } = window.emrad; return { lines: sim.traced.length, from: sim.traced.filter((l) => l.of === 0).length, each: sim.linesEach }; })()`);
    if (r.from !== 12 || r.each !== 24) fail(`followed lines, no grid: ${JSON.stringify(r)} (half of 24 should leave the plus)`);
    for (const e of slow.errors) fail(`followed lines, no grid: ${e}`);
  } finally {
    await slow.close();
  }
}

// The numbers of several charges: what they radiate together against what each would
// alone, averaged over a period; the pattern of all of them; for a row of sources, how
// fast the phase runs along it and where the beam leaves.  The rows are there by the
// scene, not by the moment, and the panel keeps its height while they fill.
for (const [query, lang, low, high, what] of [
  ['preset=hertz&beta=0.1&amp=0.2', 'en', 1.9, 2.05, 'a small slow pair sends twice what its charges would alone'],
  ['preset=ring&charges=2&beta=0.2', 'ru', 0, 0.2, 'two like charges across a ring all but cancel'],
  // (a little under twice at 0.2 c: the circle is not small against the wavelength, which is 31 of its radii)
  ['preset=ring&charges=2&beta=0.2&alt=1', 'en', 1.75, 2.05, 'two unlike ones are a dipole'],
  ['preset=sources&charges=4&phase=60', 'ru', 0.8, 1.2, 'sources a wavelength apart send about what they would alone'],
]) {
  const page = await open(`/emrad/?${query}&view=full&panel=0&rate=8&lang=${lang}`, { width: 1440, height: 900 });
  const state = `(() => {
    const { sim, numbers } = window.emrad, period = (2 * Math.PI) / sim.motion.om;
    const row = (key) => { const dd = numbers.value[key], div = dd.parentElement; return div.hidden ? null : dd.textContent; };
    const [all, each] = numbers.sent.mean(period);
    const polar = document.getElementById('polar'), px = polar.getContext('2d').getImageData(0, 0, polar.width, polar.height).data;
    let ink = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 100) ink++;
    return { t: sim.t, period, kept: numbers.sent.span, ratio: all / each, pall: row('pall'), peach: row('peach'), vphase: row('vphase'), beam: row('beam'), power: row('power'),
      of: document.getElementById('numbers-of').hidden ? '' : document.getElementById('numbers-of').textContent, hint: document.getElementById('pattern-hint').textContent,
      height: document.getElementById('physics').scrollHeight, ink };
  })()`;
  try {
    await page.wait(300);
    const early = await page.eval(state);
    await until(page, `window.emrad.numbers.sent.span > 1.2 * (2 * Math.PI) / window.emrad.sim.motion.om`, 40000);
    await page.wait(400);
    const r = await page.eval(state);
    if (!(r.ratio >= low && r.ratio <= high)) fail(`${query}: ${what}; here together is ${r.ratio} of each alone`);
    if (!r.pall || !r.peach || r.pall === '—' || r.peach === '—' || !r.power) fail(`${query}: the rows read "${r.pall}" and "${r.peach}"`);
    if (!r.of || /numbers\./.test(r.of) || !/(together|вместе)/.test(r.of)) fail(`${query}: nothing says whose the numbers are ("${r.of}")`);
    if (!/(far away|далёкий)/.test(r.hint)) fail(`${query}: the pattern is explained as "${r.hint.slice(0, 60)}…"`);
    if (!(r.ink > 400)) fail(`${query}: no pattern drawn (${r.ink} pixels)`);
    if (early.height !== r.height) fail(`${query}: the numbers' panel changed its height as the rows filled, from ${early.height} to ${r.height}`);
    const row = query.includes('sources');
    if (row !== (r.vphase !== null && r.beam !== null)) fail(`${query}: the row's two lines are ${r.vphase === null ? 'hidden' : 'shown'}`);
    // a phase step of 60° over 2.1 units at ω = 3: 6.02 c, and a beam at 80.4° from the row
    if (row && (!/^6[.,]02 c$/.test(r.vphase) || !/^80[.,]4°$/.test(r.beam))) fail(`${query}: the phase runs at "${r.vphase}" and the beam leaves at "${r.beam}"`);
    for (const e of page.errors) fail(`${query}: ${e}`);
    console.log(`${query.padEnd(64)} together ${r.ratio.toFixed(3)} of each alone${row ? `; phase at ${r.vphase}, beam at ${r.beam}` : ''}`);
  } finally {
    await page.close();
  }
}
{
  // One charge: no such rows, and the pattern is its own.
  const page = await open('/emrad/?preset=harmonic&view=full&panel=0');
  try {
    await page.wait(600);
    const r = await page.eval(`(() => { const v = window.emrad.numbers.value; return { hidden: ['pall', 'peach', 'vphase', 'beam'].every((k) => v[k].parentElement.hidden), of: document.getElementById('numbers-of').hidden, hint: document.getElementById('pattern-hint').textContent }; })()`);
    if (!r.hidden || !r.of || !/arrow/.test(r.hint)) fail(`one charge: the rows of several are ${r.hidden ? 'hidden' : 'shown'}, the pattern is explained as "${r.hint.slice(0, 50)}…"`);
    for (const e of page.errors) fail(`one charge, numbers: ${e}`);
  } finally {
    await page.close();
  }
}

// The moment of time is shown, under the picture and among the numbers.  A step back is
// a step forward undone, exactly: the comma and the left arrow take one, as the dot and
// the right arrow take a step forward, and there is a button for each.  "Start again"
// puts the clock at nothing, where there is no step back to take.
{
  const page = await open('/emrad/?preset=atom&view=full&probe=3,2&water=1', { width: 1440, height: 900 });
  const state = `(() => {
    const { sim, pond, numbers, undo } = window.emrad;
    const now = (h) => { const o = h.slotOf(h.n - 1) * 6; return Array.from(h.buf.subarray(o, o + 6)); };
    const rect = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    return { t: sim.t, paused: sim.paused, charges: sim.charges.map((c) => now(c.hist)), W: sim.charges.map((c) => c.lines.W), oldest: sim.charges.map((c) => Array.from(c.hist.buf.subarray(c.hist.head * 6, c.hist.head * 6 + 6))),
      clock: document.getElementById('clock').textContent, time: numbers.value.time.textContent, lines: sim.traced ? sim.traced.length : -1,
      disabled: document.getElementById('back').disabled, dimple: pond.stats().least, back: rect('back'), step: rect('step'), probe: sim.probe.n };
  })()`;
  const same = (a, b) => JSON.stringify([a.t, a.charges, a.W, a.oldest]) === JSON.stringify([b.t, b.charges, b.W, b.oldest]);
  try {
    await page.wait(1800);
    await page.key(' ');
    await page.wait(200);
    const a = await page.eval(state);
    if (!a.paused || !/^t = \d+\.\d{3}$/.test(a.clock) || Math.abs(Number(a.clock.slice(4)) - a.t) > 6e-4) fail(`the clock: at t = ${a.t} it reads "${a.clock}"`);
    if (!/\d (ns|ps|fs|µs|ms|s)$/.test(a.time) || a.disabled) fail(`the clock: the numbers give the time as "${a.time}"; the step back is ${a.disabled ? 'not ' : ''}to be had`);
    // The buttons say which keys do the same.
    const titles = await page.eval(`['back', 'step', 'play'].map((id) => document.getElementById(id).title)`);
    if (!/,.*←/.test(titles[0]) || !/\..*→/.test(titles[1]) || !/space/.test(titles[2])) fail(`the buttons do not name their keys: ${JSON.stringify(titles)}`);
    // And the keys are known by their place too: in the Russian layout they type other letters.
    await page.eval(`(() => { for (const [key, code] of [['ю', 'Period'], ['б', 'Comma']]) window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true })); })()`);
    await page.wait(300);
    const ru = await page.eval(state);
    if (!same(a, ru)) fail(`the keys in the Russian layout: «ю» then «б» should leave things where they were (t ${a.t} and ${ru.t})`);
    for (const key of ['.', 'ArrowRight', '.']) await page.key(key);
    await page.wait(200);
    const b = await page.eval(state);
    if (Math.abs(b.t - a.t - 3 * 8 / 64) > 1e-12) fail(`a step forward: three of them took the clock from ${a.t} to ${b.t}`);
    for (const key of [',', 'ArrowLeft', ',']) await page.key(key);
    await page.wait(400);
    const c = await page.eval(state);
    if (!same(a, c)) fail(`a step back: three forward and three back, and the charges are not where they were (t ${a.t} and ${c.t})`);
    if (c.clock !== a.clock || c.lines !== a.lines) fail(`a step back: the clock reads "${c.clock}" for "${a.clock}", ${c.lines} lines for ${a.lines}`);
    // the pond, begun afresh from the past as it now stands, has its dimple
    if (!(c.dimple < -0.5)) fail(`a step back: the pond has no dimple (${c.dimple})`);
    // the buttons do the same
    await page.click(a.step);
    await page.click(a.back);
    await page.click(a.back);
    await page.wait(300);
    const d = await page.eval(state);
    if (Math.abs(a.t - d.t - 8 / 64) > 1e-12) fail(`the buttons: one forward and two back took the clock from ${a.t} to ${d.t}`);
    // Started again while stopped: stopped still, at nothing, with no step back to take;
    // and from there the motion can be stepped through from its beginning.
    await page.eval(`document.getElementById('reset').click()`);
    await page.wait(300);
    const z = await page.eval(state);
    if (!(z.t === 0 && z.paused && z.disabled && z.clock === 't = 0.000')) fail(`start again, stopped: t = ${z.t}, ${z.paused ? 'stopped' : 'running'}, the clock reads "${z.clock}", a step back is ${z.disabled ? 'not ' : ''}to be had`);
    await page.key(',');
    await page.key('.');
    await page.wait(200);
    const one = await page.eval(state);
    if (!(one.t === 8 / 64 && one.paused && !one.disabled)) fail(`from the beginning, one step on: t = ${one.t}, ${one.paused ? 'stopped' : 'running'}`);
    await page.key(',');
    await page.key(',');
    await page.wait(200);
    const none = await page.eval(state);
    if (!(none.t === 0 && none.disabled && same(z, none))) fail(`and back to the beginning: t = ${none.t}`);
    // Started again while running: it runs.
    await page.key(' ');
    await page.wait(300);
    await page.eval(`document.getElementById('reset').click()`);
    await page.wait(700);
    const going = await page.eval(state);
    if (going.paused || !(going.t > 0.1)) fail(`start again, running: ${going.paused ? 'stopped' : 'running'}, at t = ${going.t}`);
    for (const e of page.errors) fail(`the clock and the step back: ${e}`);
    console.log(`${'the clock, and a step back'.padEnd(64)} ${a.clock}; three steps on and three back: the same to the last figure`);
  } finally {
    await page.close();
  }
}

// The home page.
{
  const page = await open('/?lang=ru');
  try {
    await page.wait(300);
    const cards = await page.eval(`document.querySelectorAll('.card a').length`);
    if (!(cards >= 1)) fail('home page: no simulator listed');
    // A card must stay where it is when the pointer comes to it.
    const place = `(() => { const r = document.querySelector('.card a').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`;
    const before = await page.eval(place);
    await page.move([(before[0] + before[2]) / 2, before[1] + 60], 0, 0);
    await page.wait(400);
    const under = await page.eval(place);
    const marked = await page.eval(`document.querySelector('.card a').matches(':hover')`);
    if (!marked) fail('home page: the pointer did not reach the card');
    if (before.join() !== under.join()) fail(`home page: the card moves under the pointer, from ${before} to ${under}`);
    for (const e of page.errors) fail(`home page: ${e}`);
    console.log(`${'the home page'.padEnd(64)} ${cards} simulator(s) listed`);
  } finally {
    await page.close();
  }
}

// The pond beside the field: two panes that share the window, water that has the
// finger's dimple in it and waves besides, and a charge that can be pulled in either.
// With several charges, a finger for each: one that presses for a charge of the lead's
// sign, one that lifts, and leaves a mound, for a charge of the other (`mound` below).
for (const [query, waves, mound] of [
  ['preset=harmonic&water=1', true],
  ['preset=cherenkov&water=1&depth=30', true],                 // faster than the slowest wave, in a deep pond
  ['preset=uniform&beta=0.9&water=1&rate=4&follow=0', null],   // the camera cuts ahead, and the pond with it
  ['preset=atom&water=1&depth=2&view=full', null],             // a slow circle in a puddle: hardly a wave
  ['preset=circular&beta=0.9&water=1&follow=1&lang=ru&theme=dark', true],
  ['preset=cherenkov&water=1&depth=30&pond=cpu', true],        // the pond kept in JavaScript, as where the card cannot
  ['preset=cherenkov&water=1&depth=30&square=0.2&view=full', true],             // a needle: ripples
  ['preset=cherenkov&n=2.42&beta=0.99&water=1&depth=30&square=20', true],       // a duck: Kelvin's wake
  // A dimple and a mound, swinging; with a gap between their middles, for with none they
  // pass through each other twice a swing and the water there is, for that moment, level.
  ['preset=hertz&gap=1.5&water=1', true, true],
  ['preset=sources&charges=4&water=1&depth=30', true, false],                   // four fingers that press
  ['preset=sources&charges=4&alt=1&water=1&lang=ru', true, true],
  ['preset=ring&charges=3&alt=1&water=1&depth=30&pond=cpu', null, true],
  ['preset=dipole&water=1&square=20', null, true],                              // two ducks, at rest
]) {
  const page = await open(`/emrad/?${query}&panel=0`);
  try {
    await page.wait(2500);
    const r = await page.eval(`(() => {
      const { sim, pond } = window.emrad, o = sim.hist.slotOf(sim.hist.n - 1) * 6, v = sim.water.view;
      const box = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
      return { t: sim.t, stats: pond.stats(), map: box('map'), pond: box('pond'), window: [innerWidth, innerHeight], charges: sim.charges.length, fingers: pond.last.length,
        finger: [v.sx(sim.hist.buf[o]), v.sy(sim.hist.buf[o + 1]), v.w, v.h], test: window.emrad.selftest(), water: pond.selftest(),
        words: { hint: document.getElementById('water-hint').textContent, note: document.getElementById('water-note').textContent,
          name: sim.water.names.water, caption: sim.water.caption, bar: sim.water.bar } };
    })()`);
    const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
    const shared = area([Math.max(r.map[0], r.pond[0]), Math.max(r.map[1], r.pond[1]), Math.min(r.map[2], r.pond[2]), Math.min(r.map[3], r.pond[3])]);
    if (shared > 0 || Math.abs(area(r.map) + area(r.pond) - r.window[0] * r.window[1]) > 2) fail(`${query}: the panes do not share the window out: ${r.map} and ${r.pond}`);
    if (!r.stats.finite) fail(`${query}: the pond is not a number`);
    if (!(r.stats.least < -0.5 && r.stats.least > -4)) fail(`${query}: no dimple under the finger (lowest ${r.stats.least})`);
    if (r.fingers !== r.charges) fail(`${query}: ${r.fingers} finger(s) for ${r.charges} charge(s)`);
    // The pane says "fingers" where there are several ("A finger on water" / "Fingers on water"; «Палец…» / «Пальцы…»).
    const several = /^(A |An )?\S+(s|ы|и) /.test(r.words.name) && !/^(A|An) /.test(r.words.name);
    if (several !== (r.charges > 1)) fail(`${query}: with ${r.charges} charge(s) the water's pane is named "${r.words.name}"`);
    // A finger that lifts leaves a mound as high as a dimple is deep; where every finger presses there is none.
    if (mound === true && !(r.stats.greatest > 0.5 && r.stats.greatest < 4)) fail(`${query}: no mound under the finger that lifts (highest ${r.stats.greatest})`);
    if (mound === false && !(r.stats.greatest < 0.5)) fail(`${query}: a mound where every finger presses (highest ${r.stats.greatest})`);
    // (A shaken finger's waves stand some three hundredths of the dimple's depth high, more or less with the moment.)
    if (waves && !(r.stats.greatest > 0.015)) fail(`${query}: no waves on the pond (highest ${r.stats.greatest})`);
    if (!(r.finger[0] > -60 && r.finger[0] < r.finger[2] + 60 && r.finger[1] > -60 && r.finger[1] < r.finger[3] + 60)) fail(`${query}: the finger is out of its pane, at ${r.finger}`);
    if (!r.test.skipped && !(r.test.worst < TOLERANCE)) fail(`${query}: with the pond on, the field's shader differs from the reference by ${r.test.worst}`);
    // The pond on the card against the pond in JavaScript, in depths of the dimple.
    if (!r.water.skipped && !(r.water.worst < 1e-3)) fail(`${query}: the card's pond differs from JavaScript's by ${r.water.worst} at ${r.water.worstAt}`);
    if (query.includes('pond=cpu') && r.stats.engine !== 'cpu') fail(`${query}: the pond was to be kept in JavaScript and is not`);
    if (!(r.t > 0.2)) fail(`${query}: the clock is not running (t = ${r.t})`);
    for (const e of page.errors) fail(`${query}: ${e}`);
    // (a text left as its key, "water.caption", or with a place in it unfilled; not a sentence that ends in "water.")
    for (const [what, text] of Object.entries(r.words)) if (!text || /[{}]|\b(whint|note|pane|water)\.[a-z]/.test(text)) fail(`${query}: the pond's ${what} reads "${text}"`);
    // Where the pond is kept is the page's own choice: on the card if the card is quick
    // enough, which a software renderer is not.  The two are compared here either way.
    const kept = r.stats.engine === 'gpu' ? 'on the card' : 'in JavaScript';
    const versus = r.water.skipped ? `not compared: ${r.water.skipped}` : `card vs reference ${r.water.worst.toExponential(1)}`;
    console.log(`${query.padEnd(64)} pond ${r.stats.cells.join('×')} ${kept}, ${versus}`);
  } finally {
    await page.close();
  }
}
{
  const page = await open('/emrad/?preset=free&water=1&panel=0');
  try {
    await page.wait(500);
    // Pull the charge about with the pointer in the water's pane, the right half of the window.
    await page.drag([[960, 400], [1150, 300], [800, 250], [760, 600], [1100, 620]], 1400);
    await page.wait(300);
    const r = await page.eval(`(() => {
      const { sim, pond } = window.emrad, h = sim.hist;
      let moved = 0;
      for (let j = 0; j < h.n; j++) { const o = h.slotOf(j) * 6; moved = Math.max(moved, Math.hypot(h.buf[o], h.buf[o + 1])); }
      return { moved, fastest: h.maxSpeed(), stats: pond.stats() };
    })()`);
    if (!(r.moved > 1)) fail(`a drag on the water: the charge did not move (${r.moved})`);
    if (!(r.stats.stirred > 0.02) || !r.stats.finite) fail(`a drag on the water: it raised no waves (${r.stats.stirred})`);
    for (const e of page.errors) fail(`a drag on the water: ${e}`);
    console.log(`${'a drag on the water'.padEnd(64)} fastest ${r.fastest.toFixed(3)} c, ${(100 * r.stats.stirred).toFixed(0)}% of the pond stirred`);
  } finally {
    await page.close();
  }
}

// Nothing in a panel may change its height because of what the charge is doing.  A charge
// faster than light in water is slowed to a fifth of c: on the way its numbers change
// their kind (a power where there was none, no cone where there was one), and some
// while later the field is exact again and has its lines.  The panels must sit still
// through both, in both languages.
for (const lang of ['en', 'ru']) {
  const page = await open(`/emrad/?preset=uniform&beta=0.95&n=1.33&rate=8&view=full&water=1&lang=${lang}`, { width: 1440, height: 900 });
  try {
    await page.wait(600);
    const r = await page.eval(`(async () => {
      const { sim, act } = window.emrad;
      const seen = { exact: new Set(), fast: new Set(), numbers: new Set(), controls: new Set(), rows: new Set(), tall: new Set() };
      const t0 = performance.now();
      let slowed = false;
      await new Promise((done) => {
        const look = () => {
          const now = performance.now() - t0;
          if (!slowed && now > 1000) { slowed = true; act.param('beta', 0.2); }
          const o = sim.hist.slotOf(sim.hist.n - 1) * 6;
          seen.exact.add(sim.exact);
          seen.fast.add(Math.hypot(sim.hist.buf[o + 2], sim.hist.buf[o + 3]) * sim.n > 1);
          seen.numbers.add(document.getElementById('physics').scrollHeight);
          seen.controls.add(document.getElementById('panel').scrollHeight);
          const rows = [...document.querySelectorAll('#readouts > div')].filter((d) => !d.hidden);
          seen.rows.add(rows.length);
          for (const d of rows) seen.tall.add(Math.round(d.getBoundingClientRect().height));
          // Until both have been seen both ways and a second more; a slow renderer is given half a minute.
          if ((seen.exact.size < 2 || now < 3000) && now < 30000) requestAnimationFrame(look); else setTimeout(done, 1000);
        };
        look();
      });
      seen.numbers.add(document.getElementById('physics').scrollHeight);
      seen.controls.add(document.getElementById('panel').scrollHeight);
      return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, [...v]]));
    })()`);
    if (r.fast.length !== 2) fail(`panels, ${lang}: the charge was not seen both faster and slower than light in the medium`);
    if (r.exact.length !== 2) fail(`panels, ${lang}: the field was not seen both exact and not`);
    if (r.rows.length !== 1) fail(`panels, ${lang}: the numbers have ${r.rows.join(' or ')} rows, as the charge goes`);
    if (r.tall.length !== 1) fail(`panels, ${lang}: the rows of numbers are ${r.tall.join(' or ')} px tall: some wrap`);
    if (r.numbers.length !== 1) fail(`panels, ${lang}: the panel of numbers is ${r.numbers.join(' or ')} px tall, as the charge goes`);
    if (r.controls.length !== 1) fail(`panels, ${lang}: the panel of controls is ${r.controls.join(' or ')} px tall, as the charge goes`);
    for (const e of page.errors) fail(`panels, ${lang}: ${e}`);
    console.log(`${('the panels, in ' + lang).padEnd(64)} ${r.rows[0]} rows of ${r.tall[0]} px, still while the charge falls below c/n`);
  } finally {
    await page.close();
  }
}

// The circle's button, pressed again, turns the charge round: it slows, stops and goes
// back the other way, on its circle and never faster than its slider says.  The arrow
// on the button, its name for a screen reader and the address say which way.
{
  const page = await open('/emrad/?preset=circular&beta=0.8&radius=1.5&rate=6');
  const state = `(() => {
    const { sim } = window.emrad, h = sim.hist, o = h.slotOf(h.n - 1) * 6, b = h.buf;
    const button = document.querySelector('#presets [data-preset="circular"]'), r = button.getBoundingClientRect();
    return { spin: b[o] * b[o + 3] - b[o + 1] * b[o + 2], r: Math.hypot(b[o], b[o + 1]), fastest: h.maxSpeed(),
      cw: button.querySelector('.turn').classList.contains('cw'), arrow: button.querySelector('.turn').getBoundingClientRect().width,
      name: button.getAttribute('aria-label'), text: button.textContent.trim(), address: location.search,
      at: [r.left + r.width / 2, r.top + r.height / 2], t: sim.t };
  })()`;
  try {
    await page.wait(600);
    const a = await page.eval(state);
    if (!(a.spin > 1.19 && !a.cw && !a.address.includes('dir='))) fail(`the circle: at first it goes ${a.spin > 0 ? 'anti' : ''}clockwise, the arrow says ${a.cw ? '' : 'anti'}clockwise (${a.address})`);
    if (!(a.arrow > 8) || a.text !== 'Circle' || !/anticlockwise/.test(a.name)) fail(`the circle: its button reads "${a.text}", is named "${a.name}", and its arrow is ${a.arrow} px wide`);
    await page.click(a.at);
    await page.wait(1500);
    const b = await page.eval(state);
    if (!(b.t - a.t > 4)) fail(`the circle: the clock is not running (${b.t - a.t} units in a second and a half)`);
    if (!(Math.abs(b.spin + 1.2) < 1e-3 && b.cw && b.address.includes('dir=cw') && /, clockwise/.test(b.name))) fail(`the circle: pressed again, spin ${b.spin}, arrow ${b.cw ? '' : 'anti'}clockwise, "${b.name}", ${b.address}`);
    if (!(Math.abs(b.r - 1.5) < 1e-9 && b.fastest <= 0.8 + 1e-9)) fail(`the circle: turning, it is ${b.r} from the middle and has gone as fast as ${b.fastest}`);
    await page.click(a.at);
    await page.wait(1500);
    const c = await page.eval(state);
    if (!(Math.abs(c.spin - 1.2) < 1e-3 && !c.cw && !c.address.includes('dir='))) fail(`the circle: pressed a third time, spin ${c.spin} (${c.address})`);
    for (const e of page.errors) fail(`the circle: ${e}`);
    console.log(`${'the circle, turned round and back'.padEnd(64)} spin ${a.spin.toFixed(2)}, ${b.spin.toFixed(2)}, ${c.spin.toFixed(2)}`);
  } finally {
    await page.close();
  }
  // And a link that says clockwise begins clockwise.
  const linked = await open('/emrad/?preset=circular&dir=cw');
  try {
    await linked.wait(500);
    const d = await linked.eval(state);
    if (!(d.spin < 0 && d.cw)) fail(`the circle: a link with dir=cw goes ${d.spin < 0 ? '' : 'anti'}clockwise`);
  } finally {
    await linked.close();
  }
}

// "Start again" puts every setting back to what choosing the motion afresh gives, and
// leaves the screen as the reader arranged it: the view, the pond and the probe stay out.
{
  const state = `(() => {
    const { sim, probe } = window.emrad, h = sim.hist, o = h.slotOf(h.n - 1) * 6, b = h.buf;
    const slider = (id) => Number(document.getElementById(id).value);
    return { params: { ...sim.params[sim.preset] }, dir: sim.dir, particle: sim.particle, n: sim.n, show: { ...sim.show },
      rate: sim.rate, paused: sim.paused, water: [sim.water.on, sim.water.depth, sim.water.square], probe: [sim.probeOn, probe.x, probe.y],
      full: sim.full, units: sim.units, fastest: h.maxSpeed(), spin: b[o] * b[o + 3] - b[o + 1] * b[o + 2], t: sim.t,
      sliders: { beta: slider('param-beta'), medium: slider('medium'), rate: slider('rate') },
      pressed: document.querySelector('#particle button[aria-pressed="true"]').dataset.particle,
      cw: document.querySelector('#presets .turn').classList.contains('cw'), address: location.search };
  })()`;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const page = await open('/emrad/?preset=circular&beta=0.8&radius=2&dir=cw&particle=electron&n=1.33&fronts=1&map=b&gain=0.5&arrows=1&grid=0&count=40&rate=6&paused=1&water=1&depth=30&square=10&view=full&units=gauss&probe=-2,1');
  try {
    await page.wait(700);
    const a = await page.eval(state);
    if (!(a.params.beta === 0.8 && a.dir === -1 && a.particle === 'electron' && a.n === 1.33 && a.paused && a.water[1] === 30)) fail(`start again: the address was not taken up: ${JSON.stringify(a)}`);
    await page.eval(`document.getElementById('reset').click()`);
    await page.wait(900);
    const r = await page.eval(state);
    if (!same(r.params, { beta: 0.5, radius: 1 })) fail(`start again: the sliders are at ${JSON.stringify(r.params)}`);
    if (!(r.dir === 1 && !r.cw && r.spin > 0)) fail(`start again: the charge goes ${r.spin > 0 ? 'anti' : ''}clockwise, the arrow says ${r.cw ? '' : 'anti'}clockwise`);
    if (!(r.particle === 'proton' && r.pressed === 'proton')) fail(`start again: the particle is ${r.particle}, the panel says ${r.pressed}`);
    if (r.n !== 1) fail(`start again: the medium is still n = ${r.n}`);
    if (!same(r.show, { lines: true, count: 24, map: 'rad', gain: 0, arrows: false, fronts: false, grid: true, follow: false })) fail(`start again: what is drawn is ${JSON.stringify(r.show)}`);
    // (it was stopped, and is stopped still, at the beginning: the clock is left as it is found)
    if (!(r.rate === 3 && r.paused && r.t === 0)) fail(`start again: rate ${r.rate}, paused ${r.paused}, the clock at ${r.t} from ${a.t}`);
    if (!same(r.sliders, { beta: 0.5, medium: 1, rate: 3 })) fail(`start again: the page's sliders stand at ${JSON.stringify(r.sliders)}`);
    if (!(Math.abs(r.fastest - 0.5) < 1e-12)) fail(`start again: the history still holds a speed of ${r.fastest}`);
    if (!same(r.water, [true, 0.5, 2])) fail(`start again: the pond is ${JSON.stringify(r.water)} (on, depth, square)`);
    if (!same(r.probe, [true, 4, 2.5])) fail(`start again: the probe is ${JSON.stringify(r.probe)} (out, x, y)`);
    if (!(r.full && r.units === 'gauss')) fail(`start again: the view or the units were changed (${r.full}, ${r.units})`);
    for (const gone of ['dir=', 'particle=', 'n=', 'fronts=', 'map=', 'gain=', 'arrows=', 'grid=', 'count=', 'rate=', 'depth=', 'square=']) {
      if (r.address.includes('&' + gone)) fail(`start again: the address still says ${gone} (${r.address})`);
    }
    if (!r.address.includes('water=1') || !r.address.includes('beta=0.5')) fail(`start again: the address is ${r.address}`);
    for (const e of page.errors) fail(`start again: ${e}`);
    console.log(`${'start again, on a circle'.padEnd(64)} ${r.address}`);
  } finally {
    await page.close();
  }
  // A motion that brings its own medium and its own things to see gets those back.
  const own = await open('/emrad/?preset=cherenkov&beta=0.3&n=1&fronts=0&map=e&particle=electron');
  try {
    await own.wait(600);
    await own.eval(`document.getElementById('reset').click()`);
    await own.wait(600);
    const r = await own.eval(`(() => { const { sim } = window.emrad; return { beta: sim.params.cherenkov.beta, n: sim.n, fronts: sim.show.fronts, map: sim.show.map, follow: sim.show.follow, particle: sim.particle, exact: sim.exact }; })()`);
    if (!same(r, { beta: 0.95, n: 1.33, fronts: true, map: 'b', follow: true, particle: 'proton', exact: false })) fail(`start again, Vavilov–Cherenkov: ${JSON.stringify(r)}`);
    for (const e of own.errors) fail(`start again, Vavilov–Cherenkov: ${e}`);
  } finally {
    await own.close();
  }
}

// A number's name explains itself under the pointer, in a card under the name; the
// switch beneath the numbers turns that off, and the choice is kept.  And the probe's
// plot has a grid, whose step is told beside it.
for (const lang of ['en', 'ru']) {
  const page = await open(`/emrad/?preset=uniform&beta=0.9&n=1.33&view=full&probe=3,2&lang=${lang}`, { width: 1440, height: 900 });
  try {
    await page.wait(700);
    const where = (q) => page.eval(`(() => { const r = document.querySelector('${q}').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()`);
    const card = () => page.eval(`(() => { const c = document.getElementById('tip'), r = c.getBoundingClientRect(); return { up: !c.hidden, head: c.querySelector('strong').textContent, text: c.querySelector('span').textContent, box: [r.left, r.top, r.right, r.bottom], described: document.querySelectorAll('[aria-describedby="tip"]').length }; })()`);
    const name = await where('[data-tip="tip.threshold"]');
    const onName = [name[0] + 20, (name[1] + name[3]) / 2];
    const told = await page.eval(`(() => { const dt = document.querySelector('[data-tip="tip.threshold"]'); return { name: dt.textContent, native: dt.title, help: getComputedStyle(dt).cursor, how: document.getElementById('tips-label').dataset.i18n }; })()`);
    if (told.how !== 'tips.hover') fail(`explanations, ${lang}: with no finger about, the switch is labelled ${told.how}`);

    await page.move(onName, 0, 0);
    await page.wait(150);
    if ((await card()).up) fail(`explanations, ${lang}: the card comes before the pointer has rested`);
    await page.wait(700);
    let c = await card();
    if (!c.up) fail(`explanations, ${lang}: no card under a name the pointer rests on`);
    if (c.head !== told.name) fail(`explanations, ${lang}: the card is headed "${c.head}", not "${told.name}"`);
    if (!/485/.test(c.text) || c.text.length < 100) fail(`explanations, ${lang}: the card does not explain: "${c.text}"`);
    if (lang === 'ru' && !/[а-яё]/i.test(c.text)) fail('explanations, ru: the card is not in Russian');
    if (!(c.box[1] >= name[3] && c.box[0] >= 0 && c.box[2] <= 1440 && c.box[3] <= 900)) fail(`explanations, ${lang}: the card is at ${c.box}, not under the name at ${name}`);
    if (c.described !== 1) fail(`explanations, ${lang}: ${c.described} elements say the card describes them`);
    if (told.native) fail(`explanations, ${lang}: the name has the browser's tooltip as well`);
    if (told.help !== 'help') fail(`explanations, ${lang}: the pointer over a name is "${told.help}"`);

    await page.move([720, 450], 0, 0);
    await page.wait(100);
    if ((await card()).up) fail(`explanations, ${lang}: the card stays when the pointer has left`);

    // Switched off: nothing comes, and the choice is kept for the next visit.
    const box = await where('#show-tips');
    await page.click([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]);
    await page.move(onName, 0, 0);
    await page.wait(900);
    const off = await page.eval(`({ up: !document.getElementById('tip').hidden, kept: JSON.parse(localStorage.getItem('emrad')).tips, native: document.querySelector('[data-tip="tip.threshold"]').title, cursor: getComputedStyle(document.querySelector('[data-tip="tip.threshold"]')).cursor })`);
    if (off.up) fail(`explanations, ${lang}: switched off, and the card still comes`);
    if (off.kept !== false) fail(`explanations, ${lang}: the choice is not kept (${off.kept})`);
    if (off.native) fail(`explanations, ${lang}: switched off, a name that fits gets the browser's tooltip`);
    if (off.cursor === 'help') fail(`explanations, ${lang}: switched off, the pointer still promises help`);

    // On again; and under a finger a tap brings the card and another takes it away.
    await page.move([720, 450], 0, 0);
    await page.eval(`window.emrad.act.tips(true)`);
    const tap = `(() => { const dt = document.querySelector('[data-tip="tip.gamma"]'); dt.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })); dt.click(); return !document.getElementById('tip').hidden; })()`;
    if (!(await page.eval(tap))) fail(`explanations, ${lang}: a tap on a name brings no card`);
    if (await page.eval(tap)) fail(`explanations, ${lang}: a second tap does not take the card away`);

    // The probe's plot: a dozen upright lines, a step that is 1, 2 or 5, and both steps said.
    const plot = await page.eval(`(() => {
      const { probe } = window.emrad, cv = document.getElementById('trace'), k = cv.width / 250;
      const row = cv.getContext('2d').getImageData(0, Math.floor(117 * k), cv.width, 1).data;
      let lines = 0;
      for (let x = 1; x < cv.width; x++) if (row[4 * x + 3] > 0 && row[4 * x - 1] === 0) lines++;
      const digit = probe.division / 10 ** Math.floor(Math.log10(probe.division) + 1e-9);
      const said = (key) => document.querySelector('[data-i18n="probe.' + key + '"]').nextElementSibling.textContent;
      return { lines, digit: Math.round(digit * 1e6) / 1e6, dt: said('dt'), df: said('df') };
    })()`);
    if (!(plot.lines >= 11 && plot.lines <= 14)) fail(`the probe's plot, ${lang}: ${plot.lines} upright lines where twelve or so are expected`);
    if (![1, 2, 5].includes(plot.digit)) fail(`the probe's plot, ${lang}: a division is ${plot.digit} times a power of ten`);
    if (!/\d/.test(plot.dt) || !/^[125]0{0,2} /.test(plot.df)) fail(`the probe's plot, ${lang}: its steps are said as "${plot.dt}" and "${plot.df}"`);
    for (const e of page.errors) fail(`explanations, ${lang}: ${e}`);
    console.log(`${('explanations and the probe\'s grid, in ' + lang).padEnd(64)} "${c.head}"; one division ${plot.dt} by ${plot.df}`);
  } finally {
    await page.close();
  }
}

// The particle and the sign of the charge are one choice, said in two places: they must
// agree whichever is used, and the particle must show in the numbers its mass is in.
{
  const state = `(() => {
    const { sim } = window.emrad;
    const row = (key) => document.querySelector('dt[data-i18n="readout.' + key + '"]').nextElementSibling.textContent;
    const pressed = [...document.querySelectorAll('#particle button[aria-pressed="true"]')].map((b) => b.dataset.particle);
    return { particle: sim.particle, sign: sim.sign, pressed: pressed.join(),
      plusMinus: Number(document.querySelector('#sign button[aria-pressed="true"]').dataset.sign),
      energy: row('energy'), momentum: row('momentum'), force: row('force'), threshold: row('threshold'), power: row('power'),
      address: location.search };
  })()`;
  const page = await open('/emrad/?preset=circular&view=full&n=1.33');
  const agree = (r, particle, sign, when) => {
    if (r.particle !== particle || r.sign !== sign || r.pressed !== particle || r.plusMinus !== sign) {
      fail(`particle: ${when}, it is ${r.particle} with sign ${r.sign}; the panel says ${r.pressed}, the switch ${r.plusMinus}`);
    }
  };
  try {
    await page.wait(600);
    const proton = await page.eval(state);
    agree(proton, 'proton', 1, 'at first');
    await page.eval(`document.querySelector('#particle button[data-particle="electron"]').click()`);
    const electron = await page.eval(state);
    agree(electron, 'electron', -1, 'after choosing the electron');
    for (const key of ['energy', 'momentum', 'force', 'threshold']) {
      if (electron[key] === proton[key]) fail(`particle: the ${key} of an electron and of a proton read the same, ${proton[key]}`);
    }
    if (electron.power !== proton.power) fail(`particle: the radiated power depends on the particle (${proton.power}, ${electron.power})`);
    await page.eval(`document.querySelector('#sign button[data-sign="1"]').click()`);
    await page.wait(500);
    const positron = await page.eval(state);
    agree(positron, 'positron', 1, 'after turning the sign');
    if (positron.energy !== electron.energy) fail('particle: a positron and an electron differ in energy');
    if (!positron.address.includes('particle=positron')) fail(`particle: the address does not name it (${positron.address})`);
    for (const e of page.errors) fail(`particle: ${e}`);
  } finally {
    await page.close();
  }
  // What a motion brings, and what an older link asks for.
  for (const [query, particle, sign] of [['preset=atom', 'electron', -1], ['sign=-1', 'antiproton', -1], ['particle=positron&sign=-1', 'electron', -1]]) {
    const page = await open(`/emrad/?${query}&view=full`);
    try {
      await page.wait(400);
      agree(await page.eval(state), particle, sign, `with ?${query}`);
    } finally {
      await page.close();
    }
  }
  console.log(`${'the particle and the sign of the charge'.padEnd(64)} agree, and the mass is in the numbers`);
}

// The two themes: light unless the reader chose dark; the choice is kept; and what the
// canvases take for the page's colour is the page's colour.
for (const path of ['/emrad/?preset=harmonic&panel=0', '/']) {
  const page = await open(path);
  const look = `(async () => {
    const { PALETTE } = await import('/emrad/js/render/palette.js');
    const theme = document.documentElement.dataset.theme;
    const page = getComputedStyle(document.body).backgroundColor.match(/[\\d.]+/g).slice(0, 3).map(Number);
    const back = PALETTE[theme].back.map((x) => Math.round(255 * x));
    return { theme, page, back, drawn: window.emrad ? window.emrad.sim.theme : theme, kept: localStorage.getItem('theme'),
      pressed: document.querySelector('#theme button[aria-pressed="true"]').dataset.theme,
      named: [...document.querySelectorAll('#theme button')].every((b) => b.title && b.getAttribute('aria-label')) };
  })()`;
  const judge = (r, want, when) => {
    if (r.theme !== want || r.drawn !== want || r.pressed !== want) fail(`${path}: ${when}, the theme is ${r.theme}, drawn ${r.drawn}, the switch says ${r.pressed}`);
    if (r.page.join() !== r.back.join()) fail(`${path}: ${when}, the page is rgb(${r.page}) and the canvases take it for rgb(${r.back})`);
    if (!r.named) fail(`${path}: the theme switch has a button without a name`);
  };
  try {
    await page.wait(500);
    const first = await page.eval(look);
    judge(first, 'light', 'at first');
    if (first.kept !== null) fail(`${path}: a theme was stored before any was chosen`);
    await page.eval(`document.querySelector('#theme button[data-theme="dark"]').click()`);
    await page.wait(300);
    judge(await page.eval(look), 'dark', 'after the switch');
    await page.eval(`location.reload()`);
    await page.wait(900);
    const again = await page.eval(look);
    judge(again, 'dark', 'after loading again');
    if (again.kept !== 'dark') fail(`${path}: the choice of theme was not kept`);
    for (const e of page.errors) fail(`${path}: ${e}`);
    console.log(`${('the themes of ' + path).padEnd(64)} light, then dark, and dark is kept`);
  } finally {
    await page.close();
  }
}

console.log(failed ? `\n${failed} failure(s)` : '\nall good');
process.exit(failed ? 1 : 0);
