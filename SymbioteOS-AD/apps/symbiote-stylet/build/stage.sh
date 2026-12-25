#!/usr/bin/env bash
# Bundle the code into dist/ and the page, its fonts and the licenses into web/, ready to run or package.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
rm -rf web dist
mkdir -p web/fonts web/icons web/licenses dist
esbuild=node_modules/.bin/esbuild
$esbuild src/main.js --bundle --platform=node --format=esm --target=node22 --external:electron --metafile=dist/main.meta.json --outfile=dist/main.js --log-level=warning --banner:js='import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);'
$esbuild ui/app.js --bundle --format=iife --target=chrome140 --metafile=dist/app.meta.json --outfile=web/app.js --log-level=warning --minify-whitespace --minify-syntax
$esbuild src/proof.js --bundle --format=iife --target=chrome140 --metafile=dist/proof.meta.json --outfile=dist/proof.js --log-level=warning --minify-whitespace
cp src/preload.cjs dist/
cp ui/index.html ui/app.css web/
cp ui/icons/mark.svg web/icons/
# Shaka's style sheet asks Google for a font. This app has its own fonts, so that line goes.
sed 's/@font-face{[^}]*fonts\.gstatic\.com[^}]*}//g' node_modules/shaka-player/dist/controls.css > web/controls.css
if grep -q 'gstatic' web/controls.css; then echo "controls.css still points at Google"; exit 1; fi
for f in syne inter jetbrains-mono; do
  cp "node_modules/@fontsource-variable/$f/files/$f-latin-wght-normal.woff2" "web/fonts/$f.woff2"
  cp "node_modules/@fontsource-variable/$f/LICENSE" "web/licenses/$f.txt"
done
# The license of every package that ended up in the two bundles.
node - <<'JS'
const { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } = require("node:fs");
const names = new Set();
for (const meta of ["main", "app", "proof"]) for (const path of Object.keys(JSON.parse(readFileSync(`dist/${meta}.meta.json`)).inputs)) { const m = /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path); if (m) names.add(m[1]); }
for (const name of names) {
  const dir = `node_modules/${name}`;
  const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
  const to = `web/licenses/${name.replace("/", "-").replace("@", "")}.txt`;
  if (file) cpSync(`${dir}/${file}`, to);
  else { const p = JSON.parse(readFileSync(`${dir}/package.json`)); writeFileSync(to, `${p.name} ${p.version}: ${p.license}\n`); }
}
JS
rm dist/*.meta.json
