#!/usr/bin/env bash
# Puts the page, its fonts, the email cleaner and the licenses in FOLDER/ui and FOLDER/licenses. Usage: stage.sh FOLDER
set -euo pipefail
to="$(realpath "$1")"
cd "$(dirname "${BASH_SOURCE[0]}")"
rm -rf "$to/ui" "$to/licenses"
mkdir -p "$to/licenses"
cp -r ui "$to/ui"
mkdir -p "$to/ui/fonts"
for f in syne inter jetbrains-mono; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "$to/ui/fonts/$f.woff2"
  cp "node_modules/@fontsource-variable/$f/LICENSE" "$to/licenses/$f.txt"
done
grep -v '^//# sourceMappingURL' node_modules/dompurify/dist/purify.min.js > "$to/ui/purify.js"
cp node_modules/dompurify/LICENSE "$to/licenses/dompurify.txt"
cp licenses/* "$to/licenses/"
