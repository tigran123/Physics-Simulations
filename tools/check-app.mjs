#!/usr/bin/env node
// The site as an app, in a real browser: the service worker (sw.js) keeps a copy of the
// site as a deploy would leave it and opens every page from it with the server gone;
// takes a new deploy at the next page opened, or when a page already open is come back
// to, and leaves its copy alone when a deploy is caught half way; and the home page says
// which build is kept, whether the site is in reach, and offers to install.  Needs an installed Chrome, and rsync, which says
// what the site is (tools/build-list.mjs).
//
//     node tools/check-app.mjs               # or, after the simulators' own: npm run check
//
// The checkout is served as it is, with a list of it made here: a hook on the server
// (shot.mjs serve) answers /build.json, puts other bytes in a file's place for a deploy,
// and drops every connection for a server that is not there.

import { readFile } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, open } from './shot.mjs';
import { siteFiles, buildList } from './build-list.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const fail = (what) => { failed++; console.log('  FAIL  ' + what); };
const say = (what, how) => console.log(`${what.padEnd(64)} ${how}`);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Waits until an expression is true in the page, looking five times a second; false if it never was. */
const until = async (page, expr, ms = 30000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms;) {
    // A page that is opening itself again has, for a moment, nowhere to ask.
    if (await page.eval(expr).catch(() => false)) return true;
    await page.wait(200);
  }
  return false;
};
/** What a page logged since it was last asked. */
const logged = (page, where) => { for (const e of page.errors.splice(0)) fail(`${where}: ${e}`); };

// ------------------------------------------------------------------- the server

const paths = await siteFiles();
const site = {
  list: null,            // what /build.json says; null, the server has none
  over: new Map(),       // path → bytes: a file as a deploy has changed it
  down: false,           // no server at all
  slow: 0,               // ms the list takes to come
  asked: [],             // every path asked for
};
const bytes = (path) => site.over.get(path) || readFile(join(ROOT, path));
const listed = (rev) => buildList({ rev, paths, read: bytes });
const server = await serve(0, async (path) => {
  site.asked.push(path);
  if (site.down) return false;
  if (path === 'build.json') {
    if (site.slow) await sleep(site.slow);
    return site.down ? false : site.list ? { body: Buffer.from(JSON.stringify(site.list)) } : null;
  }
  return site.over.has(path) ? { body: site.over.get(path) } : undefined;
});
/** The home page as another deploy would have it: marked, so that the page can say which it is. */
const home = async (mark) => Buffer.from((await readFile(join(ROOT, 'index.html'), 'utf8')).replace('<main class="home">', `<main class="home" data-check="${mark}">`));

// What the pages are asked.
const NET = `document.documentElement.dataset.net`;
const NAME = `document.getElementById('net').getAttribute('aria-label')`;
// The address under the title, as it is drawn, and whether the disc is on its line.
const HOST = `(() => { const h = document.querySelector('.home .host'), d = document.getElementById('net').getBoundingClientRect(), b = h.getBoundingClientRect();
  return { says: JSON.parse(getComputedStyle(h, '::before').content), is: location.host, beside: d.width > 0 && d.top >= b.top && d.bottom <= b.bottom && b.height < 40 }; })()`;
const KEPT = `(() => { const v = document.getElementById('version'); return v.hidden ? '' : v.textContent; })()`;
const MARK = `(document.querySelector('main').dataset.check || '')`;
const CACHES = `caches.keys().then((names) => names.sort())`;
const LINE = `(() => { const b = document.querySelector('.appban'); return { on: b.offsetHeight > 0, mark: document.documentElement.dataset.install || '', kept: localStorage.getItem('install'), text: b.querySelector('.abt').textContent, go: b.querySelector('.abgo').offsetHeight > 0 }; })()`;
// The browser's offer to install, made here: counted when its dialog is asked for, and answered by window.choose().
const OFFER = `((outcome) => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.prompted = 0;
  e.prompt = () => { window.prompted++; return Promise.resolve(); };
  e.userChoice = new Promise((ok) => { window.choose = () => ok({ outcome }); });
  window.dispatchEvent(e); return e.defaultPrevented; })`;
