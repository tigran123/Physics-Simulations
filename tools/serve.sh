#!/bin/sh
# Serves the site from this checkout, for a look by hand: http://127.0.0.1:8000/
# The pages are ES modules, which a browser will not load from file://, so some server
# is needed; any static one does.  tools/shot.mjs --keep is the same thing with the real
# site's Content-Security-Policy on.
cd "$(dirname "$0")/.." || exit 1
exec python3 -m http.server "${1:-8000}" --bind 127.0.0.1
