#!/bin/sh
# Copies the site from this checkout to the server.  No root is needed there: the
# directory belongs to the login user (deploy/README.md, the one-time setup).
#
#     deploy/deploy.sh         run the tests, copy, say what is now served
#     deploy/deploy.sh -n      say what would be copied and removed, and change nothing
#
# After the files, the list of them, build.json: what the service worker of a browser
# that has the site as an app keeps its copy by (sw.js, tools/build-list.mjs).  Last, so
# that the list never names a file that is not there yet; a browser that asks in the
# seconds between finds the list before, and files that are not that list's, keeps the
# copy it has, and asks again at the next page.  The list is made here and sent from a
# temporary directory: it is never in the checkout.
#
# DEPLOY_HOST (default van) and DEPLOY_DIR (default /var/www/physics) say where.

set -eu
cd "$(dirname "$0")/.."

HOST="${DEPLOY_HOST:-van}"
DIR="${DEPLOY_DIR:-/var/www/physics}"
DRY=""
[ "${1:-}" = "-n" ] && DRY="--dry-run"

# What goes out is the working tree, not the last commit: say so when they differ.
if [ -n "$(git status --porcelain)" ]; then
    echo "deploy: note: the working tree has changes that are not committed" >&2
fi

npm test --silent

REV="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
[ -n "$(git status --porcelain)" ] && REV="$REV+changes"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
node tools/build-list.mjs "$REV" > "$TMP/build.json"
BUILD="$(sed -n 's/^ *"build": "\(.*\)",$/\1/p' "$TMP/build.json")"

# -rlt and a fixed mode, not -a: the server's files are the login user's, 644 and 755,
# whatever this machine's umask made of them.  --delete-excluded: a file that a new line
# in rsync-filter excludes is removed from the server, not left there.
rsync -rlt --itemize-changes --chmod=D755,F644 --delete --delete-excluded \
      --filter="merge deploy/rsync-filter" $DRY ./ "$HOST:$DIR/"

if [ -n "$DRY" ]; then
    echo "deploy: the list would be of build $BUILD"
    exit 0
fi

rsync -t --chmod=F644 "$TMP/build.json" "$HOST:$DIR/build.json"
ssh "$HOST" "printf '%s %s\n' '$REV' \"\$(date -u +%Y-%m-%dT%H:%M:%SZ)\" > '$DIR/version.txt'"
echo "deploy: $HOST:$DIR is now $REV, build $BUILD"
