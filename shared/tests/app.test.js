// The site as an app, as far as Node can hold it: the manifest and its icons, the pages
// that name them, and the home page's words.  What the service worker does is the
// browser's to show: tools/check-app.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STRINGS } from '../../strings.js';

const root = (path) => fileURLToPath(new URL('../../' + path, import.meta.url));
const read = (path) => readFileSync(root(path), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const PAGES = ['index.html', 'emrad/index.html', 'wigner/index.html'];
/** Where a page's link leads, from the site's root. */
const from = (page, href) => new URL(href, 'http://x/' + page).pathname.slice(1);
/** A PNG's width and height, from its header. */
const size = (path) => { const b = readFileSync(root(path)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

test('the manifest is what a browser installs from', () => {
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.name && manifest.short_name && manifest.short_name.length <= 12, 'a launcher cuts a longer label');
  // Chrome installs with a 192 px and a 512 px PNG, and Android wants one it may cut to its own shape.
  const png = manifest.icons.filter((i) => i.type === 'image/png');
  for (const want of ['192x192', '512x512']) assert.ok(png.some((i) => i.sizes === want && !i.purpose), `no plain ${want} PNG`);
  assert.ok(png.some((i) => i.purpose === 'maskable'), 'no maskable icon');
});

test('every icon is there, at the size the manifest says', () => {
  for (const icon of manifest.icons) {
    assert.ok(existsSync(root(icon.src)), `${icon.src} is not there`);
    if (icon.type === 'image/png') assert.deepEqual(size(icon.src), icon.sizes.split('x').map(Number), icon.src);
  }
  assert.deepEqual(size('shared/apple-touch-icon.png'), [180, 180]);
});

test("the manifest's colours are the light theme's page", () => {
  const bg = read('shared/site.css').match(/--bg: (#[0-9a-f]{6});/)[1];
  assert.equal(manifest.background_color, bg);
  assert.equal(manifest.theme_color, bg);
});

test('every page names the manifest and the touch icon, and its script keeps a copy', () => {
  for (const page of PAGES) {
    const html = read(page);
    const link = (rel) => html.match(new RegExp(`<link rel="${rel}" href="([^"]+)"`))?.[1];
    assert.equal(from(page, link('manifest') ?? '?'), 'manifest.json', page);
    assert.equal(from(page, link('apple-touch-icon') ?? '?'), 'shared/apple-touch-icon.png', page);
    const script = from(page, html.match(/<script type="module" src="([^"]+)"/)[1]);
    assert.match(read(script), /^keepCopy\(\);$/m, `${script} does not call keepCopy()`);
  }
});

test('the home page has every word in both languages', () => {
  assert.deepEqual(Object.keys(STRINGS.ru).sort(), Object.keys(STRINGS.en).sort());
  for (const key of ['install.aria', 'install.text', 'install.go', 'install.no', 'install.ios', 'net.on', 'net.off', 'version.title']) {
    assert.ok(/[а-яё]/i.test(STRINGS.ru[key]), `ru: ${key} is "${STRINGS.ru[key]}"`);
    assert.ok(STRINGS.en[key] && !/[а-яё]/i.test(STRINGS.en[key]), `en: ${key} is "${STRINGS.en[key]}"`);
  }
  // What the page marks, the table has.
  for (const [, key] of read('index.html').matchAll(/data-i18n(?:-title|-aria)?="([^"]+)"/g)) assert.ok(key in STRINGS.en, `index.html marks ${key}`);
});

test('the list of the site is never part of the site as it is worked on', () => {
  // A list served from the checkout would have the worker answer edited files with its copy.
  assert.ok(!existsSync(root('build.json')), 'build.json is in the checkout');
  assert.match(read('deploy/rsync-filter'), /^P \/build\.json$/m, 'a deploy would delete the list it has just sent');
});
