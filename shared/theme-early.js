// The theme, settled before the page is drawn: light unless the reader chose dark, here
// or in the address (?theme=dark).  This file is an ordinary script, not a module, and
// is loaded in the <head> without `defer`, so that it runs first: a module runs after
// the first paint, and a reader who chose dark would see a flash of light on every page.
// shared/theme.js does the rest.
(function () {
  var theme = 'light';
  try {
    var asked = new URLSearchParams(location.search).get('theme');
    var kept = localStorage.getItem('theme');
    if (asked === 'light' || asked === 'dark') theme = asked;
    else if (kept === 'light' || kept === 'dark') theme = kept;
  } catch (e) { /* no storage: light it is */ }
  document.documentElement.dataset.theme = theme;
})();
