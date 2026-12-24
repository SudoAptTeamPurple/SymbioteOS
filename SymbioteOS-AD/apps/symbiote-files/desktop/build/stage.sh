#!/usr/bin/env bash
# Copy the interface, the shared lists and the fonts into web/, ready to run or package.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf web ../ui/fonts
mkdir -p ../ui/fonts
for f in syne inter jetbrains-mono; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "../ui/fonts/$f.woff2"
  cp "node_modules/@fontsource-variable/$f/LICENSE" "../ui/fonts/$f.LICENSE.txt"
done
cp -r ../ui web
cp ../shared/kinds.json ../shared/folders.json shell.js web/
