#!/usr/bin/env node
// Opens a page of this site in headless Chrome and does things to it: waits, drags the
// mouse, evaluates an expression, saves a screenshot. Reports every console error and
// uncaught exception, and exits 1 if there was one.
//
// Nothing but Node and an installed Chrome: the DevTools protocol is spoken over Node's
// own WebSocket, and the site is served by the few lines of serve() below, under the
// same Content-Security-Policy the real site sends, so a violation shows up here first.
//
//   node tools/shot.mjs /emrad/?preset=circular --wait 2000 --shot out/circular.png
//   node tools/shot.mjs /emrad/ --drag "400,300 700,350 500,500 @900" --wait 800 --shot out/drag.png
//   node tools/shot.mjs /emrad/?selftest --eval "window.emrad.selftest()"
//   node tools/shot.mjs https://physics.ddns.net/emrad/ --wait 2000 --shot out/live.png
//
// A path is a page of this checkout; a whole address is opened as it stands, for a look
// at the site as it is served.
//
// Options, before the actions:  --size 1280x800   --dpr 1   --touch   --keep (leave the
// server running and print its address, for a look by hand).
// Used as a module (the checks, tools/icons.mjs): serve() may be given a hook that
// answers a file itself or refuses the connection, open() a server already running, and
// the page it returns can go to another address (goto) and speak the DevTools protocol
// itself (send).
// Actions, done in the order given:
//   --wait MS            let the page run
//   --drag "X,Y X,Y ... [@MS]"   press at the first point, move through the rest, release
//   --press "X,Y" / --move "X,Y [@MS]" / --release   the same in pieces
//   --click "X,Y"
//   --key KEY            e.g. " " or "ArrowRight"
//   --eval "JS"          print its value as JSON (promises are awaited)
//   --shot FILE.png

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile, mkdtemp, rm, stat } from 'node:fs/promises';
import { extname, join, resolve, dirname, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// The same policy as deploy/physics.ddns.net.nginx sends: keep the two the same.
export const CSP = "default-src 'self'; img-src 'self' data: blob:; base-uri 'none'; form-action 'none'";
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.ico': 'image/x-icon', '.webp': 'image/webp',
};

/**
 * Serves this checkout.  `hook`, if given, is asked first, with the file's path from the
 * root ('index.html', 'emrad/js/main.js'), and may answer: false, the connection is
 * dropped (a server that is not there); null, there is no such file; { body }, these
 * bytes and not the file's; nothing, the file as it is.  It may take its time.
 */
export function serve(port = 0, hook = null) {
  const server = createServer(async (req, res) => {
    try {
      let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const said = hook ? await hook((path.endsWith('/') ? path + 'index.html' : path).slice(1)) : undefined;
      if (said === false) return void req.socket.destroy();
      if (said === null) throw new Error('none');
      let file = resolve(ROOT, '.' + path);
      if (file !== ROOT && !file.startsWith(ROOT + sep)) throw new Error('outside');
      if (said) {
        if (path.endsWith('/')) file = join(file, 'index.html');
      } else if ((await stat(file)).isDirectory()) {
        if (!path.endsWith('/')) { res.writeHead(301, { Location: path + '/' }); return res.end(); }
        file = join(file, 'index.html');
      }
      const body = said ? said.body : await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': CSP,
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
    }
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () =>
    ok({ port: server.address().port, close: () => server.close() })));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launchChrome(width, height) {
  const profile = await mkdtemp(join(tmpdir(), 'shot-chrome-'));
  const bin = process.env.CHROME || 'google-chrome';
  const proc = spawn(bin, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio',
    '--hide-scrollbars', `--window-size=${width},${height}`,
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    // WebGL without a display: Chrome's software renderer, which it wants asked for by name.
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    ...(process.env.CHROME_FLAGS ? process.env.CHROME_FLAGS.split(' ') : []),
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((ok, fail) => {
    let buf = '';
    const timer = setTimeout(() => fail(new Error('Chrome did not start:\n' + buf)), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) { clearTimeout(timer); ok(m[1]); }
    });
    proc.on('exit', (code) => { clearTimeout(timer); fail(new Error(`Chrome exited (${code}):\n${buf}`)); });
  });
  const close = async () => {
    proc.kill('SIGTERM');
    await sleep(200);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  };
  return { wsUrl, close };
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.next = 1; this.pending = new Map(); this.handlers = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { ok, fail } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
      } else if (msg.method) {
        for (const h of this.handlers) h(msg);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((ok, fail) => { ws.addEventListener('open', ok); ws.addEventListener('error', fail); });
    return new CDP(ws);
  }
  send(method, params = {}, sessionId) {
    const id = this.next++;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((ok, fail) => this.pending.set(id, { ok, fail }));
  }
  on(fn) { this.handlers.push(fn); }
  once(method, sessionId) {
    return new Promise((ok) => {
      const h = (msg) => {
        if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) {
          this.handlers.splice(this.handlers.indexOf(h), 1); ok(msg.params);
        }
      };
      this.handlers.push(h);
    });
  }
}

