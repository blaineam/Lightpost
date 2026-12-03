#!/bin/bash
# Packs the Helper app into a styled disk image: Lightpost's own picture behind the icons and an
# arrow from the app to Applications.
#   helper-app/dmg/build-dmg.sh "Lightpost Helper.app" lightpost-helper-mac-apple-silicon.dmg ["Developer ID hash"]
# With a signing identity the image itself is signed too (the app inside is signed by the build).
# Notarizing the image is the release workflow's next step. Needs a Mac with a desktop session:
# Finder lays the window out.
set -euo pipefail

APP="${1:?Say which .app}"
OUT="${2:?Say where the .dmg goes}"
IDENTITY="${3:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"
NAME="Lightpost Helper"
APP_NAME="$(basename "$APP")"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

swift "$HERE/background.swift" "$WORK"
tiffutil -cathidpicheck "$WORK/background.png" "$WORK/background@2x.png" -out "$WORK/background.tiff"

SIZE_MB=$(( $(du -sm "$APP" | cut -f1) + 20 ))
hdiutil create -size "${SIZE_MB}m" -fs HFS+ -volname "$NAME" -ov "$WORK/rw.dmg" > /dev/null
ATTACH="$(hdiutil attach "$WORK/rw.dmg" -readwrite -noverify -noautoopen)"
DEVICE="$(echo "$ATTACH" | grep -o '^/dev/disk[0-9]*' | head -1)"
MOUNT="$(echo "$ATTACH" | grep -o '/Volumes/.*$' | head -1)"
detach() { hdiutil detach "$DEVICE" -force > /dev/null 2>&1 || true; }
trap 'detach; rm -rf "$WORK"' EXIT

ditto "$APP" "$MOUNT/$APP_NAME"
ln -s /Applications "$MOUNT/Applications"
mkdir "$MOUNT/.background"
cp "$WORK/background.tiff" "$MOUNT/.background/background.tiff"

# Finder lays the window out and remembers it in the image's .DS_Store.
osascript <<APPLESCRIPT
tell application "Finder"
  tell disk "$NAME"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {100, 100, 760, 500}
    set options to the icon view options of container window
    set arrangement of options to not arranged
    set icon size of options to 112
    set text size of options to 13
    set background picture of options to file ".background:background.tiff"
    set position of item "$APP_NAME" of container window to {170, 200}
    set position of item "Applications" of container window to {490, 200}
    update without registering applications
    delay 2
    close
  end tell
end tell
APPLESCRIPT

# Finder writes its layout to .DS_Store a moment after the window closes.
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -f "$MOUNT/.DS_Store" ] && break; sleep 1; done
[ -f "$MOUNT/.DS_Store" ] || { echo "Finder did not save the window layout." >&2; exit 1; }
chmod -Rf go-w "$MOUNT" 2>/dev/null || true
sync
detach
sleep 1

rm -f "$OUT"
hdiutil convert "$WORK/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$OUT" > /dev/null
if [ -n "$IDENTITY" ]; then
  codesign --force --sign "$IDENTITY" --timestamp "$OUT"
fi
echo "Made $OUT"
