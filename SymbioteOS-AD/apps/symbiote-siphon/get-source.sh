#!/usr/bin/env bash
# Fetches Fladder at a fixed commit into build-tree/, then turns it into our app with overlay/ and brand.py.
# To follow a Fladder release: change FLADDER, raise VERSION and CODE in brand.py, run this again.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
FLADDER=2ff4b3cafb1a5ff40a12e7b57a3ca8b3d9e44bcd   # DonutWare/Fladder v0.12.1
T=${1:-build-tree}
mkdir -p "$T"
git -C "$T" init -q
git -C "$T" cat-file -e "$FLADDER^{commit}" 2>/dev/null || git -C "$T" fetch -q --depth 1 https://github.com/DonutWare/Fladder "$FLADDER"
git -C "$T" -c advice.detachedHead=false checkout -qf "$FLADDER"
git -C "$T" reset -q --hard
cp -r overlay/. "$T"/
python3 brand.py "$T"
