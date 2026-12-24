# Physics Simulations

The source of <https://physics.ddns.net>: interactive physics simulations that run in the
browser. Static pages in plain HTML, CSS and JavaScript modules. No framework, no packages
to install, no build step, and nothing loaded from other sites. English and Russian.

| Simulator | What it shows |
|---|---|
| [`emrad/`](emrad/) | The electromagnetic field of a moving point charge, and its radiation |

## Running it here

The pages are ES modules, which a browser will not load from `file://`, so a web server is
needed. Any static one does:

    tools/serve.sh            # http://127.0.0.1:8000/

## Tests

    npm test                  # the physics, in Node: node --test "emrad/tests/*.test.js"
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/emrad.png

`tools/shot.mjs` opens a page in headless Chrome, can drag the mouse over it and save a
screenshot, and reports any error the page logged. It needs Node 22 or later and an
installed Chrome, and nothing else.

## Deploying

`deploy/deploy.sh` copies the site to the server with `rsync`. `deploy/README.md` has the
one-time setup of the server.
