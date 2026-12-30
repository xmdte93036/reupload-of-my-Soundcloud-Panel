#!/usr/bin/env bash
# Builds the app and packs it as an AppImage in release/.
# Needs: blood, clang, lld, libgtk-3-dev and appimagetool (github.com/AppImage/appimagetool/releases).
set -euo pipefail

cd "$(dirname "$0")/.."
VERSION="$(sed -n 's/.*version: "\(.*\)".*/\1/p' blood/package.blood)"
OUT="release/SoundCloud Mini Player-$VERSION.AppImage"
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT

(cd blood && blood test && blood build player.main -o ../soundcloud-mini-player)

cp soundcloud-mini-player "$DIR/AppRun"
cp -r assets "$DIR/"
cp assets/icon128.png "$DIR/soundcloud-mini-player.png"
cat > "$DIR/soundcloud-mini-player.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=SoundCloud Mini Player
Exec=AppRun
Icon=soundcloud-mini-player
Categories=AudioVideo;Player;
DESKTOP

chmod -R a+rX "$DIR" # mktemp makes it private, and other users run the AppImage too
mkdir -p release
ARCH=x86_64 appimagetool "$DIR" "$OUT.new"
mv -f "$OUT.new" "$OUT" # a running copy keeps the old file
echo "$OUT"