const date = (list) => list.made.slice(0, 10);
// The app come back to, as a page hears of it.
const BACK = `document.dispatchEvent(new Event('visibilitychange'))`;
const SOON = 10000;                    // shared/app.js: how long after it is shown a page takes a new build

// ---------------------------------------------- one browser, from its first visit on

site.list = await listed('first');
const first = site.list;
let page = await open('/', { server });
try {
  // 1. The first visit: the worker installs, takes the page over and makes its copy.
  {
    const whole = await until(page, `${KEPT} !== ''`);
    const kept = await page.eval(KEPT), names = await page.eval(CACHES);
    const n = await page.eval(`caches.open('site-${first.build}').then((c) => c.keys()).then((k) => k.length)`);
    if (!whole || kept !== `first · ${date(first)}`) fail(`the first visit: the footer says "${kept}"`);
    if (names.join() !== `site,site-${first.build}`) fail(`the first visit: the caches are ${names}`);
    if (n !== paths.length + 1) fail(`the first visit: the copy holds ${n} entries for ${paths.length} files and their list`);
    if (await page.eval(NET) !== 'on' || await page.eval(NAME) !== 'Online') fail(`the first visit: the disc is ${await page.eval(NET)}, "${await page.eval(NAME)}"`);
    const host = await page.eval(HOST);
    if (host.says !== host.is || !host.beside) fail(`the first visit: the address under the title is ${JSON.stringify(host)}`);
    logged(page, 'the first visit');
    say('the first visit', `a copy of ${paths.length} files, build ${first.build}; the footer: ${kept}`);
  }

  // 7 (here, where a worker has the page). Chrome's own word on the manifest.
  {
    const m = await page.send('Page.getAppManifest');
    const { installabilityErrors: no } = await page.send('Page.getInstallabilityErrors');
    const data = m.data ? JSON.parse(m.data) : {};
    if (!m.url.endsWith('/manifest.json') || m.errors.length) fail(`the manifest: ${m.url}, ${JSON.stringify(m.errors)}`);
    if (no.length) fail(`Chrome would not install the site: ${JSON.stringify(no)}`);
    if (data.display !== 'standalone') fail(`the manifest's display is ${data.display}`);
    say('the manifest', `${data.name}, ${data.display}, ${data.icons.length} icons; Chrome has nothing against installing it`);
  }

  // 2. No server.  Every page opens from the copy, and the home page says so.
  {
    site.down = true;
    await page.goto('/');
    const off = await until(page, `${NET} === 'off'`, 8000);
    const cards = await page.eval(`[...document.querySelectorAll('#cards .card img')].map((i) => i.naturalWidth)`);
    if (!off || await page.eval(NAME) !== 'Offline') fail(`no server: the home page's disc is ${await page.eval(NET)}, "${await page.eval(NAME)}"`);
    if (cards.length !== 2 || !cards.every((w) => w > 0)) fail(`no server: the cards' pictures are ${cards} wide`);
    if (await page.eval(KEPT) !== `first · ${date(first)}`) fail(`no server: the footer says "${await page.eval(KEPT)}"`);
    logged(page, 'no server, the home page');

    await page.goto('/emrad/?preset=circular');
    if (!await until(page, `!!window.emrad && window.emrad.sim.hist.n > 30`, 20000)) fail('no server: the field simulator does not run');
    logged(page, 'no server, /emrad/');

    await page.goto('/wigner/?scene=harmonic');
    const W = 'window.wigner';
    if (!await until(page, `!!${W} && ${W}.sim.shown >= 10 && ${W}.sim.panes.every((v) => v.picture && v.runner.threaded)`, 30000)) fail('no server: phase space does not run in its workers');
    logged(page, 'no server, /wigner/');

    await page.goto('/emrad');                               // a folder without its stroke
    const at = await page.eval(`location.pathname`);
    if (at !== '/emrad/' || !await until(page, `!!window.emrad`, 20000)) fail(`no server: /emrad opened ${at}`);
    logged(page, 'no server, /emrad');

    await page.goto('/?lang=ru');
    await until(page, `${NET} === 'off'`, 8000);
    const ru = await page.eval(NAME);
    if (ru !== 'Не в сети') fail(`no server: the disc in Russian is "${ru}"`);
    // And the server back: told by the browser that the network is, the page asks, with no reload.
    await page.eval(`window.same = true`);
    site.down = false;
    await page.eval(`window.dispatchEvent(new Event('online'))`);
    const on = await until(page, `${NET} === 'on'`, 8000);
    if (!on || await page.eval(NAME) !== 'В сети' || !await page.eval(`window.same === true`)) fail(`the server back: the disc is ${await page.eval(NET)}, "${await page.eval(NAME)}"`);
    logged(page, 'the server back');
    say('no server', 'the home page, both simulators and /emrad from the copy; the ring, then the disc again');
  }

  // 3. A deploy: one file changed.  The next page opened is the new one, and of the rest nothing is fetched again.
  let second;
  {
    site.over.set('index.html', await home('second'));
    second = site.list = await listed('second');
    site.asked.length = 0;
    await page.goto('/');
    const mark = await page.eval(MARK);                      // at once: the page waited for it
    await until(page, `${KEPT}.startsWith('second')`, 8000);
    const names = await page.eval(CACHES), asked = [...new Set(site.asked)].sort();
    if (mark !== 'second') fail(`a deploy: the page opened is "${mark || 'the old one'}"`);
    if (await page.eval(KEPT) !== `second · ${date(second)}`) fail(`a deploy: the footer says "${await page.eval(KEPT)}"`);
    if (names.join() !== `site,site-${second.build}`) fail(`a deploy: the caches are ${names}`);
    if (asked.join() !== 'build.json,index.html') fail(`a deploy: the server was asked for ${asked}`);
    logged(page, 'a deploy');
    say('a deploy of one file', `opened at once, build ${second.build}; fetched: ${asked.join(', ')}`);
  }

  // 4. A deploy caught half way: the list is the new one's and the file is not yet.  The copy stays, whole.
  {
    const third = await home('third');
    site.over.set('index.html', third);
    const list = await listed('third');
    site.over.set('index.html', await home('second'));
    site.list = list;
    await page.goto('/');
    const mark = await page.eval(MARK);
    await until(page, `${KEPT} !== ''`, 8000);
    if (mark !== 'second' || await page.eval(KEPT) !== `second · ${date(second)}`) fail(`half a deploy: the page is "${mark}", the footer "${await page.eval(KEPT)}"`);
    if (await page.eval(NET) !== 'on') fail('half a deploy: the disc says offline');
    logged(page, 'half a deploy');
    // And the rest of it arrives.
    site.over.set('index.html', third);
    await page.goto('/');
    const then = await page.eval(MARK), names = await page.eval(CACHES);
    if (then !== 'third' || names.join() !== `site,site-${list.build}`) fail(`the deploy ended: the page is "${then}", the caches ${names}`);
    logged(page, 'the deploy ended');
    say('a deploy caught half way', 'the copy before it stays and answers; the new one once it is all there');
  }

  // 5. A server that does not answer: the copy does, after the worker's wait, and the next page does not wait again.
  {
    site.slow = 6000;
    let t0 = Date.now();
    await page.goto('/');
    const waited = Date.now() - t0, mark = await page.eval(MARK);
    t0 = Date.now();
    await page.goto('/emrad/');
    const again = Date.now() - t0;
    site.slow = 0;
    if (mark !== 'third' || waited < 3500 || waited > 5600) fail(`a slow server: "${mark}" after ${waited} ms`);
    if (again > 2500) fail(`a slow server: the next page took ${again} ms`);
    logged(page, 'a slow server');
    await sleep(6500);                                       // the asking still under way ends
    await page.goto('/');
    await page.goto('/');
    say('a server that takes 6 s over its list', `the copy after ${waited} ms, the next page after ${again} ms`);
  }

  // 6. A deploy while a page is open.  An app is come back to, not opened: the page asks, and opens itself again.
  {
    await until(page, `${KEPT}.startsWith('third')`, 8000);
    await page.eval(`window.same = true`);
    site.over.set('index.html', await home('fourth'));
    site.list = await listed('fourth');
    let t0 = Date.now();
    await page.eval(BACK);
    const took = await until(page, `${MARK} === 'fourth' && document.readyState === 'complete'`, 10000), ms = Date.now() - t0;
    if (!took || await page.eval(`window.same === true`)) fail(`come back to after a deploy: the home page is "${await page.eval(MARK)}"`);
    logged(page, 'come back to, the home page');

    // A simulator too, and as it was set.
    await page.goto('/emrad/?preset=circular&beta=0.5');
    await until(page, `!!window.emrad && window.emrad.sim.hist.n > 30`, 20000);
    await page.eval(`window.same = true`);
    site.over.set('index.html', await home('fifth'));
    const fifth = site.list = await listed('fifth');
    await page.eval(BACK);
    const again = await until(page, `window.same !== true && !!window.emrad && document.readyState === 'complete'`, 10000);
    const where = await page.eval(`location.pathname + location.search`), names = await page.eval(CACHES);
    if (!again || !where.startsWith('/emrad/') || !where.includes('preset=circular') || !where.includes('beta=0.5')) fail(`come back to after a deploy: the simulator ${again ? 'opened again at ' + where : 'stayed as it was'}`);
    if (names.join() !== `site,site-${fifth.build}`) fail(`come back to after a deploy: the caches are ${names}`);
    logged(page, 'come back to, a simulator');

    // But not under a reader's hands: a page shown a while ago hears of the build, and stays, until it is shown again.
    await page.goto('/');
    await until(page, `${KEPT}.startsWith('fifth')`, 8000);
    await page.wait(SOON + 500);
    await page.eval(`window.same = true`);
    site.over.set('index.html', await home('sixth'));
    site.list = await listed('sixth');
    await page.eval(`window.dispatchEvent(new Event('online'))`);      // the browser's word, which has the server asked
    const heard = await until(page, `${KEPT}.startsWith('sixth')`, 8000);
    await page.wait(600);
    const stayed = await page.eval(`window.same === true`) && await page.eval(MARK) === 'fifth';
    await page.eval(BACK);
    const then = await until(page, `${MARK} === 'sixth' && document.readyState === 'complete'`, 10000);
    if (!heard || !stayed) fail(`a deploy under a reader's hands: ${heard ? 'the page opened itself again' : 'the build was not fetched'}`);
    if (!then) fail('a deploy under a reader\'s hands: shown again, the page did not take it');
    logged(page, 'a deploy under a reader\'s hands');
    say('a deploy while a page is open', `come back to, the page is the new one in ${ms} ms; a simulator as it was set; not while in use`);
  }
} finally {
  await page.close();
}

