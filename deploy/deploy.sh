#!/bin/sh
# Copies the site from this checkout to the server.  No root is needed there: the
# directory belongs to the login user (deploy/README.md, the one-time setup).
#
#     deploy/deploy.sh         run the tests, copy, say what is now served
#     deploy/deploy.sh -n      say what would be copied and removed, and change nothing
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

# -rlt and a fixed mode, not -a: the server's files are the login user's, 644 and 755,
# whatever this machine's umask made of them.  --delete-excluded: a file that a new line
# in rsync-filter excludes is removed from the server, not left there.
rsync -rlt --itemize-changes --chmod=D755,F644 --delete --delete-excluded \
      --filter="merge deploy/rsync-filter" $DRY ./ "$HOST:$DIR/"

[ -n "$DRY" ] && exit 0

REV="$(git rev-parse --short HEAD 2>/dev/null || echo unknown)"
[ -n "$(git status --porcelain)" ] && REV="$REV+changes"
ssh "$HOST" "printf '%s %s\n' '$REV' \"\$(date -u +%Y-%m-%dT%H:%M:%SZ)\" > '$DIR/version.txt'"
echo "deploy: $HOST:$DIR is now $REV"
