// The words: both languages have every one, and the names in the address are kept apart.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STRINGS } from '../js/strings.js';
import { STRINGS as HOME } from '../../strings.js';
import { SCENES, SCENE_IDS } from '../js/physics/scenes.js';
import { KINDS } from '../js/physics/states.js';
import { scales, SYSTEMS } from '../js/physics/units.js';
import { ROWS, METHOD } from '../js/ui/numbers.js';

const here = (name) => new URL(name, import.meta.url);

test('every text is in both languages, and says something in each', () => {
  const en = Object.keys(STRINGS.en).sort(), ru = Object.keys(STRINGS.ru).sort();
  assert.deepEqual(en, ru);
  for (const lang of ['en', 'ru']) for (const [key, text] of Object.entries(STRINGS[lang])) assert.ok(typeof text === 'string' && text.trim(), `${lang}: ${key}`);
  // The Russian is Russian, where there are words to be in a language at all.
  for (const key of en) {
    if (/^(unit|strip)\./.test(key) || key === 'readout.clock' || key === 'readout.dxdp') continue;
    assert.ok(/[а-яё]/i.test(STRINGS.ru[key]), `ru: ${key} is "${STRINGS.ru[key]}"`);
    assert.ok(!/[а-яё]/i.test(STRINGS.en[key]), `en: ${key} is "${STRINGS.en[key]}"`);
  }
  for (const lang of ['en', 'ru']) for (const key of ['wigner.title', 'wigner.text']) assert.ok(HOME[lang][key], `the home page, ${lang}: ${key}`);
  assert.equal(HOME.en['wigner.title'], STRINGS.en.title); assert.equal(HOME.ru['wigner.title'], STRINGS.ru.title);
});

test('everything that is named has its name', () => {
  const need = [];
  for (const id of SCENE_IDS) {
    need.push(`scene.${id}`, `hint.${id}`);
    for (const name of Object.keys(SCENES[id].params)) if (!STRINGS.en[`param.${name}.${id}`]) need.push(`param.${name}`);
  }
  for (const kind of KINDS) need.push(`kind.${kind}`, `about.${kind}`);
  for (const row of [...ROWS, ...METHOD]) need.push(`readout.${row}`, `tip.${row}`);
  for (const system of SYSTEMS) { need.push(`units.${system}`); for (const unit of Object.values(scales(system).units)) need.push(`unit.${unit}`); }
  for (const pane of ['quantum', 'classical']) need.push(`pane.${pane}`, `col.${pane}`);
  for (const note of ['edge', 'end', 'fine']) need.push(`note.${note}`);
  for (const key of need) assert.ok(STRINGS.en[key], key);
});

test('every key the page asks for is there, and every text is asked for', () => {
  const html = readFileSync(here('../index.html'), 'utf8');
  const asked = new Set([...html.matchAll(/data-(?:i18n|i18n-title|i18n-aria|tip)="([^"]+)"/g)].map((m) => m[1]));
  for (const key of asked) assert.ok(STRINGS.en[key], `index.html asks for ${key}`);
  const code = ['../js/main.js', '../js/ui/controls.js', '../js/ui/numbers.js', '../js/ui/plots.js', '../js/ui/formulas.js', '../js/render/overlay.js', '../../shared/theme.js'].map((f) => readFileSync(here(f), 'utf8')).join('\n');
  for (const key of Object.keys(STRINGS.en)) {
    const stem = key.replace(/\.[^.]+$/, '.');             // a family of keys is asked for by its stem: `hint.${id}`
    assert.ok(asked.has(key) || code.includes(`'${key}'`) || code.includes(`\`${stem}\${`) || /^param\./.test(key), `nothing asks for ${key}`);
  }
  // No readable text is written in the page itself.
  const body = html.slice(html.indexOf('<body')).replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<option[^>]*>[^<]*<\/option>/g, '');
  const loose = [...body.matchAll(/>([^<>]*[A-Za-zА-Яа-я]{3,}[^<>]*)</g)].map((m) => m[1].trim()).filter(Boolean);
  assert.deepEqual(loose, []);
});

test('a slider\'s name is its name in the address, and none is one of the address\'s own', () => {
  const main = readFileSync(here('../js/main.js'), 'utf8');
  const own = new Set([...main.matchAll(/q\.(?:get|has|set)\('([a-z0-9]+)'/g), ...main.matchAll(/number\('([a-z0-9]+)'\)/g)].map((m) => m[1]));
  for (const name of ['lang', 'theme', 'panel', 'bare', 'worker', 'card', 'engine', 'zoom']) own.add(name);
  for (const must of ['scene', 'state', 'x0', 'p0', 'sx', 'phase', 'level', 'classical', 'lattice', 'rate', 'paused', 'at', 'view', 'units']) assert.ok(own.has(must), `the address has no ${must}`);
  for (const id of SCENE_IDS) for (const name of Object.keys(SCENES[id].params)) assert.ok(!own.has(name), `${id}'s slider ${name} is a name the address uses for something else`);
});

test('the page keeps to the house rules: nothing inline, nothing from elsewhere', () => {
  const html = readFileSync(here('../index.html'), 'utf8');
  assert.ok(!/\sstyle=/.test(html) && !/<style/.test(html), 'no inline styles');
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(html), 'no inline scripts');
  assert.ok(!/https?:\/\//.test(html), 'nothing from another host');
  const css = readFileSync(here('../wigner.css'), 'utf8');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css), 'no colour written in the stylesheet: they are site.css\'s variables');
  for (const f of ['../js/main.js', '../js/render/overlay.js', '../js/render/plane.js', '../js/ui/controls.js', '../js/ui/numbers.js', '../js/ui/plots.js', '../js/ui/formulas.js']) {
    const src = readFileSync(here(f), 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!/#[0-9a-f]{6}\b/i.test(src), `${f}: a colour outside the palette`);
  }
});
