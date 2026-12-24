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
- **The physics has no DOM in it.** `emrad/js/physics/` is imported by the browser and by
  Node alike, and every formula in it has a test in `emrad/tests/` against a closed form.
- The pages do not load from `file://` (ES modules). Serve them: `tools/serve.sh`.

## Checking a change

    npm test                                             # physics, in Node
    node tools/shot.mjs /emrad/ --wait 1500 --shot out/x.png   # then look at the picture

`shot.mjs` exits 1 if the page logged an error. Its header lists what it can do (drag,
click, keys, evaluate an expression). `out/` is not committed.

## Deploying

Pushed from the workstation, not pulled: `deploy/deploy.sh` (`-n` for a dry run) copies
what `deploy/rsync-filter` lets through to `van:/var/www/physics/`. No root is needed for
that. The nginx site and the certificate were set up once; `deploy/README.md` says how.
