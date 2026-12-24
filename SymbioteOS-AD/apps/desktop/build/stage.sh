#!/usr/bin/env bash
# Copy the apps' web files and fonts into this folder, ready to run or package.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf web page/fonts
mkdir -p web/code web/notes web/mail page/fonts
code=(app.css app.js editor.worker.js icons.js index.html monaco.css monaco.js monaco.LICENSE.txt rhel-ai.js xterm.css xterm.js xterm.LICENSE.txt)
notes=(app.js bases.js icons.js index.html marked.min.js purify.min.js purify.LICENSE.txt rhel-ai.js sync.js)
mail=(bridge_helper.py calendar.js icons.js index.html mail.css mail.js purify.min.js purify.LICENSE.txt)
for f in "${code[@]}"; do cp "../symbiote-code/$f" web/code/; done
for f in "${notes[@]}"; do cp "../symbiote-notes/$f" web/notes/; done
for f in "${mail[@]}"; do cp "../content-calendar-mail/$f" web/mail/; done
cp -r web/notes web/code/notes   # Notes opens inside Code too
for f in syne inter jetbrains-mono; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "node_modules/@fontsource-variable/$f/files/$f-latin-ext-wght-normal.woff2" page/fonts/
  cp "node_modules/@fontsource-variable/$f/LICENSE" "page/fonts/$f.LICENSE.txt"
done
