// The site as an app: the page's side of the service worker (sw.js), which keeps a copy
// of the site so that it opens without a network, and the home page's offer to install
// it, which is what takes the browser's own bars off a phone's screen.
//
// Every page calls keepCopy().  The home page also watches how things stand (watch): the
// build kept, and whether the site is in reach, which it shows as a disc after the site's
// address, at its header's right.
//
// A page asks the worker how things stand when it is opened, and again each time it is
// shown again: an app on a phone is come back to far more often than it is opened, and
// coming back opens no page.  If the worker then has a newer build than the one this
// page was opened from, the page opens itself again (takeNew): that is how a deploy
// reaches an app that is never closed.
//
// No page fetches anything for this: the worker asks the server, and tells the pages.  A
// page that asked for a file a server may not have (the list, on every server this
// checkout is served by) would log a 404, and tools/shot.mjs fails a page on that.

const sw = 'serviceWorker' in navigator && window.isSecureContext ? navigator.serviceWorker : null;
const hearers = [];
let wired = false;

// A page takes a newer build only within SOON of being opened or shown again: then
// nobody has done anything on it yet.  Later it is under a reader's hands, a charge
// dragged half way across, and it waits for the next time it is shown.  What a simulator
// is set to is in its address, so opened again it is the same scene from its beginning.
const SOON = 10000;              // ms
const TAKEN = 'taken';           // sessionStorage: the build this tab last opened itself again for
let mine;                        // the build this page was opened from; null, the server's own; undefined, not heard yet
let shown = performance.now();   // when this page was opened, or last shown again

/** Asks the worker how things stand; `again`: after asking the server anew.  False where no worker has this page. */
function ask(again) {
  const worker = sw && sw.controller;
  if (worker) worker.postMessage({ cmd: 'state', ask: again });
  return !!worker;
}

/** The worker keeps `state.build`: if that is newer than this page, and the page was only just shown, open it again. */
function takeNew(state) {
  // The first word says which copy this page was opened from.  A page from the server
  // itself, on a first visit, is of the build whose copy is then made.
  if (mine === undefined) mine = state.used;
  if (mine === null && state.build) mine = state.build;
  if (!mine || !state.build || state.build === mine) return;
  if (performance.now() - shown > SOON) return;
  // Once for a build, whatever happens: a page that opened itself again for ever would be worse than an old one.
  try {
    if (sessionStorage.getItem(TAKEN) === state.build) return;
    sessionStorage.setItem(TAKEN, state.build);
  } catch { /* no storage: the page opened again is of this build, and asks no more */ }
  location.reload();
}

function wire() {
  if (wired || !sw) return;
  wired = true;
  sw.addEventListener('message', (ev) => {
    const state = ev.data && ev.data.state;
    if (!state) return;
    for (const hear of hearers) hear(state);
    takeNew(state);
  });
  // A worker that takes this page over, the first there has been or a new one, is asked
  // at once: which is also what has it make its first copy (sw.js, activate).
  sw.addEventListener('controllerchange', () => ask(false));
  // Shown again: come back to, or kept whole by the browser and shown on the way back.
  const again = () => { shown = performance.now(); ask(true); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') again(); });
  addEventListener('pageshow', (ev) => { if (ev.persisted) again(); });
  sw.startMessages();
  ask(false);
}

/** Registers the worker, where one can run: once the page has loaded, which comes first. */
export function keepCopy() {
  if (!sw) return;
  wire();
  const go = () => sw.register(new URL('../sw.js', import.meta.url)).catch(() => { /* a private window: no copy */ });
  if (document.readyState === 'complete') go();
  else addEventListener('load', go, { once: true });
}

/**
 * Calls say({ build, rev, made, reached }) whenever how things stand is known anew, and
 * keeps <html data-net> at "on" or "off" by it.  `build`, `rev` and `made` are the copy
 * kept on this device, null where there is none.  `reached` is whether the site
 * answered the worker when last asked, not the browser's word on the network, which can
 * be wrong either way; it is the browser's only where no worker has the page.  Asked
 * anew when the browser's word changes, and, as on every page, when it is shown again.
 */
export function watch(say) {
  const hear = (state) => {
    const reached = state.reached ?? navigator.onLine !== false;
    document.documentElement.dataset.net = reached ? 'on' : 'off';
    say({ ...state, reached });
  };
  const browser = () => hear({ build: null, rev: null, made: null, reached: null });
  const unheard = () => { if (!(sw && sw.controller)) browser(); };
  hearers.push(hear);
  wire();
  addEventListener('online', () => { if (!ask(true)) browser(); });
  addEventListener('offline', () => { if (!ask(true)) browser(); });
  document.addEventListener('visibilitychange', unheard);
  unheard();
}

// ---- The offer to install ---------------------------------------------------------

const INSTALL = 'install';       // localStorage: 'offered', the browser made its offer here; 'no', the cross was tapped; 'done'

/**
 * The line over the home page's header (index.html .appban), shown by <html
 * data-install>: in a browser's tab only, never in the installed app, and never again
 * once its cross was tapped.  Chrome says when the site can be installed
 * (beforeinstallprompt), and its offer is kept for the button.  An iPhone or iPad says
 * nothing and has no offer to keep: there the line is shown until its cross is tapped,
 * and the button calls how(), for the page to say how it is done by hand.
 * shared/theme-early.js shows the line before the page is drawn where it was shown on
 * the last one, so that it does not push the page down after.
 */
export function installOffer(ban, how) {
  const root = document.documentElement;
  const inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const known = () => { try { return localStorage.getItem(INSTALL); } catch { return null; } };
  const keep = (v) => { try { if (v) localStorage.setItem(INSTALL, v); else localStorage.removeItem(INSTALL); } catch { /* until the page goes */ } };
  const show = (on) => { if (!on) delete root.dataset.install; else if (!root.dataset.install) root.dataset.install = '1'; };
  let offer = null;

  addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();                 // not the browser's own banner: the page's line
    offer = ev;
    if (!inApp && known() !== 'no') { keep('offered'); show(true); }
  });
  addEventListener('appinstalled', () => { offer = null; keep('done'); show(false); });

  ban.querySelector('.abgo').addEventListener('click', () => {
    if (!offer) { how(); return; }
    offer.prompt();
    // The offer is spent either way.  Taken, 'done'; refused in the browser's own
    // dialog, the line goes until the browser offers again.
    offer.userChoice.then((choice) => {
      offer = null;
      keep(choice && choice.outcome === 'accepted' ? 'done' : null);
      show(false);
    });
  });
  ban.querySelector('.abno').addEventListener('click', () => { keep('no'); show(false); });

  // Shown by the early script's guess, and the offer has not come: it is not coming
  // (installed since, or refused in the browser's dialog).
  if (root.dataset.install === '1') {
    setTimeout(() => {
      if (offer || root.dataset.install !== '1') return;
      keep(null);
      show(false);
    }, 4000);
  }
}