// ------------------------------------------- a server with no list: nothing is kept

site.list = null;
site.over.clear();
page = await open('/', { server });
try {
  await until(page, `!!navigator.serviceWorker.controller`, 8000);
  await page.wait(1200);
  const names = await page.eval(CACHES), kept = await page.eval(KEPT), net = await page.eval(NET);
  if (names.length) fail(`no list: the caches are ${names}`);
  if (kept !== '' || net !== 'on') fail(`no list: the footer says "${kept}", the disc ${net}`);
  site.asked.length = 0;
  await page.goto('/emrad/?preset=harmonic');
  await until(page, `!!window.emrad && window.emrad.sim.hist.n > 30`, 20000);
  if (!site.asked.includes('emrad/js/main.js')) fail('no list: a page was not the server\'s');
  logged(page, 'no list');
  say('a server with no list', 'a worker, no cache, every file the server\'s');
} finally {
  await page.close();
}

// --------------------------------------------------------- the offer to install

// What the early script made of it, before any offer could come.
const EARLY = `document.addEventListener('DOMContentLoaded', () => { window.early = document.documentElement.dataset.install || ''; });`;
// The installed app, as far as a page can tell: Chrome's emulation of media does not reach display-mode.
const APP = `{ const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes('display-mode: standalone') ? { matches: true, media: q } : mm(q)); }`;
const SILENT = `window.addEventListener('beforeinstallprompt', (e) => { if (!e.prompt || !('userChoice' in e) || e.isTrusted) e.stopImmediatePropagation(); }, true);`;

