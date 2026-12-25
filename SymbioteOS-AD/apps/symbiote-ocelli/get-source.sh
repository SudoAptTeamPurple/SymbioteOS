#!/usr/bin/env bash
# Fetches Immich at the commit in app.env into build-tree/ and turns it into our app.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
. ./app.env
tree="${1:-build-tree}"
[ ! -e "$tree" ] || { echo "$tree is already there. Remove it first for a fresh copy."; exit 1; }
git init -q "$tree"
git -C "$tree" fetch -q --depth 1 https://github.com/immich-app/immich "$IMMICH"
git -C "$tree" checkout -q FETCH_HEAD

fonts="https://raw.githubusercontent.com/google/fonts/$FONTS/ofl"
mkdir -p "$tree/fonts"
while read -r sum name url; do
  curl -sSfL "$fonts/$url" -o "$tree/fonts/$name"
  echo "$sum  $tree/fonts/$name" | sha256sum -c --quiet
done <<'LIST'
ce5ac77142a65cab2248a1a2ebb740b1d4d9c20b52488877d3ff664d1356104a Syne.ttf syne/Syne%5Bwght%5D.ttf
29160a80ff49ddcab2c97711247e08b1fab27a484a329ce8b813d820dc559031 Inter.ttf inter/Inter%5Bopsz,wght%5D.ttf
acd98e64795781b2058f07b18475e0ecee2a0fe2b42a49e2f9e37d0d6bf66ce6 Inter-Italic.ttf inter/Inter-Italic%5Bopsz,wght%5D.ttf
48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda JetBrainsMono.ttf jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf
cc43cdce6f91c57989af8459341c276655e34224e954fa69c2ad700831a742d8 Syne-OFL.txt syne/OFL.txt
5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57 Inter-OFL.txt inter/OFL.txt
b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d JetBrainsMono-OFL.txt jetbrainsmono/OFL.txt
LIST
cp -r overlay/mobile overlay/web "$tree/"
python3 brand.py "$tree"
echo "Ready in $tree"
