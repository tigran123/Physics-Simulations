# Physics Simulations: notes for whoever works on it

The site `https://physics.ddns.net`, on van. The repository's root is the site's root: a
home page that lists the simulators, and one folder per simulator: `emrad/` (the field of
a moving charge) and `wigner/` (phase space, classical and quantum). What two simulators
need is in `shared/`: the frame of a simulator's page (`sim.css`), the languages, the
themes, the transform, the number formatting, the explanation cards. And the site is an
app: `manifest.json`, and a service worker, `sw.js`, at the root.

## Rules of the house

- **No dependencies.** Plain HTML, CSS and ES modules. No framework, no npm packages (the
  `package.json` is there for `"type": "module"` and three scripts), no build step, and
  nothing fetched from another host: no fonts, no CDN, no analytics.
- **The Content-Security-Policy is `default-src 'self'`.** So no inline `<script>`, no
  inline `<style>`, no `style="…"` in markup. Styles go in the CSS files; JavaScript may
  set `element.style`. `tools/shot.mjs` serves the pages under the same policy.
- **Two languages, always.** Every readable text is in a strings table (`strings.js` for
  the home page, `<simulator>/js/strings.js` for a simulator), in English and in Russian,
  and reaches the page through `shared/i18n.js`. A text added in one language is not done.
