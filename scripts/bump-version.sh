#!/usr/bin/env bash
# Sets the version of the Linux app, the Windows app and the browser extension. Usage: ./scripts/bump-version.sh 4.1.0
set -euo pipefail

NEW="${1:?usage: bump-version.sh <version>  (e.g. 4.1.0)}"
[[ "$NEW" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Expected MAJOR.MINOR.PATCH, got '$NEW'" >&2; exit 1; }

cd "$(dirname "$0")/.."
sed -i -E "s/^(  \"version\": )\"[0-9.]+\"/\1\"$NEW\"/" extension/manifest.json extension/manifest-firefox.json package.json
sed -i -E "s/(version[ :=]+)\"[0-9.]+\"/\1\"$NEW\"/" blood/package.blood
grep -H version extension/manifest*.json package.json blood/package.blood | grep -v -e manifest_version -e min
