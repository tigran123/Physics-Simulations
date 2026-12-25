// The home page: one card per simulator.  To add a simulator, add it to SIMS and give it
// a title and a text in strings.js; `img` is optional, a picture for each theme.

import { pickLang, translator, applyStrings, langSwitch } from './shared/i18n.js';
import { pickTheme, themeSwitch } from './shared/theme.js';
import { keepCopy, watch, installOffer } from './shared/app.js';
import { STRINGS } from './strings.js';

const SIMS = [
  { id: 'emrad', href: 'emrad/', img: { light: 'emrad/thumb-light.png', dark: 'emrad/thumb-dark.png' } },
  { id: 'wigner', href: 'wigner/', img: { light: 'wigner/thumb-light.png', dark: 'wigner/thumb-dark.png' } },
];

const cards = document.getElementById('cards');
for (const sim of SIMS) {
  const li = document.createElement('li');
  li.className = 'card';
  const a = document.createElement('a');
  a.href = sim.href;
  if (sim.img) {
    const img = document.createElement('img');
    img.alt = '';
    img.dataset.light = sim.img.light;
    img.dataset.dark = sim.img.dark;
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

let lang = pickLang();

function show(now) {
  lang = now;
  const t = translator(STRINGS, lang);
  applyStrings(document, t, lang);
  document.title = t('title');
}

/** Each card's picture is the simulator as it looks in the theme in force. */
function dress(theme) {
  for (const img of cards.querySelectorAll('img')) img.src = img.dataset[theme];
}

const theme = pickTheme();
themeSwitch(document.getElementById('theme'), theme, dress);
langSwitch(document.getElementById('lang'), lang, show);
dress(theme);
show(lang);

// The site as an app (shared/app.js).  The disc after the site's address, at the header's
// right, says whether the site is in reach, green and whole or a red ring, and is named for a
// reader who sees neither;
// the footer says which build this device keeps, where it keeps one.  Both are words of
// the page like any other: marked, and written by show().
const net = document.getElementById('net'), version = document.getElementById('version');
watch(({ build, rev, made, reached }) => {
  net.dataset.i18nTitle = net.dataset.i18nAria = reached ? 'net.on' : 'net.off';
  version.textContent = build ? `${rev} · ${String(made).slice(0, 10)}` : '';
  version.hidden = !build;
  show(lang);
});
// The offer to install.  Where the browser makes none (an iPhone, an iPad), the line
// itself says how it is done, and its button, which could do nothing more, goes.
const ban = document.querySelector('.appban');
installOffer(ban, () => {
  ban.querySelector('.abt').dataset.i18n = 'install.ios';
  ban.querySelector('.abgo').hidden = true;
  show(lang);
});
keepCopy();