- **Two themes, light by default.** Page colours are the variables at the top of
  `shared/site.css`, with a `[data-theme="dark"]` override; what a simulator draws on a
  canvas or in a shader takes its colours from a palette with an entry for each theme
  (`<simulator>/js/render/palette.js`), whose `back` must equal `--bg`. No colour is written
  anywhere else. `shared/theme-early.js` is the one script of a page that is not a
  module, so that it runs before the first paint (`sw.js`, the other classic script, is
  no page's). A simulator's card picture comes in both themes:
  `thumb-light.png`, `thumb-dark.png` (how they are made is in `README.md`).
- **The physics has no DOM in it.** `<simulator>/js/physics/` is imported by the browser
  and by Node alike, and every formula in it has a test in `<simulator>/tests/` against a
  closed form.
- The pages do not load from `file://` (ES modules). Serve them: `tools/serve.sh`.

## Checking a change

    npm test                                             # physics, in Node
    npm run check                                        # every motion and scene, in headless Chrome
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/x.png   # then look at the picture

`npm run check` is `tools/check.mjs` (the field simulator), then `tools/check-wigner.mjs`
(phase space), then `tools/check-app.mjs` (the site as an app); each can be run alone.

`npm run check` is the one that catches a shader that has drifted from the JavaScript it
copies: `emrad/js/render/shaders.js` is `physics/retarded.js` and `physics/field.js` over
again in GLSL, and `FieldMap.selftest()` compares the two at 2,500 points. A change to
either side is not done until it passes. There are two shaders, the exact field and the
history integral (for a charge faster than light in a medium), and the check covers both.
In the shader, never differentiate a position:
32-bit floats over a step of 1/64 turn rounding into a false acceleration (the comment on
`between()` has the story).

The pond beside the field is a third such pair: `render/pondshaders.js` is
`physics/water.js` and `shared/fft.js` in GLSL, and `PondMap.selftest()` runs one script
through both and compares the surfaces; the check runs it whichever of the two the page
has chosen to keep its pond in. And in those shaders, never take a sine, a cosine or an
exponential: they come from JavaScript in a small texture. A card's own sine may be good
to three figures only (the software renderer's is), and the transform compounds it.

## Several charges

A motion is a scene (`emrad/js/physics/presets.js`): one part or up to four, each with a
history and field lines of its own. The first is the lead: `sim.hist`, `sim.lines` and
`sim.sign` are its own, and the numbers are about it. Histories keep step: sample j of
one is of the same moment as sample j of another.

- **The field is the sum** (`fieldSum` in `physics/field.js`), in JavaScript and in both
  shaders, and `FieldMap.selftest()` compares the sums.
- **Lines, three ways** (`sim.lineMode`). One charge: `physics/lines.js`, as before.
  Charges on one axis: the curves on which the flux function of `physics/flux.js` is
  constant, drawn by the map's shader. Any others: followed step by step through the
  summed field (`physics/tracer.js`), on a grid of it that the card renders and the
  page reads back. Two more pairs that must agree, and the check holds both: the
  shader's flux function with `flux.js` (in `selftest()`), and lines through the card's
  grid with lines through the exact field (`linesSelftest()`).
- **The map of several charges is two passes**: the field into a picture of its own,
  which may be coarse, and the screen from that picture, lines at the screen's own
  pixels (`SCREEN` in `render/shaders.js`). Lines are never drawn coarser than the screen.
- **Coarser only where it helps.** Whatever makes a picture coarser when frames are slow
  goes by `shared/pace.js`: a trial, undone if the frames got no shorter. A page knows how
  long a frame took, not why.
- **A slider's name is its name in the address**, where `count` is taken (the number of
  lines). A test keeps the names apart.
- **Whatever rewrites a history must clear the undo** (`undo.clear()` in `main.js`), or a
  step back puts back samples of a past that is no longer there. A motion that empties
  its own history is noticed without being told (the history's `epoch`).
- **Far away, reckon from a fixed point, and average over a period.** `physics/farfield.js`
  says why, for each.

## Phase space (`wigner/`)

The Wigner function W(x, p, t) of one particle in one dimension, under quantum mechanics
(Moyal's equation) and beside it under classical (Liouville's), from one first state. The
method, the conventions and several tests are those of the author's own research tool,
`~/python/wignerf` (Python, on graphics cards); that one is only ever read. Hartree atomic
units inside (`physics/units.js`).

- **The quantum state lives on a lattice that is a torus** (`physics/grid.js`), and moves
  by a split step that is exact in each half and reversible to rounding
  (`physics/propagator.js`): a step back is computed, never remembered. Classical and
  quantum differ there in two tables of rates and nothing else.
- **The classical pane is not drawn from that lattice** but by characteristics
  (`physics/characteristics.js`): every point of the picture followed back to where it
  came from. A classical state winds finer than any lattice within a few periods, and a
  lattice then shows negative values and drifting energy, which is the one thing this
  page must not show. The lattice's Liouville stays, for the tests it shares with
  `wignerf`. The numbers and the two densities of the classical pane come from a second
  flock, going forward (the ensemble), not from the picture.
- **Two watches** (`physics/observables.js`, `WATCH`): on the box's edges, and on waves
  too fine for the lattice. A state that is not held (a free packet, a pendulum's part
  that goes over the top) spreads without end along the line, and its W then has fringes
  finer than any lattice: a scene where nothing holds the particle is `open`, and is over
  when its packet comes to the box's end.
- **A box is fitted to its well and packet** (`fit` in `physics/scenes.js`), out to five of
  the packet's widths. Cut closer, it leaks: the outskirts of a packet ride orbits a good
  deal larger than its middle does.
- **From 512 a side the graphics card carries the quantum state**, where there is a card
  that can and is quick enough (`render/card.js`, `render/cardshaders.js`,
  `cardrunner.js`): 512 at the clock's own pace, which JavaScript cannot keep there, and
  1024, 2048 and 4096, which JavaScript cannot run. JavaScript keeps 128 and 256, and
  everything where there is no such card. **The page does not say which of the two does
  the arithmetic**, and nothing is called a preview: precision is a detail of how it is
  built (Tigran, 2026-12-25). `?engine=card` and `?engine=js` in the address force
  either at any size, for the check and for setting the two side by side.
  - **The card is handed what is worked out once, in double** (`physics/cardtables.js`,
    in the pane's worker): the first state, and the propagator's own rates multiplied
    out, so that it turns W by the angles JavaScript does. It keeps W as the propagator
    transforms it, two real lines to a complex one.
  - **On the card a turn is three shears, never a cosine and a sine**, and its inverse
    transform is the forward one undone stage by stage, not the forward one with the
    turns the other way. With cosines and sines in single precision, the transform there
    and back is not quite doing nothing, by a fixed amount that every step repeats: the
    purity, which nothing in the physics moves, fell by three parts in ten million a
    picture, a part in a thousand a minute. Shears are undone exactly whatever their two
    numbers were rounded to (`cardtables.js` has it in full). Do not simplify it back.
  - **The card works in the Plane's own context**, so that W is drawn from the texture it
    lives in and nothing is read back for the picture. The Plane draws between any two
    things the card does: whatever is made there must leave the screen's framebuffer
    bound. A table once had the page's picture painted into it.
  - **The numbers of a card's picture are made of the card's own sums by the `fromSums()`
    that makes JavaScript's** (`physics/observables.js`): the formulas exist once.
  - **The state on the card is the one on the screen**: no pictures are made ahead, as a
    worker makes them. `show(k)` takes it to the moment the page has come to, and
    `reach()` says how far it can be taken in a frame.
  - **A beginning on a lattice larger than 256 is shown at once from one of 256**, made
    on the page, until the worker has made the card's own: a first state for 4096 a side
    takes a second, and a packet being dragged asks for one at every move.
  - **`window.wigner.cardtest()` holds the card to JavaScript**, and the check runs every
    scene so, at 128 a side with `engine=card`: its own card is no card and could not
    get through more. W agrees to some millionths of its greatest value, the numbers to
    better, and both settle on the same steps to a picture.
  - **The current of W is reckoned on the card too**, while it is shown: its chords from
    the worker, the arrows read back as thirty-two by thirty-two numbers, and the turns
    round every lattice square packed sixteen squares to a texel of four bytes, so that
    what comes back says of each square what JavaScript would. `cardtest()` holds the
    arrows to JavaScript's and the standing places to the same square or the next: one
    that lies on a line of the lattice is put on either side of it by a last figure.
- **Nothing is ever thrown away from the quantum state**, so that time reverses exactly
  (on the card, to the rounding of single numbers: two thousand pictures on and as many
  back return the state to five parts in a million).
  Putting W to nothing deep inside walls, where ψ is nothing, was tried: it made the
  Morse well a few times truer and broke the reversal, and was taken out
  (`physics/propagator.js` says so too). The Morse well is the least true of the scenes,
  to a few parts in a thousand after its sixteen periods: a millionth of its packet gets
  free and comes back round the box's edge.
- **How many steps a picture takes is settled by halving** (`calibrate`), and more are
  taken only while they help: a difference that halving the step does not shrink is the
  lattice's or the edge's doing, and steps do not mend it.
- **An engine runs in a worker, one to a pane** (`runner.js`, `worker.js`), but for a
  quantum state the card carries, whose worker makes its tables and no pictures.
  `physics/service.js` is the worker without the worker, so that Node tests it and a page
  without workers runs it (`?worker=0`). The page shows of each pane the picture of the
  same moment, and never asks for more pictures ahead than it keeps, or the ones between
  are lost. `window.wigner.selftest()` makes the picture on the page's own thread and
  compares: they must be equal, not close. The plots against time keep the numbers of
  every picture that arrives, shown or not: a clock run fast shows one in several.
- **A scene is written for an electron**, and serves any mass by a law of scaling
  (`physical()` in `scenes.js`): the potential weaker by the mass, time slower by it.
- **Planck's constant scaled down leaves a packet what it was** (`spec()` in `main.js`
  gives it the width in p of the real constant): the first state is then a mixture, and
  the quantum picture tends to the classical, which is the point of the slider. A cat or
  a level is one wave function, and is made anew with the constant as it stands.
- **Light is made slow by `mc`, a momentum**, to be read against the p axis; the engines
  are told c = mc/m. A scene's own c is for an electron.
- **The current of W** (`physics/current.js`) comes out of Moyal's equation by dividing each
  bracket by the derivative outside it: slopes of chords where the classical current has
  slopes, and a test holds it to ∂W/∂t = −div J. It is reckoned by the engines only while
  it is shown. **A chord that runs up a wall is not taken** (`STEEP`): a fine lattice has
  waves whose chords reach far outside the box, where W is nothing and the lattice holds
  rounding, and the Morse wall's chord there is 10²⁰ on a lattice of 512: the current
  came out as 10¹² where it is a third. Only those far steeper than the potential is
  anywhere in the box are put to nothing, not every chord with an end outside it: the
  box holds ψ to a thousandth only, and those chords' part of the current is that large.
  **Its turns are counted as crossings, with no arctangent** (`crossing`), which a card
  does as JavaScript does. Its standing places are looked for where the current is appreciable
  *nearby*, in blocks, never at the place itself, where it is nothing by definition; and
  a classical current's standing places along a striped W's lines of nothing are no
  places at all, which is why the classical pane's W must be the one nowhere negative.
- **The curve** (`physics/tracer.js`) is the classical engine's: points carried by the
  same area-keeping map, with points put in wherever neighbours part or the curve bends,
  or the polygon would cut its corners and its area would not be the curve's. It grows
  until `MOST_POINTS`; after that it is only carried.
- **The test's Schrödinger equation keeps ψ on a wider line than the box**
  (`tests/schrodinger.js`): ψ falls off as the square root of W does, and a box that
  holds W to a millionth holds ψ to a thousandth.
- A slider's name is its name in the address here too, and a test keeps the names apart.

`shot.mjs` exits 1 if the page logged an error. Its header lists what it can do (drag,
click, keys, evaluate an expression). `out/` is not committed.

Headless Chrome draws WebGL with a software renderer unless told otherwise, which is
right for the check (it runs anywhere) and wrong for judging speed or taking a picture of
the history integral, which is slow on it. On a machine with a graphics card:

    CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs "/emrad/?preset=cherenkov" --wait 2000 --shot out/x.png

## The site as an app

Installed from the browser (`manifest.json`, `display: standalone`), the site opens with
none of the browser's bars, which is what it was made an app for: on a phone they take
the screen from a simulator. And an app must open without a network, so a service worker
(`sw.js`, at the root, which is its scope) keeps a copy of the whole site. `shared/app.js`
is the page's side of it; every page's script calls its `keepCopy()`, and a test holds
them to that.

- **A copy is one build, whole and checked.** The server says what the site is in
  `/build.json`: every file with its SHA-256, and a name for the lot. The worker puts a
  file into a build's cache only once its bytes have that hash, the list last, and only
  then is that the site's copy. A deploy caught half way, or a connection lost, leaves
  the copy before it as it was.
- **The list is rsync's, made at the deploy, and never in the checkout**
  (`tools/build-list.mjs`, `deploy/deploy.sh`). rsync, with the deploy's own filter, says
  which files, so nothing is kept in step by hand when a file or a simulator is added.
  A list served from the checkout would have the worker answer an edited file with its
  copy of it. With no list the worker keeps nothing and passes every request on, which is
  how it is on every server the site is worked on.
- **Every page opened asks the server first**, and waits for the answer, up to `WAIT`, if
  it has a copy to open meanwhile: online, a new deploy is what opens; offline, the copy.
  There is no setting for it. `navigator.onLine` is never consulted: Chrome can say
  offline with the network working.
- **The copy in use changes only when a page is opened**, never under one that is
  loading: a page and all it loads are of one build.
- **A page that is come back to asks too, and opens itself again for a newer build**
  (`takeNew` in `shared/app.js`). An installed app is come back to far more often than
  it is opened, and coming back opens no page: until this was done, the worker fetched
  a deploy and the page on the screen stayed the old one (seen on a phone the day the
  app was made). Only within `SOON` of being opened or shown, when nobody has done
  anything on the page yet; later it is under a reader's hands, and waits to be shown
  again. A simulator's settings are in its address, which is what makes this cheap;
  the time it has run and a path dragged are not, and go.
- **No page fetches a file that may be missing**: `shot.mjs` fails a page on a logged 404,
  and rightly. The worker asks the server, and a page asks the worker (`watch()`).
- **The home page says where it is from**, at its header's right, under the switches:
  the site's address, small, which an installed app, having no address bar, shows
  nowhere else. Not under the title: on a phone the title takes two lines, and the room
  beside its second is free. It is the address
  the page has (`location.host`), not a name written down: `shared/theme-early.js` hands
  it to the stylesheet as `--host`, so that it is there at the first paint.
- **Online means the site in reach.** The disc after that address
  (`<html data-net>`) is the worker's word on whether the server answered when last
  asked, and the browser's word on the network only where no worker has the page. Asked
  again when the browser's word changes and when the page comes back into view.
- **The offer to install is the home page's alone**, a line over its header
  (`<html data-install>`), which `shared/theme-early.js` settles before the first paint,
  from what was known on the last page. An iPhone makes no offer to hang it on, so there
  the line is shown from the start and says how. Headless Chrome makes the offer itself,
  some time after a page has loaded: `check-app.mjs` waits for it before making its own.
- **The manifest is in English, the one text that is**: a browser reads it without the
  page. Its colours are the light theme's `--bg`, and a test holds them to it.
- **The icons are drawn from `shared/icon.svg`** by `tools/icons.mjs`, by hand, after the
  SVG changes; they are committed.
- **A box of its own in a line that wraps may go to the next line by itself.** The disc
  stood after the title at first, an inline-block, and at some widths of the page it
  did, a word joiner before it or not. Its line, the address's, never wraps (`.host` in
  `shared/site.css`).

## Deploying

Pushed from the workstation, not pulled: `deploy/deploy.sh` (`-n` for a dry run) copies
what `deploy/rsync-filter` lets through to `van:/var/www/physics/`, and then the list of
it, `build.json`, last. No root is needed for that. The nginx site and the certificate
were set up once; `deploy/README.md` says how.
