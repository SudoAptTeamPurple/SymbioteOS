#!/usr/bin/env bash
# Makes the phone's font files from the desktop browser's web fonts. Needs: pip install fonttools brotli
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
from=../symbiote-browser/start/fonts to=assets/fonts
mkdir -p "$to"
fonttools varLib.instancer "$from/syne-latin-wght-normal.woff2" wght=800 -o "$to/syne.ttf" -q
fonttools varLib.instancer "$from/inter-latin-wght-normal.woff2" wght=400 -o "$to/inter.ttf" -q
fonttools varLib.instancer "$from/inter-latin-wght-normal.woff2" wght=600 -o "$to/inter-bold.ttf" -q
fonttools varLib.instancer "$from/jetbrains-mono-latin-wght-normal.woff2" wght=400 -o "$to/mono.ttf" -q
python3 - "$to" <<'P'
import sys, glob
from fontTools.ttLib import TTFont
for f in glob.glob(sys.argv[1] + "/*.ttf"):
    t = TTFont(f); t.flavor = None; t.save(f)
P
cp "$from"/*.LICENSE.txt "$to/"