page = await open('/', { server });
try {
  // Chrome itself may offer, here too, once a page has loaded: let it, so that the
  // offer made below is the last one, and the one the button has.
  await until(page, `${LINE}.on`, 4000);
  if (!await page.eval(`${OFFER}('dismissed')`)) fail('the offer: the page let the browser show its own');
  let l = await page.eval(LINE);
  if (!l.on || l.mark !== '1' || l.kept !== 'offered' || !l.text.startsWith('Install as an app')) fail(`the offer: the line is ${JSON.stringify(l)}`);
  await page.eval(`document.querySelector('.abgo').click()`);
  const asked = await page.eval(`window.prompted`);
  await page.eval(`window.choose()`);
  await page.wait(100);
  l = await page.eval(LINE);
  if (asked !== 1 || l.on || l.kept !== null) fail(`Install: the dialog asked for ${asked} time(s), then the line ${JSON.stringify(l)}`);

  // Shown before the page is drawn, where it was shown on the last one.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: EARLY });
  await page.eval(`localStorage.setItem('install', 'offered')`);
  await page.goto('/?lang=ru');
  const early = await page.eval(`window.early`);
  if (early !== '1') fail(`the offer, kept: the early script made of it "${early}"`);
  await until(page, `${LINE}.on`, 4000);
  await page.eval(`${OFFER}('accepted')`);
  l = await page.eval(LINE);
  if (!l.text.startsWith('Установите')) fail(`the offer in Russian: "${l.text}"`);
  // Its cross: gone, for good, whatever the browser offers after.
  await page.eval(`document.querySelector('.abno').click()`);
  await page.goto('/');
  await page.wait(1500);
  await page.eval(`${OFFER}('accepted')`);
  l = await page.eval(LINE);
  if (l.on || l.kept !== 'no' || await page.eval(`window.early`) !== '') fail(`the cross: the line is ${JSON.stringify(l)}`);

  // In the installed app, never.
  await page.eval(`localStorage.setItem('install', 'offered')`);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: APP });
  await page.goto('/');
  await page.wait(1500);
  await page.eval(`${OFFER}('accepted')`);
  l = await page.eval(LINE);
  if (l.on || await page.eval(`window.early`) !== '') fail(`in the app: the line is ${JSON.stringify(l)}, early "${await page.eval(`window.early`)}"`);
  logged(page, 'the offer to install');
  say('the offer to install', 'shown when the browser offers, and before the page is drawn after; its button, its cross; never in the app');
} finally {
  await page.close();
}

