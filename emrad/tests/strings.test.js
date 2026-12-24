// Every text is there in both languages, and every text the pages ask for exists.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STRINGS as SIM } from '../js/strings.js';
import { STRINGS as HOME } from '../../strings.js';
import { PRESETS, PRESET_IDS, ALL_IDS } from '../js/physics/presets.js';
import { ROWS, PROBE_ROWS } from '../js/ui/readouts.js';
import { roundUp125 } from '../js/ui/probe.js';

const here = (path) => new URL(path, import.meta.url);

/** The keys a page's markup asks for: data-i18n, data-i18n-title, data-i18n-aria. */
function keysIn(html) {
  return [...html.matchAll(/data-i18n(?:-title|-aria)?="([^"]+)"/g)].map((m) => m[1]);
}

for (const [name, table] of [['the simulator', SIM], ['the home page', HOME]]) {
  test(`${name}: English and Russian have the same keys, and no empty text`, () => {
    assert.deepEqual(Object.keys(table.ru).sort(), Object.keys(table.en).sort());
    for (const lang of ['en', 'ru']) {
      for (const [key, text] of Object.entries(table[lang])) assert.ok(text.trim(), `${lang}: ${key} is empty`);
    }
  });
}

test('the simulator\'s markup asks only for texts that exist', () => {
  const keys = keysIn(readFileSync(here('../index.html'), 'utf8'));
  assert.ok(keys.length > 10);
  for (const key of keys) assert.ok(key in SIM.en, `index.html asks for "${key}"`);
});

test('the home page\'s markup asks only for texts that exist', () => {
  for (const key of keysIn(readFileSync(here('../../index.html'), 'utf8'))) {
    assert.ok(key in HOME.en, `index.html asks for "${key}"`);
  }
  // and each simulator it lists has a title and a text
  const sims = [...readFileSync(here('../../home.js'), 'utf8').matchAll(/id: '(\w+)'/g)].map((m) => m[1]);
  assert.ok(sims.length >= 1);
  for (const id of sims) {
    assert.ok(`${id}.title` in HOME.en && `${id}.text` in HOME.en, `strings.js lacks ${id}.title or ${id}.text`);
  }
});

test('every motion has a name and a hint, and every slider a label', () => {
  for (const id of ALL_IDS) {
    assert.ok(`preset.${id}` in SIM.en, `preset.${id}`);
    assert.ok(`hint.${id}` in SIM.en, `hint.${id}`);
    for (const name of Object.keys(PRESETS[id].params)) {
      assert.ok(`param.${name}` in SIM.en || `param.${name}.${id}` in SIM.en, `param.${name} for ${id}`);
    }
  }
});

test('Russian is written in Russian: no text left in English by mistake', () => {
  for (const table of [SIM, HOME]) {
    for (const [key, text] of Object.entries(table.ru)) {
      if (/^(readout\.)/.test(key)) continue;          // formulae: v = … c
      assert.ok(/[а-яё]/i.test(text), `ru: ${key} = "${text}"`);
    }
  }
});

test('every colour map says what it shows', () => {
  const html = readFileSync(here('../index.html'), 'utf8');
  const modes = [...html.matchAll(/<option value="([a-z]+)" data-i18n="map\.[a-z]+">/g)].map((m) => m[1]);
  assert.ok(modes.length >= 5, 'the menu was found');
  for (const mode of modes) if (mode !== 'off') assert.ok(`about.${mode}` in SIM.en, `about.${mode}`);
  assert.ok('about.rad.whole' in SIM.en);
});

test('every motion says what to look for on the water, and every kind of water says what it is', () => {
  for (const id of PRESET_IDS) assert.ok(`whint.${id}` in SIM.en, `whint.${id}`);
  for (const kind of ['same', 'deep', 'ripples', 'small']) assert.ok(`note.water.${kind}` in SIM.en, kind);
  for (const who of ['needle', 'finger', 'duck']) assert.ok(`pane.water.${who}` in SIM.en && `size.${who}` in SIM.en, who);
  for (const lang of ['en', 'ru']) for (const kind of ['same', 'deep', 'ripples']) assert.ok(SIM[lang][`note.water.${kind}`].includes('{c}'), `${lang}, ${kind}: the speed is named`);
});

test('every number of the Full view has a name and an explanation, and the explanation says more', () => {
  const rows = [...ROWS.map((key) => [`readout.${key}`, `tip.${key}`]), ...PROBE_ROWS.map((key) => [`probe.${key}`, `tip.probe.${key}`])];
  assert.ok(rows.length >= 20);
  for (const lang of ['en', 'ru']) {
    for (const [name, tip] of rows) {
      assert.ok(name in SIM[lang], `${lang}: ${name}`);
      assert.ok(tip in SIM[lang], `${lang}: ${tip}`);
      assert.ok(SIM[lang][tip].length > 80 && SIM[lang][tip].endsWith('.'), `${lang}: ${tip} is a sentence or two`);
    }
    for (const key of ['tips.hover', 'tips.tap']) assert.ok(key in SIM[lang], `${lang}: ${key}`);
  }
  // and no explanation is left over from a row that is gone
  const asked = new Set(rows.map(([, tip]) => tip));
  for (const key of Object.keys(SIM.en)) if (key.startsWith('tip.')) assert.ok(asked.has(key), `${key} explains nothing`);
});

test('the numbers in the explanations are the physics\'s own', async () => {
  const { kineticEV } = await import('../js/physics/units.js');
  const { slowestWave } = await import('../js/physics/water.js');
  const mev = (particle) => kineticEV(particle, 1 / 1.33) / 1e6;
  assert.ok(Math.abs(mev('electron') - 0.26) < 0.005, `electron in water: ${mev('electron')} MeV`);
  assert.ok(Math.abs(mev('proton') - 485) < 0.5, `proton in water: ${mev('proton')} MeV`);
  const slow = slowestWave(1000);
  assert.ok(Math.abs(slow.c - 23) < 0.5 && Math.abs(slow.length - 1.7) < 0.05, `slowest wave: ${slow.c} cm/s at ${slow.length} cm`);
  const photons = (2 * Math.PI / 137.035999) * (1 / 400e-7 - 1 / 700e-7);
  assert.ok(Math.abs(photons - 490) < 5, `Frank and Tamm: ${photons} per cm`);
  for (const lang of ['en', 'ru']) {
    assert.match(SIM[lang]['tip.threshold'], /0[.,]26/); assert.match(SIM[lang]['tip.threshold'], /485/);
    assert.match(SIM[lang]['tip.wslowest'], /23/); assert.match(SIM[lang]['tip.wslowest'], /1[.,]7/);
    assert.match(SIM[lang]['tip.photons'], /490/);
    assert.match(SIM[lang]['tip.energy'], /1836/);
  }
});

test('a division of the probe\'s plot is 1, 2 or 5 times a power of ten, and the least that will do', () => {
  for (const [x, d] of [[1, 1], [1.01, 2], [2, 2], [3.3, 5], [5, 5], [5.1, 10], [0.03, 0.05], [0.0007, 0.001], [4200, 5000], [9.99e8, 1e9]]) {
    assert.ok(Math.abs(roundUp125(x) / d - 1) < 1e-12, `${x}: ${roundUp125(x)}, not ${d}`);
  }
});
