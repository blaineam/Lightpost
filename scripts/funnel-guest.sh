#!/bin/sh
# Runs one of the browser scripts (scripts/funnel-capture.mjs or scripts/funnel-review.mjs) inside a throwaway container on the NAS
# (never on this Mac) and unpacks what it writes here.
#   scripts/funnel-guest.sh <script.mjs> <out-dir> [extra arguments for the script]
# Needs ssh access to the NAS host named `fort` and the node image there; nothing is left running.
set -eu
SCRIPT="$1"; OUT="${2:-funnel-shots}"; shift 2 || true; ARGS="$*"
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
cd "$(dirname "$0")/.."
COPYFILE_DISABLE=1 tar czf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.wrangler --exclude=soren-artifacts . |
  DOCKER_HOST=ssh://fort docker run --rm -i -e ENGINE -e STUDIO_LOCAL -e STUDIO_URL -e FUNNEL_BASE node:24-bookworm sh -c '
    set -e
    mkdir /w && cd /w && tar xzf - >&2
    npm i --no-save --no-audit --no-fund @playwright/test axe-core >&2
    npx playwright install --with-deps chromium webkit >&2
    node scripts/$0 /w/out $1 >&2
    tar czf - -C /w/out .
  ' "$SCRIPT" "$ARGS" | tar xzf - -C "$OUT"
