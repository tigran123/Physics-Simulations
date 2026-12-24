# Physics Simulations

The source of <https://physics.ddns.net>: interactive physics simulations that run in the
browser. Static pages in plain HTML, CSS and JavaScript modules. No framework, no packages
to install, no build step, and nothing loaded from other sites. English and Russian.

| Simulator | What it shows |
|---|---|
| [`emrad/`](emrad/) | The electromagnetic field of a moving point charge and its radiation: exact field lines, the field in colour, ten motions from uniform to Vavilov–Cherenkov, numbers in SI or Gaussian units. Several charges too, their fields added: a dipole to pull about, Hertz's dipole shedding loops of field, a pair that parts and meets, a row of sources that makes a beam, a ring that hardly radiates. And beside it, on request, a finger moving the same way on water of a chosen depth: the analogy, and where it fails |

## Running it here

The pages are ES modules, which a browser will not load from `file://`, so a web server is
needed. Any static one does:

    tools/serve.sh            # http://127.0.0.1:8000/

## Tests

    npm test                  # the physics, in Node: node --test "emrad/tests/*.test.js"
    npm run check             # the pages, in headless Chrome: node tools/check.mjs
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/emrad.png

`npm run check` loads every motion of the simulator, fails on anything a page logs as an
error, and compares what the graphics card computes with what the tested JavaScript
computes, point by point: the field, the flux function that the lines of charges on one
axis are drawn from, the pond; and lines followed through the card's grid of the field
with lines followed through the exact field. `tools/shot.mjs` opens one page, can drag the mouse
over it and save a screenshot. Both need Node 22 or later and an installed Chrome, and
nothing else.

## The pictures on the home page

A simulator's card shows the simulator itself, in the theme the reader has chosen, so
there are two pictures, taken from the running page (`bare=1` leaves the controls out):

    for theme in light dark; do
      CHROME_FLAGS=--use-angle=gl-egl node tools/shot.mjs \
        "/emrad/?preset=harmonic&beta=0.6&amp=0.5&bare=1&grid=0&count=24&theme=$theme" \
        --size 720x450 --wait 2200 --shot emrad/thumb-$theme.png
    done

Take them again when the look of the simulator changes.

## Deploying

`deploy/deploy.sh` copies the site to the server with `rsync`. `deploy/README.md` has the
one-time setup of the server.
