#!/usr/bin/env bash
# Puts the window and the pages together in release/.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. ../app.env
[ -f pages/about.json ] || { echo "Run npm run pages first."; exit 1; }
node_modules/.bin/electron-packager . "$SLUG" --platform=linux --arch=x64 --out=release --overwrite --asar \
  --ignore='^/(?!(src|art|pages|colony\.css|LICENSE|package\.json)(/|$))'
# Chromium's own texts in 50 languages. The pages bring their own translations.
find "release/$SLUG-linux-x64/locales" -name '*.pak' ! -name 'en-US.pak' -delete
