// The site as an app that opens without a network: the service worker every page
// registers (shared/app.js).  It keeps a copy of the whole site, and answers the site's
// addresses from it.
//
// What the site is, the server says in /build.json: every file with its SHA-256, and a
// name for the lot (`build`).  deploy.sh makes that list (tools/build-list.mjs) and sends
// it last.  A server that has none, which is every server this checkout is served by
// while it is worked on, gets nothing kept and every request passed on untouched.
//
// A copy is one build, whole.  It is kept in the Cache API, a cache to a build, each file
// under its own address; a file is put there only once its bytes have the hash the list
// gives, and the list itself is put last, which is what makes the copy whole.  Then the
// one entry of META is pointed at it, and it is the site's copy.  So a deploy caught half
// way, or a connection lost, leaves the copy before as it was, and the next page tries
// again.  A new build fetches only the files that changed: the rest are carried over.
//
// Every page opened asks the server first (check).  A page with a copy to fall back on
// waits for that, up to WAIT: so online a new deploy is what opens, offline the asking
// fails at once and the copy answers, and on a network that neither answers nor fails
// the copy answers after WAIT, and the pages after it do not wait at all until the
// server has been quick again.  navigator.onLine is never looked at: Chrome can say
// offline with the network working.
//
// The copy in use changes only when a page is opened, never under one that is loading:
// a page and all it loads are of one build (unless another page is opened meanwhile,
// which a page that is drawn does not notice, having loaded all it needs).
//
// The pages may ask how things stand ({cmd: 'state'}), and are told when it changes:
// which build is kept, which is in use, and whether the server answered the last time it
// was asked.  That last is what "online" means on the home page (shared/app.js): the
// site in reach.  And a page that is come back to, which opens no page, asks, and opens
// itself again if the build kept is no longer the one it was opened from: so the copy
// still changes only when a page is opened, and a deploy still reaches an app that is
// never closed.
//
// A classic script with no imports: where it stands is the site's root, and its scope.
'use strict';

const ROOT = new URL('./', self.location.href).href;
const BASE = new URL(ROOT).pathname;
const LIST = ROOT + 'build.json';
const KEEP = 'site-';            // + a build's name: the cache its copy is kept in
const META = 'site';             // one entry, CURRENT: the name of the build that is the site's
const CURRENT = ROOT + 'current';
const WAIT = 4000;               // ms a page waits for the server's word before its copy answers
const GIVE_UP = 15000;           // ms the server has to send its list,
const GIVE_UP_FILE = 60000;      // and a file: a check is one at a time, and one that hung would be the last
const AT_ONCE = 6;               // files fetched at a time
const ANY = { ignoreVary: true };

let held;                        // the copy in use, {build, list, cache}; null, there is none; undefined, not read yet
let reading = null;
let wanted = null;               // the cache of the build the server last named, whole or not
let asking = null;               // the server being asked for its list
let checking = null;             // that, and the copy of it made whole
let reached = null;              // whether the server answered when last asked; null, never asked
let late = false;                // it took longer than WAIT

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const at = (path) => ROOT + path.split('/').map(encodeURIComponent).join('/');

function timed(ms) {
  const stop = new AbortController();
  setTimeout(() => stop.abort(), ms);
  return stop.signal;
}

