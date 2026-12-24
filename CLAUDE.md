# Physics Simulations: notes for whoever works on it

The site `https://physics.ddns.net`, on van. The repository's root is the site's root: a
home page that lists the simulators, and one folder per simulator. `emrad/` is the first.

## Rules of the house

- **No dependencies.** Plain HTML, CSS and ES modules. No framework, no npm packages (the
  `package.json` is there for `"type": "module"` and three scripts), no build step, and
  nothing fetched from another host: no fonts, no CDN, no analytics.
- **The Content-Security-Policy is `default-src 'self'`.** So no inline `<script>`, no
  inline `<style>`, no `style="…"` in markup. Styles go in the CSS files; JavaScript may
  set `element.style`. `tools/shot.mjs` serves the pages under the same policy.
- **Two languages, always.** Every readable text is in a strings table (`strings.js` for
  the home page, `emrad/js/strings.js` for the simulator), in English and in Russian, and
  reaches the page through `shared/i18n.js`. A text added in one language is not done.
- **Two themes, light by default.** Page colours are the variables at the top of
  `shared/site.css`, with a `[data-theme="dark"]` override; what a simulator draws on a
  canvas or in a shader takes its colours from a palette with an entry for each theme
  (`emrad/js/render/palette.js`), whose `back` must equal `--bg`. No colour is written
  anywhere else. `shared/theme-early.js` is the one script that is not a module, so that
  it runs before the first paint. A simulator's card picture comes in both themes:
  `thumb-light.png`, `thumb-dark.png` (how they are made is in `README.md`).
- **The physics has no DOM in it.** `emrad/js/physics/` is imported by the browser and by
  Node alike, and every formula in it has a test in `emrad/tests/` against a closed form.
- The pages do not load from `file://` (ES modules). Serve them: `tools/serve.sh`.

## Checking a change

    npm test                                             # physics, in Node
    npm run check                                        # every motion, in headless Chrome
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/x.png   # then look at the picture

`npm run check` is the one that catches a shader that has drifted from the JavaScript it
copies: `emrad/js/render/shaders.js` is `physics/retarded.js` and `physics/field.js` over
again in GLSL, and `FieldMap.selftest()` compares the two at 2,500 points. A change to
either side is not done until it passes. There are two shaders, the exact field and the
history integral (for a charge faster than light in a medium), and the check covers both.
In the shader, never differentiate a position:
32-bit floats over a step of 1/64 turn rounding into a false acceleration (the comment on
`between()` has the story).

The pond beside the field is a third such pair: `render/pondshaders.js` is
`physics/water.js` and `physics/fft.js` in GLSL, and `PondMap.selftest()` runs one script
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
  goes by `render/pace.js`: a trial, undone if the frames got no shorter. A page knows how
  long a frame took, not why.
- **A slider's name is its name in the address**, where `count` is taken (the number of
  lines). A test keeps the names apart.
- **Whatever rewrites a history must clear the undo** (`undo.clear()` in `main.js`), or a
  step back puts back samples of a past that is no longer there. A motion that empties
  its own history is noticed without being told (the history's `epoch`).
- **Far away, reckon from a fixed point, and average over a period.** `physics/farfield.js`
  says why, for each.

`shot.mjs` exits 1 if the page logged an error. Its header lists what it can do (drag,
click, keys, evaluate an expression). `out/` is not committed.

Headless Chrome draws WebGL with a software renderer unless told otherwise, which is
right for the check (it runs anywhere) and wrong for judging speed or taking a picture of
the history integral, which is slow on it. On a machine with a graphics card:

    CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs "/emrad/?preset=cherenkov" --wait 2000 --shot out/x.png

## Deploying

Pushed from the workstation, not pulled: `deploy/deploy.sh` (`-n` for a dry run) copies
what `deploy/rsync-filter` lets through to `van:/var/www/physics/`. No root is needed for
that. The nginx site and the certificate were set up once; `deploy/README.md` says how.
