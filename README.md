# Physics Simulations

The source of <https://physics.ddns.net>: interactive physics simulations that run in the
browser. Static pages in plain HTML, CSS and JavaScript modules. No framework, no packages
to install, no build step, and nothing loaded from other sites. English and Russian.

| Simulator | What it shows |
|---|---|
| [`emrad/`](emrad/) | The electromagnetic field of a moving point charge and its radiation: exact field lines, the field in colour, ten motions from uniform to Vavilov–Cherenkov, numbers in SI or Gaussian units. Several charges too, their fields added: a dipole to pull about, Hertz's dipole shedding loops of field, a pair that parts and meets, a row of sources that makes a beam, a ring that hardly radiates. And beside it, on request, a finger moving the same way on water of a chosen depth: the analogy, and where it fails |
| [`wigner/`](wigner/) | Phase space, classical and quantum: the Wigner function of a particle carried by quantum mechanics and, beside it, by classical mechanics from the same beginning. Eight scenes (free, a harmonic and a quartic well, a double well, a pendulum, a hill, a Morse well, a free relativistic packet); packets, cat states, mixtures and levels to begin from; a closed curve carried by the classical flow, its area kept, which is Liouville's theorem; the current that carries W, with the places where it stands still; Planck's constant to scale down toward the classical limit; time run forward and back; atomic or SI units. The quantum state is computed on a lattice by the split-operator method of Cabrera, Bondar, Jacobs and Rabitz (from 512 places a side up to 4096, on the graphics card, where there is one that can), the classical one by following every point of the picture back along its trajectory |

## As an app

The site can be installed, from the home page's own line or from the browser's menu, and
then opens as an app: with none of the browser's bars, which on a phone leaves the whole
screen to a simulator, and without a network. A service worker (`sw.js`) keeps a copy of
the site for that. Whenever a page is opened, or the app come back to, with the site in
reach, it asks whether the copy is still the site's, and takes what has changed; there
is nothing to set. The home
page says how things stand: in its header the site's address, and after that a green
disc while the site is reached, a red ring while it is not; and in its footer the
version this device keeps.

## Running it here

The pages are ES modules, which a browser will not load from `file://`, so a web server is
needed. Any static one does:

    tools/serve.sh            # http://127.0.0.1:8000/

## Tests

    npm test                  # the physics, in Node: node --test "*/tests/*.test.js"
    npm run check             # the pages, in headless Chrome: tools/check.mjs, tools/check-wigner.mjs, tools/check-app.mjs
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/emrad.png

`npm run check` loads every motion of the simulator, fails on anything a page logs as an
error, and compares what the graphics card computes with what the tested JavaScript
computes, point by point: the field, the flux function that the lines of charges on one
axis are drawn from, the pond; and lines followed through the card's grid of the field
with lines followed through the exact field. `tools/shot.mjs` opens one page, can drag the mouse
over it and save a screenshot. Both need Node 22 or later and an installed Chrome, and
nothing else.

For the phase-space simulator the tests go to the physics by two roads: closed forms (a
coherent state's return, the transparency of a 1/cosh² hill, the revival time of a Morse
packet, the Wigner functions of cat states), and an independent solution of the
Schrödinger equation whose Wigner transform the lattice must reproduce, step for step.
Its check compares the picture a worker sends with the same picture made on the page, and
a state carried by the graphics card with the same state carried by JavaScript.

The third check is of the site as an app: the service worker keeps a copy of the site as
a deploy would leave it, opens every page from it with the server gone, takes a new
deploy at the next page opened, and leaves its copy alone when a deploy is caught half
way. It needs `rsync` as well, which says what the site is, as it does for a deploy.

## The pictures on the home page

A simulator's card shows the simulator itself, in the theme the reader has chosen, so
there are two pictures, taken from the running page (`bare=1` leaves the controls out):

    for theme in light dark; do
      CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs \
        "/emrad/?preset=harmonic&beta=0.6&amp=0.5&bare=1&grid=0&count=24&theme=$theme" \
        --size 720x450 --wait 2200 --shot emrad/thumb-$theme.png
    done

And for the phase-space simulator (`at` is the picture to stop at, `zoom` shows the
middle of the box closer):

    for theme in light dark; do
      CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs \
        "/wigner/?scene=quartic&bare=1&zoom=1.6&at=420&theme=$theme" \
        --size 720x450 --wait 7000 --shot wigner/thumb-$theme.png
    done

Take them again when the look of a simulator changes.

## The app's icons

`shared/icon.svg` is the icon, and a browser's tab takes it as it is. An installed app
wants PNGs, which `tools/icons.mjs` draws from it with headless Chrome: two with the
tile's corners clear, one out to the edges for Android to cut to its launcher's shape,
and one for an iPhone's home screen. After changing the SVG:

    node tools/icons.mjs

## Deploying

`deploy/deploy.sh` copies the site to the server with `rsync`, and then a list of its
files with their hashes, `build.json`, which the service worker keeps its copy by.
`deploy/README.md` has the one-time setup of the server.