async function sha256(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(sum, (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---- The copy ---------------------------------------------------------------------

/** The site's copy: the one META names, if it is there and whole. */
async function current() {
  try {
    if (!(await caches.has(META))) return null;          // and none is made by asking
    const named = await (await caches.open(META)).match(CURRENT);
    const build = named ? await named.text() : '';
    if (!build || !(await caches.has(KEEP + build))) return null;
    const cache = await caches.open(KEEP + build);
    const kept = await cache.match(LIST);
    const list = kept ? await kept.json() : null;
    return list && list.build === build ? { build, list, cache } : null;
  } catch (e) {
    return null;
  }
}

/** The copy in use: as it was when the last page was opened, read once by a worker just started. */
function copy() {
  if (held !== undefined) return Promise.resolve(held);
  if (!reading) {
    reading = current().then((c) => {
      if (held === undefined) held = c;
      reading = null;
      return held;
    });
  }
  return reading;
}

/** A page is being opened: the site's copy becomes the one in use, and the others go. */
async function use() {
  held = await current();
  const stay = [held && KEEP + held.build, wanted];
  try {
    for (const name of await caches.keys()) {
      if (name.startsWith(KEEP) && !stay.includes(name)) await caches.delete(name);
    }
  } catch (e) { /* they go when the next page is opened */ }
  return held;
}

/** What the copy has for an address: a response, or null where that is the network's to answer. */
async function answer(c, url) {
  let path;
  try { path = decodeURIComponent(url.pathname); } catch (e) { return null; }
  if (!path.startsWith(BASE)) return null;
  path = path.slice(BASE.length);
  if (path === '' || path.endsWith('/')) path += 'index.html';
  const has = (p) => Object.prototype.hasOwnProperty.call(c.list.files, p);
  if (has(path)) return (await c.cache.match(at(path), ANY)) || null;
  // A folder asked for without its stroke: as the server answers, or the page's own
  // addresses, which are written from where it stands, would lead elsewhere.
  if (has(path + '/index.html')) return Response.redirect(url.origin + url.pathname + '/' + url.search, 301);
  return null;
}

// ---- Asking the server ------------------------------------------------------------

/** Asks the server what the site is, and has a copy of it made if there is none: one at a time. */
function check() {
  if (!checking) {
    asking = ask();
    checking = asking.then((list) => list && keep(list)).catch(() => {}).then(() => { checking = null; });
  }
  return checking;
}

/** The server's list, or null: it has none, or did not answer. */
async function ask() {
  const began = Date.now(), before = reached;
  let r = null;
  try { r = await fetch(LIST, { cache: 'no-cache', signal: timed(GIVE_UP) }); } catch (e) { /* not reached */ }
  late = Date.now() - began > WAIT;
  reached = !!r && r.status < 500;
  if (reached !== before) tell();
  if (!r || !r.ok) return null;
  try {
    const list = await r.json();
    return list && typeof list.build === 'string' && list.files && typeof list.files === 'object' ? list : null;
  } catch (e) {
    return null;
  }
}

/** Makes the copy of `list` whole, if it is not, and the site's. */
async function keep(list) {
  const name = KEEP + list.build;
  wanted = name;
  const cache = await caches.open(name);
  const had = await cache.match(LIST);
  if (!had) await fill(cache, list, await current());
  // The same files deployed again are the same build, of another commit and day: the
  // list kept says which, for the page that shows it.
  const was = had ? await had.json().catch(() => null) : null;
  let news = !was || was.rev !== list.rev || was.made !== list.made;
  if (news) await cache.put(LIST, new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } }));
  const meta = await caches.open(META), named = await meta.match(CURRENT);
  if (!named || (await named.text()) !== list.build) {
    await meta.put(CURRENT, new Response(list.build));
    news = true;
  }
  if (news) tell();
}

/**
 * Every file of `list` into `cache`, each held to its hash: from the copy there is,
 * where that has the same, and from the server otherwise.  What a filling that did not
 * end has left is of this build, and checked, so it stays.
 */
async function fill(cache, list, old) {
  const paths = Object.keys(list.files);
  let next = 0, failed = false;
  const one = async () => {
    while (next < paths.length && !failed) {
      const path = paths[next++], hash = list.files[path], url = at(path);
      if (await cache.match(url, ANY)) continue;
      const same = old && old.list.files[path] === hash ? await old.cache.match(url, ANY) : null;
      if (same) { await cache.put(url, same); continue; }
      const r = await fetch(url, { cache: 'no-cache', signal: timed(GIVE_UP_FILE) });
      if (!r.ok || r.redirected) throw new Error(`${path}: ${r.status}`);
      const whole = r.clone();
      if (await sha256(await r.arrayBuffer()) !== hash) throw new Error(`${path} is not the list's`);
      await cache.put(url, whole);
    }
  };
  try {
    await Promise.all(Array.from({ length: AT_ONCE }, one));
  } catch (e) {
    failed = true;
    throw e;
  }
}

// ---- The pages --------------------------------------------------------------------

/** A page opened: the server asked first, by a page that has a copy to open meanwhile. */
async function page(event, url) {
  const done = check();
  event.waitUntil(done);
  try {
    if (!late && await current()) {
      late = !(await Promise.race([done.then(() => true), sleep(WAIT).then(() => false)]));
    }
    const c = await use(), r = c && await answer(c, url);
    if (r) return r;
  } catch (e) { /* whatever went wrong with the copy, the page is still the network's to give */ }
  return fetch(event.request);
}

self.addEventListener('install', (event) => { event.waitUntil(self.skipWaiting()); });
// Nothing fetched here: a worker is not active, and answers no page, until this is over.
// A page it takes over asks it how things stand at once (shared/app.js), which is what
// has the first copy made.
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(ROOT)) return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') { event.respondWith(page(event, url)); return; }
  if (held === null) return;           // no copy in use: the network's, as if this worker were not here
  event.respondWith(copy().then((c) => (c ? answer(c, url) : null)).catch(() => null).then((r) => r || fetch(req)));
});

// How things stand, to one page or to all.  One telling at a time, each of the state as
// it is when its turn comes, so that an older state is never the last a page hears.
let telling = Promise.resolve();
function tell(to = null) {
  telling = telling.then(async () => {
    const c = await current(), u = await copy();
    const state = { build: c ? c.build : null, rev: c ? c.list.rev : null, made: c ? c.list.made : null, reached,
                    used: u ? u.build : null };
    const pages = to ? [to] : await self.clients.matchAll({ type: 'window' });
    for (const p of pages) p.postMessage({ state });
  }).catch(() => {});
  return telling;
}

self.addEventListener('message', (event) => {
  const m = event.data;
  if (!m || m.cmd !== 'state') return;
  // `ask`: the server is asked again first.  And where this worker never asked, it does.
  const done = m.ask || !asking ? check() : checking;
  if (done) event.waitUntil(done);
  event.waitUntil(Promise.resolve(asking).then(() => tell(event.source)));
});
