#!/bin/bash
# Signs and notarizes the two Mac programs of a Helper release, then replaces them
# (and the checksums) on that release. Run on a Mac that has a "Developer ID
# Application" certificate and an App Store Connect API key:
#
#   ASC_API_KEY_ID=... ASC_API_ISSUER_ID=... scripts/notarize-helper.sh helper-v0.2.0
#
# The key file is read from ~/.appstoreconnect/private_keys/AuthKey_<id>.p8, or from
# ASC_API_KEY_PATH. Nothing secret is written anywhere.
set -euo pipefail

TAG="${1:?Say which release, like helper-v0.2.0}"
REPO="${REPO:-blaineam/lightpost}"
IDENTITY="${SIGN_IDENTITY:-Developer ID Application}"
KEY_ID="${ASC_API_KEY_ID:?Set ASC_API_KEY_ID}"
ISSUER="${ASC_API_ISSUER_ID:?Set ASC_API_ISSUER_ID}"
KEY_PATH="${ASC_API_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_${KEY_ID}.p8}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

[ -f "$KEY_PATH" ] || { echo "No API key file at $KEY_PATH" >&2; exit 1; }
gh release download "$TAG" --repo "$REPO" --dir "$WORK" --pattern 'lightpost-helper-*'
cd "$WORK"

for name in lightpost-helper-mac-apple-silicon lightpost-helper-mac-intel; do
  chmod +x "$name"
  # Cross-built programs carry no usable signature; start clean, then sign with the hardened runtime.
  codesign --remove-signature "$name" 2>/dev/null || true
  codesign --force --timestamp --options runtime --entitlements "$HERE/helper-entitlements.plist" --sign "$IDENTITY" "$name"
  codesign --verify --strict --verbose=2 "$name"
  ditto -c -k --keepParent "$name" "$name.zip"
  xcrun notarytool submit "$name.zip" --key "$KEY_PATH" --key-id "$KEY_ID" --issuer "$ISSUER" --wait
  rm "$name.zip"
done

# The checksums cover every program, so rebuild them from what is on the release.
gh release download "$TAG" --repo "$REPO" --dir "$WORK" --pattern 'lightpost-helper-linux-*' --pattern 'lightpost-helper-windows-*' --clobber
shasum -a 256 lightpost-helper-* > SHA256SUMS.txt
gh release upload "$TAG" --repo "$REPO" --clobber lightpost-helper-mac-apple-silicon lightpost-helper-mac-intel SHA256SUMS.txt
echo "Notarized the Mac programs on $TAG."
