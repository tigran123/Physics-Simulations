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
];
const TOLERANCE = 5e-3;      // of the field's size; a float's rounding stays well inside it

let failed = 0;
const fail = (what) => { failed++; console.log('  FAIL  ' + what); };

for (const [query, exact] of CASES) {
  const page = await open(`/emrad/?${query}&panel=0`);
  try {
    await page.wait(1500);
    const r = await page.eval(`(() => {
      const { sim } = window.emrad;
      const test = window.emrad.selftest();
      // how much of the lines' canvas has anything on it
      const c = document.getElementById('draw');
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let inked = 0;
      for (let i = 3; i < px.length; i += 4 * 97) if (px[i] > 0) inked++;
      return { test, inked, n: sim.hist.n, fastest: sim.hist.maxSpeed(), exact: sim.exact, t: sim.t };
    })()`);
    const notes = [];
    if (r.test.skipped) notes.push(`field map not compared: ${r.test.skipped}`);
    else if (!(r.test.worst < TOLERANCE)) fail(`${query}: the shader's field differs from the reference by ${r.test.worst} at ${r.test.worstAt}`);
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

// The home page.
{
  const page = await open('/?lang=ru');
  try {
    await page.wait(300);
    const cards = await page.eval(`document.querySelectorAll('.card a').length`);
    if (!(cards >= 1)) fail('home page: no simulator listed');
    for (const e of page.errors) fail(`home page: ${e}`);
    console.log(`${'the home page'.padEnd(64)} ${cards} simulator(s) listed`);
  } finally {
    await page.close();
  }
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