// An iPhone, which offers nothing: the line from the start, and its button says how.
page = await open('about:blank', { server, width: 390, height: 844, dpr: 3, touch: true });
try {
  await page.send('Emulation.setUserAgentOverride', {
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
  });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: EARLY + SILENT });      // and Chrome's own offer never heard
  await page.goto('/');
  await page.wait(800);
  let l = await page.eval(LINE);
  if (await page.eval(`window.early`) !== 'ios' || !l.on || !l.go) fail(`an iPhone: early "${await page.eval(`window.early`)}", the line ${JSON.stringify(l)}`);
  await page.eval(`document.querySelector('.abgo').click()`);
  l = await page.eval(LINE);
  if (!l.on || l.go || !l.text.includes('Add to Home Screen')) fail(`an iPhone, Install: the line is ${JSON.stringify(l)}`);
  const wide = await page.eval(`document.documentElement.scrollWidth`), host = await page.eval(HOST);
  if (wide > 390) fail(`an iPhone: the page is ${wide} px wide`);
  if (host.says !== host.is || !host.beside) fail(`an iPhone: the address under the title is ${JSON.stringify(host)}`);
  await page.wait(4300);                                     // the line stays: no offer was ever expected here
  l = await page.eval(LINE);
  if (!l.on) fail('an iPhone: the line went by itself');
  await page.eval(`document.querySelector('.abno').click()`);
  await page.goto('/');
  await page.wait(500);
  l = await page.eval(LINE);
  if (l.on || l.kept !== 'no') fail(`an iPhone, the cross: the line is ${JSON.stringify(l)}`);
  logged(page, 'an iPhone');
  say('an iPhone, which offers nothing', 'the line from the first paint; Install says how; the cross is for good');
} finally {
  await page.close();
}

server.close();
console.log(failed ? `\n${failed} failure(s)` : '\nall good');
process.exit(failed ? 1 : 0);
