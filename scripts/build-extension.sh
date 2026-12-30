#!/usr/bin/env bash
# Builds the browser extension for Chrome/Edge and Firefox. Only the manifest differs. Needs: python3.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"

build() { # manifest, folder, archive
  rm -rf "$DIST/$2"
  mkdir -p "$DIST/$2"
  cp -r "$ROOT/extension/." "$DIST/$2/"
  rm "$DIST/$2"/manifest*.json
  cp "$ROOT/extension/$1" "$DIST/$2/manifest.json"
  rm -f "$DIST/$3"
  (cd "$DIST/$2" && python3 -m zipfile -c "$DIST/$3" *)
  echo "$DIST/$3"
}

build manifest.json extension-chrome soundcloud-mini-player-chrome.zip
build manifest-firefox.json extension-firefox soundcloud-mini-player-firefox.xpi

echo
echo "Chrome/Edge: chrome://extensions -> Developer mode -> Load unpacked -> $DIST/extension-chrome"
echo "Firefox:     about:debugging -> Load Temporary Add-on -> $DIST/extension-firefox/manifest.json"
echo "             (to install it for good, upload the .xpi to addons.mozilla.org to be signed)"
