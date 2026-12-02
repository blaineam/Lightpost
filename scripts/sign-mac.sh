#!/bin/bash
# Signs the given Mac programs with a Developer ID certificate and has Apple notarize them.
#   IDENTITY="Developer ID Application" ASC_API_KEY_ID=... ASC_API_ISSUER_ID=... \
#   ASC_API_KEY_PATH=/path/AuthKey.p8 scripts/sign-mac.sh program [program...]
# Used by the release workflow and by scripts/notarize-helper.sh.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
IDENTITY="${IDENTITY:?Set IDENTITY}"
KEY_ID="${ASC_API_KEY_ID:?Set ASC_API_KEY_ID}"
ISSUER="${ASC_API_ISSUER_ID:?Set ASC_API_ISSUER_ID}"
KEY_PATH="${ASC_API_KEY_PATH:?Set ASC_API_KEY_PATH}"
[ -f "$KEY_PATH" ] || { echo "No API key file at $KEY_PATH" >&2; exit 1; }

for program in "$@"; do
  chmod +x "$program"
  # Cross-built programs carry no usable signature; start clean, then sign with the hardened runtime.
  codesign --remove-signature "$program" 2>/dev/null || true
  codesign --force --timestamp --options runtime --entitlements "$HERE/helper-entitlements.plist" --sign "$IDENTITY" "$program"
  codesign --verify --strict --verbose=2 "$program"
  zip="$(mktemp -d)/$(basename "$program").zip"
  ditto -c -k --keepParent "$program" "$zip"
  xcrun notarytool submit "$zip" --key "$KEY_PATH" --key-id "$KEY_ID" --issuer "$ISSUER" --wait
  rm -f "$zip"
done
