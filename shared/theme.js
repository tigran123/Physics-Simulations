// The site's two themes, light and dark, and the switch between them.  Light is the
// default; the reader's choice is kept.  shared/theme-early.js has already set
// <html data-theme> by the time this runs; the colours themselves are in site.css, and
// for what a simulator draws on a canvas, in its own palette.

export const THEMES = ['light', 'dark'];
const STORE = 'theme';
const PAGE = { light: '#f6f7f9', dark: '#05070c' };          // --bg of each, for the browser's own chrome

const ICON = {
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>',
  dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.2A8.3 8.3 0 0 1 9.8 4a8.3 8.3 0 1 0 10.2 10.2z"/></svg>',
};

/** The theme in force, as theme-early.js left it. */
export function pickTheme() {
  const set = document.documentElement.dataset.theme;
  return THEMES.includes(set) ? set : 'light';
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.content = PAGE[theme];
}

function remember(theme) {
  try { localStorage.setItem(STORE, theme); } catch { /* the choice lasts as long as the page */ }
  // An address that names a theme must not go on naming the other one.
  const url = new URL(location.href);
  if (url.searchParams.has('theme')) {
    url.searchParams.set('theme', theme);
    history.replaceState(null, '', url);
  }
}

/**
 * Two buttons, a sun and a moon, in `box`; calls onChange(theme) when the other one is
 * pressed.  Their names for a screen reader come from the page's strings, as
 * theme.light and theme.dark.
 */
export function themeSwitch(box, current, onChange) {
  box.classList.add('lang-switch', 'theme-switch');
  box.setAttribute('role', 'group');
  const buttons = THEMES.map((theme) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.theme = theme;
    b.dataset.i18nTitle = b.dataset.i18nAria = `theme.${theme}`;
    b.innerHTML = ICON[theme];
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      mark(theme);
      applyTheme(theme);
      remember(theme);
      onChange(theme);
    });
    box.append(b);
    return b;
  });
  const mark = (theme) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === theme)));
  mark(current);
  applyTheme(current);
}
