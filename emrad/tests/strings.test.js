// Every text is there in both languages, and every text the pages ask for exists.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STRINGS as SIM } from '../js/strings.js';
import { STRINGS as HOME } from '../../strings.js';
import { PRESETS, PRESET_IDS } from '../js/physics/presets.js';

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
  for (const id of PRESET_IDS) {
    assert.ok(`preset.${id}` in SIM.en, `preset.${id}`);
    assert.ok(`hint.${id}` in SIM.en, `hint.${id}`);
    for (const name of Object.keys(PRESETS[id].params)) assert.ok(`param.${name}` in SIM.en, `param.${name}`);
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
