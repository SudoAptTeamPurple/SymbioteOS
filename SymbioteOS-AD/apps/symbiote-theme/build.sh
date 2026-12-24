#!/usr/bin/env bash
# Builds release/symbiote-theme-*.noarch.rpm and its source package.
# Needs Node 20 or later with Playwright's Chromium, git and rpm-build. On another system than RHEL, set RPMBUILD to run rpmbuild elsewhere.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
V=$(sed -n 's/^Version: *//p' symbiote-theme.spec)
[ -d node_modules ] || npm install --silent
node build.js
node render.js
work=$PWD/release/work; rm -rf "$work"; mkdir -p "$work/SOURCES" "$work/symbiote-theme-$V"
cp -r dist/themes dist/icons dist/symbiote-theme dist/backgrounds dist/licenses symbiote-backgrounds.xml gtk/symbiote-scheme.xml "$work/symbiote-theme-$V/"
mkdir "$work/symbiote-theme-$V/fonts"; cp fonts/*.ttf "$work/symbiote-theme-$V/fonts/"; cp fonts/*OFL.txt "$work/symbiote-theme-$V/licenses/"
cp symbiote-theme "$work/symbiote-theme-$V/symbiote-theme.sh"
tar -C "$work" --owner=0 --group=0 -czf "$work/SOURCES/symbiote-theme-$V.tar.gz" "symbiote-theme-$V"
cp symbiote-theme.spec "$work/"
if [ "${1:-}" = --source-only ]; then echo "$work is ready for rpmbuild"; exit 0; fi
rpmbuild -ba --quiet --define "_topdir $work" "$work/symbiote-theme.spec"
mv "$work"/RPMS/noarch/*.rpm "$work"/SRPMS/*.rpm release/
rm -rf "$work"; ls -l release/*.rpm
