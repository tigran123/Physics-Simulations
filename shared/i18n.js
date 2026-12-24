// The site's two languages, and the switch between them.  Every page keeps its text in a
// table { en: {key: text}, ru: {key: text} } and marks its elements with data-i18n="key";
// nothing readable is written in the HTML itself.

export const LANGS = ['en', 'ru'];
const STORE = 'lang';

/** The language to start in: ?lang= in the address, then the last one chosen, then the browser's. */
export function pickLang() {
  const asked = new URLSearchParams(location.search).get('lang');
  if (LANGS.includes(asked)) return asked;
  try {
    const kept = localStorage.getItem(STORE);
    if (LANGS.includes(kept)) return kept;
  } catch { /* storage may be closed to us; the browser's language will do */ }
  for (const tag of navigator.languages || [navigator.language || 'en']) {
    const two = tag.slice(0, 2).toLowerCase();
    if (LANGS.includes(two)) return two;
  }
  return 'en';
}

export function rememberLang(lang) {
  try { localStorage.setItem(STORE, lang); } catch { /* as above */ }
  // An address that names a language must not go on naming the other one.
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.set('lang', lang);
    history.replaceState(null, '', url);
  }
}

/** t(key, {name: value}) for one language; a missing key falls back to English, then to the key. */
export function translator(table, lang) {
  return (key, vars) => {
    let text = table[lang]?.[key] ?? table.en?.[key] ?? key;
    if (vars) text = text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? vars[name] : m));
    return text;
  };
}

/** Fills every marked element under root.  data-i18n sets the text, -title and -aria the attributes. */
export function applyStrings(root, t, lang) {
  document.documentElement.lang = lang;
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
}

/** Two buttons, EN and RU, in `box`; calls onChange(lang) when the other one is pressed. */
export function langSwitch(box, current, onChange) {
  box.classList.add('lang-switch');
  box.setAttribute('role', 'group');
  const buttons = LANGS.map((lang) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = lang.toUpperCase();
    b.lang = lang;
    b.setAttribute('aria-label', lang === 'ru' ? 'Русский' : 'English');
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      mark(lang);
      rememberLang(lang);
      onChange(lang);
    });
    box.append(b);
    return b;
  });
  const mark = (lang) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.lang === lang)));
  mark(current);
}
