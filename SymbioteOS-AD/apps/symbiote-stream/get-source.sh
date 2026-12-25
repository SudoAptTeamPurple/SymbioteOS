#!/usr/bin/env bash
# Fetches NewPipe and the libraries it takes from jitpack.io, each at a fixed commit, into build-tree/,
# then turns it into Symbiote Lamprey with overlay/ and brand.py.
# To follow a NewPipe release: change NEWPIPE (and EXTRACTOR), raise CODE and VERSION in brand.py, run this again.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
NEWPIPE=8e15d04efea1285839c9e1f9fcd0792d8476770b     # TeamNewPipe/NewPipe v0.29.3
EXTRACTOR=def45736808393c2fd9bef01377c9fd6749ead47   # TeamNewPipe/NewPipeExtractor, 2026-12-22 (after v0.27.2)
NANOJSON=e9d656ddb49a412a5a0a5d5ef20ca7ef09549996    # TeamNewPipe/nanojson
FILEPICKER=a673d180ebf37bcaafabea740cb9aaa434d9733c  # TeamNewPipe/NoNonsense-FilePicker 5.0.0
GROUPIE=1c84c1ad76276e13de6276caa58982c24b73e026     # lisawray/groupie 2.10.1
BRIDGE=cb8299a02dfe77153fcb826457b17790a0107913      # livefront/bridge v2.0.2
get() { # folder, repository, commit
  mkdir -p "$1"
  git -C "$1" init -q
  git -C "$1" fetch -q --depth 1 "https://github.com/$2" "$3"
  git -C "$1" -c advice.detachedHead=false checkout -qf "$3"
  echo "$2 $3"
}
T=build-tree
get $T TeamNewPipe/NewPipe "$NEWPIPE"
git -C $T reset -q --hard
get $T/extern/NewPipeExtractor TeamNewPipe/NewPipeExtractor "$EXTRACTOR"
get $T/extern/nanojson TeamNewPipe/nanojson "$NANOJSON"
get $T/extern/filepicker TeamNewPipe/NoNonsense-FilePicker "$FILEPICKER"
get $T/extern/groupie lisawray/groupie "$GROUPIE"
get $T/extern/bridge livefront/bridge "$BRIDGE"
cp -r overlay/. $T/
python3 brand.py $T
