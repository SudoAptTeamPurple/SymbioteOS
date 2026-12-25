#!/usr/bin/env bash
# render.sh <symbiote-theme source folder> <brand folder> <output folder>: the wallpapers as PNG. Needs node, rsvg-convert and the Syne font.
set -euo pipefail
src=$(realpath "$1") brand=$(realpath "$2"); mkdir -p "$3"; out=$(realpath "$3")
cd "$(dirname "${BASH_SOURCE[0]}")"; svg=$(mktemp -d); trap 'rm -rf "$svg"' EXIT
node wallpaper.js "$src" "$brand" "$svg"
for n in tendrils emblem; do rsvg-convert -w 3840 "$svg/symbiote-orange-$n.svg" -o "$out/symbiote-orange-$n.png" & done; wait
