#!/usr/bin/env bash
# Make web/, the window as it runs and is packaged: ui/ plus the fonts and their licenses.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf web
mkdir -p web/fonts web/licenses
cp -r ui/. web/
cp LICENSE web/licenses/symbiote-storydeck.txt
for f in syne inter noto-serif; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "node_modules/@fontsource-variable/$f/files/$f-latin-ext-wght-normal.woff2" web/fonts/
  cp "node_modules/@fontsource-variable/$f/LICENSE" "web/licenses/$f.txt"
done
cp node_modules/@anthropic-ai/sdk/LICENSE web/licenses/anthropic-sdk.txt
cp node_modules/@anthropic-ai/sdk/LICENSE-MIT web/licenses/anthropic-sdk-mit.txt
