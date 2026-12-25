#!/usr/bin/env bash
# Builds the web pages from ../build-tree (made by ../get-source.sh) and puts them in pages/.
# Needs Node 26 and pnpm 12, the versions Immich uses. TREE names another source folder.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. ../app.env
tree="$(realpath "${TREE:-../build-tree}")"
if [ -z "${BUILT:-}" ]; then
  (cd "$tree" && CI=1 pnpm --filter @immich/sdk --filter immich-web install --frozen-lockfile &&
    pnpm --filter @immich/sdk build && pnpm --filter immich-web build)
fi
rm -rf pages
mkdir -p pages/fonts
# Compressed copies are for web servers. The other two are for search engines and link previews.
tar -C "$tree/web/build" --exclude='*.br' --exclude='*.gz' --exclude=robots.txt --exclude=feature-panel.png -cf - . | tar -C pages -xf -
cp "$tree"/fonts/{Inter,Syne}.ttf "$tree"/fonts/*-OFL.txt pages/fonts/
cp "$tree/LICENSE" LICENSE
node -e 'console.log(JSON.stringify({ name: process.argv[1], version: process.argv[2], immich: process.argv[3] }))' "$NAME" "$VERSION" "$IMMICH_VERSION" > pages/about.json
# The license of every library the pages may contain.
(cd "$tree" && pnpm --filter immich-web licenses list --prod --json) | node -e '
  const { existsSync, readdirSync, readFileSync } = require("node:fs");
  let text = "";
  for (const list of Object.values(JSON.parse(readFileSync(0)))) for (const p of list) {
    const dir = p.paths[0], file = dir && existsSync(dir) && readdirSync(dir).find((f) => /^(licen[sc]e|copying)/i.test(f));
    text += `${"=".repeat(80)}\n${p.name} ${p.versions.join(", ")} (${p.license})\n\n${file ? readFileSync(`${dir}/${file}`, "utf8") : ""}\n`;
  }
  process.stdout.write(text);' > pages/licenses.txt
du -sh pages
