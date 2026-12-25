#!/usr/bin/env bash
# Make web/ (the window both apps show) and the shared desktop rules, ready to run or package.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf web ui/gen desktop/gen
mkdir -p web/fonts web/icons web/licenses ui/gen desktop/gen
# Parts shared with the older Notes and the desktop package. They are copied, never edited here.
cp ../desktop/src/rules.js ../desktop/src/programs.js desktop/gen/
cp ../symbiote-notes/bases.js ui/gen/
{ cat ../symbiote-notes/sync.js; echo 'export { VAULT_SYNC };'; } > ui/gen/sync.js
{ cat ../symbiote-notes/rhel-ai.js; echo 'export { RHEL_AI };'; } > ui/gen/rhel-ai.js
npx esbuild ui/src/app.js --bundle --minify --format=iife --target=chrome111 --legal-comments=none --outfile=web/app.js --log-level=warning
cp ui/index.html ui/app.css web/
cp ui/icons/* web/icons/
for f in syne inter jetbrains-mono; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "node_modules/@fontsource-variable/$f/files/$f-latin-ext-wght-normal.woff2" web/fonts/
  cp "node_modules/@fontsource-variable/$f/LICENSE" "web/licenses/$f.txt"
done
for d in node_modules/@codemirror/* node_modules/@lezer/* node_modules/@marijn/* node_modules/{marked,dompurify,style-mod,w3c-keyname,crelt}; do
  for l in "$d"/LICENSE*; do [ -f "$l" ] && cp "$l" "web/licenses/$(basename "$d")$(basename "$l" | sed "s/^LICENSE//;s/\.[a-z]*$//").txt"; done
done
