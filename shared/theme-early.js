// The theme, settled before the page is drawn: light unless the reader chose dark, here
// or in the address (?theme=dark).  This file is an ordinary script, not a module, and
// is loaded in the <head> without `defer`, so that it runs first: a module runs after
// the first paint, and a reader who chose dark would see a flash of light on every page.
// shared/theme.js does the rest.
//
// And, for the same reason, whether the home page's offer to install the site as an app
// is shown (index.html .appban, shared/app.js): where the browser made its offer on the
// last page here, and on an iPhone or iPad, which makes none; never in the installed
// app, and never once its cross was tapped.  A line that came after the page was drawn
// would push the page down.  Only the home page has the line; on the others the mark
// does nothing.
//
// And the site's address, for the home page to write in its header (--host, .host in
// shared/site.css): the address this page has, whichever server it is from.
(function () {
  var theme = 'light';
  try {
    var asked = new URLSearchParams(location.search).get('theme');
    var kept = localStorage.getItem('theme');
    if (asked === 'light' || asked === 'dark') theme = asked;
    else if (kept === 'light' || kept === 'dark') theme = kept;
  } catch (e) { /* no storage: light it is */ }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.setProperty('--host', JSON.stringify(location.host));
  try {
    var known = localStorage.getItem('install');
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (!app && known !== 'no' && known !== 'done' && (known === 'offered' || ios)) {
      document.documentElement.dataset.install = ios ? 'ios' : '1';
    }
  } catch (e) { /* no storage: the line comes when the browser offers */ }
})();
