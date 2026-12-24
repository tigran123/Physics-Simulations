// The home page: one card per simulator.  To add a simulator, add it to SIMS and give it
// a title and a text in strings.js; `img` is optional.

import { pickLang, translator, applyStrings, langSwitch } from './shared/i18n.js';
import { STRINGS } from './strings.js';

const SIMS = [
  { id: 'emrad', href: 'emrad/', img: 'emrad/thumb.png' },
];

const cards = document.getElementById('cards');
for (const sim of SIMS) {
  const li = document.createElement('li');
  li.className = 'card';
  const a = document.createElement('a');
  a.href = sim.href;
  if (sim.img) {
    const img = document.createElement('img');
    img.src = sim.img;
    img.alt = '';
    img.loading = 'lazy';
    a.append(img);
  }
  const h2 = document.createElement('h2');
  h2.dataset.i18n = `${sim.id}.title`;
  const p = document.createElement('p');
  p.dataset.i18n = `${sim.id}.text`;
  a.append(h2, p);
  li.append(a);
  cards.append(li);
}

function show(lang) {
  const t = translator(STRINGS, lang);
  applyStrings(document, t, lang);
  document.title = t('title');
}

const lang = pickLang();
langSwitch(document.getElementById('lang'), lang, show);
show(lang);