function points(text) {
  // "x,y x,y ... @ms" -> { pts: [[x,y],...], ms }
  let ms = 0;
  const pts = [];
  for (const tok of text.trim().split(/\s+/)) {
    if (tok.startsWith('@')) ms = Number(tok.slice(1));
    else pts.push(tok.split(',').map(Number));
  }
  return { pts, ms };
}

/** Opens `path` and returns a small page object; the caller closes it. */
export async function open(path, { width = 1280, height = 800, dpr = 1, touch = false, server: given = null } = {}) {
  const server = given || await serve();
  const chrome = await launchChrome(width, height);
  const cdp = await CDP.connect(chrome.wsUrl);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (method, params) => cdp.send(method, params, sessionId);
  const errors = [];
  cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push(`exception: ${d.exception?.description || d.text} (${d.url || ''}:${d.lineNumber})`);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description).join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      errors.push(`log: ${msg.params.entry.text} (${msg.params.entry.url || ''})`);
    }
  });
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: touch });
  if (touch) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
  await S('Page.enable'); await S('Runtime.enable'); await S('Log.enable');
  const loaded = cdp.once('Page.loadEventFired', sessionId);
  // A path is a page of this checkout, served here; a whole address is opened as it is,
  // which is how the site as deployed is looked at.
  const origin = `http://127.0.0.1:${server.port}`;
  const address = (p) => (/^(https?:\/\/|about:)/.test(p) ? p : origin + p);
  await S('Page.navigate', { url: address(path) });
  await loaded;

  let mouse = [0, 0];
  const mouseEvent = (type, [x, y], buttons) =>
    S('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const page = {
    origin, errors,
    wait: sleep,
    /** Another address in the same tab, with whatever the browser has kept since the first. */
    async goto(p) {
      const again = cdp.once('Page.loadEventFired', sessionId);
      await S('Page.navigate', { url: address(p) });
      await again;
    },
    /** The DevTools protocol itself, to this tab. */
    send: S,
    async press(p) { mouse = p; await mouseEvent('mouseMoved', p, 0); await mouseEvent('mousePressed', p, 1); },
    async move(p, ms = 0, held = 1) {
      const steps = Math.max(1, Math.round(ms / 16));
      const [x0, y0] = mouse;
      for (let i = 1; i <= steps; i++) {
        const f = i / steps;
        await mouseEvent('mouseMoved', [x0 + (p[0] - x0) * f, y0 + (p[1] - y0) * f], held);
        if (ms) await sleep(ms / steps);
      }
      mouse = p;
    },
    async release() { await mouseEvent('mouseReleased', mouse, 0); },
    async drag(pts, ms = 0) {
      await page.press(pts[0]);
      for (const p of pts.slice(1)) await page.move(p, ms / Math.max(1, pts.length - 1));
      await page.release();
    },
    async click(p) { await page.press(p); await page.release(); },
    async key(key) {
      const text = key.length === 1 ? key : undefined;
      await S('Input.dispatchKeyEvent', { type: 'keyDown', key, text });
      await S('Input.dispatchKeyEvent', { type: 'keyUp', key });
    },
    async eval(expression) {
      const r = await S('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async shot(file) {
      const { data } = await S('Page.captureScreenshot', { format: 'png' });
      const out = resolve(file);
      await mkdir(dirname(out), { recursive: true });
      await writeFile(out, Buffer.from(data, 'base64'));
      return out;
    },
    async close() { cdp.ws.close(); await chrome.close(); if (!given) server.close(); },
  };
  return page;
}

async function main(argv) {
  const opts = { width: 1280, height: 800, dpr: 1, touch: false };
  let path = '/', keep = false;
  const actions = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { path = a; continue; }
    if (a === '--touch') { opts.touch = true; continue; }
    if (a === '--keep') { keep = true; continue; }
    if (a === '--release') { actions.push(['release']); continue; }
    const v = argv[++i];
    if (v === undefined) throw new Error(`${a} needs a value`);
    if (a === '--size') [opts.width, opts.height] = v.split('x').map(Number);
    else if (a === '--dpr') opts.dpr = Number(v);
    else actions.push([a.slice(2), v]);
  }
  if (keep) {
    const s = await serve(Number(process.env.PORT || 8000));
    console.log(`serving ${ROOT} at http://127.0.0.1:${s.port}/  (Ctrl-C to stop)`);
    return;
  }
  const page = await open(path, opts);
  try {
    for (const [what, v] of actions) {
      if (what === 'wait') await page.wait(Number(v));
      else if (what === 'drag') { const { pts, ms } = points(v); await page.drag(pts, ms); }
      else if (what === 'press') await page.press(points(v).pts[0]);
      else if (what === 'move') { const { pts, ms } = points(v); await page.move(pts[0], ms); }
      else if (what === 'release') await page.release();
      else if (what === 'click') await page.click(points(v).pts[0]);
      else if (what === 'key') await page.key(v);
      else if (what === 'eval') console.log(JSON.stringify(await page.eval(v), null, 1));
      else if (what === 'shot') console.log('saved ' + await page.shot(v));
      else throw new Error('unknown action --' + what);
    }
  } finally {
    for (const e of page.errors) console.error('PAGE ERROR  ' + e);
    await page.close();
  }
  if (page.errors.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.stack || e); process.exit(2); });
}
