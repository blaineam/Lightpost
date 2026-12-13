#!/bin/sh
# Runs Playwright specs inside a throwaway container on the NAS (never on this Mac).
#   scripts/e2e-guest.sh "<playwright arguments>"        e.g. scripts/e2e-guest.sh "funnel hosted --project=chromium"
# Needs ssh access to the NAS host named `fort`; nothing is left running.
set -eu
cd "$(dirname "$0")/.."
COPYFILE_DISABLE=1 tar czf - --exclude=node_modules --exclude=.git --exclude=dist --exclude=.wrangler --exclude=soren-artifacts . |
  DOCKER_HOST=ssh://fort docker run --rm -i node:24-bookworm sh -c '
    set -e
    mkdir /w && cd /w && tar xzf - 2>/dev/null
    npm ci --no-audit --no-fund >/dev/null 2>&1
    npx playwright install --with-deps chromium firefox webkit >/dev/null 2>&1
    CI=1 npx playwright test $0 2>&1
  ' "$1"
