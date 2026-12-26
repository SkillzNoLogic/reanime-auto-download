#!/usr/bin/env bash
# Build the release files for every browser into dist/.
# Usage: CRX_KEY=/path/to/key.pem CHROME=/path/to/chrome tools/package.sh
# Without CRX_KEY the .crx files are skipped. Never commit the key: it fixes the extension id.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/dist"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
FILES=(manifest.json background.js content-anime.js content-anime.css content-flix.js content-flix-main.js popup.html popup.css popup.js icons)
VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$ROOT/manifest.json")"
MOZ_VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$ROOT/mozilla/manifest.json")"
[ "$VERSION" = "$MOZ_VERSION" ] || { echo "Version mismatch: $VERSION vs $MOZ_VERSION" >&2; exit 1; }

rm -rf "$DIST"
for browser in chrome opera firefox zen; do
  case "$browser" in
    chrome)  src="$ROOT";         from=Chrome;  to=Chrome ;;
    opera)   src="$ROOT";         from=Chrome;  to=Opera ;;
    firefox) src="$ROOT/mozilla"; from=Firefox; to=Firefox ;;
    zen)     src="$ROOT/mozilla"; from=Firefox; to=Zen ;;
  esac
  dir="$DIST/$browser/reanime-auto-download"
  name="reanime-auto-download-v$VERSION-$browser"
  mkdir -p "$dir"
  for file in "${FILES[@]}"; do cp -R "$src/$file" "$dir/"; done
  find "$dir" -name .DS_Store -delete
  # Same code everywhere; only the browser name shown to the user changes.
  if [ "$from" != "$to" ]; then
    perl -pi -e "s/\b$from\b/$to/g" "$dir"/*.js "$dir/popup.html" "$dir/manifest.json"
  fi

  (cd "$DIST/$browser" && zip -qrX "$DIST/$name-unpacked.zip" reanime-auto-download)
  case "$browser" in
    firefox|zen) (cd "$dir" && zip -qrX "$DIST/$name.xpi" .) ;;
    *)
      if [ -n "${CRX_KEY:-}" ]; then
        "$CHROME" --pack-extension="$dir" --pack-extension-key="$CRX_KEY" --user-data-dir="$(mktemp -d)" --no-first-run >/dev/null 2>&1 || true
        [ -f "$dir.crx" ] || { echo "Packing $browser failed" >&2; exit 1; }
        mv "$dir.crx" "$DIST/$name.crx"
      fi ;;
  esac
done
(cd "$DIST" && shasum -a 256 reanime-auto-download-* > SHA256SUMS.txt && cat SHA256SUMS.txt)
