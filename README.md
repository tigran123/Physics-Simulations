# Physics Simulations

The source of <https://physics.ddns.net>: interactive physics simulations that run in the
browser. Static pages in plain HTML, CSS and JavaScript modules. No framework, no packages
to install, no build step, and nothing loaded from other sites. English and Russian.

| Simulator | What it shows |
|---|---|
| [`emrad/`](emrad/) | The electromagnetic field of a moving point charge and its radiation: exact field lines, the field in colour, ten motions from uniform to Vavilov–Cherenkov, numbers in SI or Gaussian units |

## Running it here

The pages are ES modules, which a browser will not load from `file://`, so a web server is
needed. Any static one does:

    tools/serve.sh            # http://127.0.0.1:8000/

## Tests

    npm test                  # the physics, in Node: node --test "emrad/tests/*.test.js"
    npm run check             # the pages, in headless Chrome: node tools/check.mjs
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/emrad.png

`npm run check` loads every motion of the simulator, fails on anything a page logs as an
error, and compares the field the graphics card computes with the field the tested
JavaScript computes, point by point. `tools/shot.mjs` opens one page, can drag the mouse
over it and save a screenshot. Both need Node 22 or later and an installed Chrome, and
nothing else.

## Deploying

`deploy/deploy.sh` copies the site to the server with `rsync`. `deploy/README.md` has the
one-time setup of the server.
