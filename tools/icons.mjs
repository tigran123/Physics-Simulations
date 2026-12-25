#!/usr/bin/env node
// Draws the app's icons from shared/icon.svg: the pictures manifest.json and the pages
// name, for a phone's home screen and a desktop's launcher.
//
//     node tools/icons.mjs
//
// The SVG is the icon, and a browser's tab takes it as it is.  An installed app wants
// PNGs, of three kinds:
//
//   shared/icon-192.png, icon-512.png   the SVG as it is, its corners clear
//   shared/icon-maskable-512.png        the tile out to the edges and the drawing at 8/9:
//                                       Android cuts an icon to the launcher's own shape,
//                                       and promises to keep only a circle 4/5 across.
//                                       Without one it sets the square, shrunk, on a
//                                       white disc
//   shared/apple-touch-icon.png         180 px, the tile out to the edges and opaque: iOS
//                                       rounds the corners itself, and puts black where
//                                       a picture is clear
//
// Drawn by headless Chrome, so each is what Chrome draws from the SVG, and by nothing
// else.  Not a step of anything: run it by hand when the SVG changes, and commit what it
// makes.  A file whose bytes did not change is left alone, since an installed app is
// told of a new icon by a new file.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from './shot.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WORK = 'out/icons';              // where the variants of the SVG are written, to be served from
const PAD = 4;                         // of the SVG's 64: the drawing at 64/72 = 8/9

const svg = await readFile(join(ROOT, 'shared/icon.svg'), 'utf8');
const box = /viewBox="0 0 64 64"/, tile = /<rect width="64" height="64" rx="12" fill="(#[0-9a-f]{6})"\/>/;
if (!box.test(svg) || !tile.test(svg)) {
  throw new Error('icons: shared/icon.svg should begin with a viewBox of 0 0 64 64 and a tile <rect width="64" height="64" rx="12" fill="#…"/>');
}
const fill = svg.match(tile)[1], side = 64 + 2 * PAD;
const square = svg.replace(tile, `<rect width="64" height="64" fill="${fill}"/>`);
const safe = svg.replace(box, `viewBox="${-PAD} ${-PAD} ${side} ${side}"`)
  .replace(tile, `<rect x="${-PAD}" y="${-PAD}" width="${side}" height="${side}" fill="${fill}"/>`);

const ICONS = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, safe],
  ['apple-touch-icon.png', 180, square],
];

await mkdir(join(ROOT, WORK), { recursive: true });
const page = await open('/shared/icon.svg', { width: 512, height: 512 });
try {
  // Nothing behind the picture, or the corners would be the page's white.
  await page.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  for (const [name, size, drawing] of ICONS) {
    await writeFile(join(ROOT, WORK, name + '.svg'), drawing);
    await page.send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await page.goto(`/${WORK}/${name}.svg`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const png = Buffer.from(data, 'base64'), out = join(ROOT, 'shared', name);
    const was = await readFile(out).catch(() => null);
    const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    if (w !== size || h !== size) throw new Error(`icons: ${name} came out ${w} by ${h}`);
    if (!was || !was.equals(png)) await writeFile(out, png);
    console.log(`  shared/${name.padEnd(24)} ${String(png.length).padStart(6)} bytes${was && was.equals(png) ? ', as it was' : ''}`);
  }
  // A bare SVG names no icon of its own, so Chrome asks for /favicon.ico, which the site
  // has none of: not an error of the drawing's.
  const errors = page.errors.filter((e) => !e.includes('/favicon.ico'));
  for (const e of errors) console.error('PAGE ERROR  ' + e);
  if (errors.length) process.exitCode = 1;
} finally {
  await page.close();
}
