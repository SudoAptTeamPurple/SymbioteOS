#!/usr/bin/env bash
# Fetches the two libraries that read the streaming sites, at fixed versions, into extern/.
# To follow a fix from NewPipe, change EXTRACTOR to the new commit and run this again.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
EXTRACTOR=def45736808393c2fd9bef01377c9fd6749ead47   # TeamNewPipe/NewPipeExtractor, 2026-12-22 (after v0.27.2)
NANOJSON=e9d656ddb49a412a5a0a5d5ef20ca7ef09549996    # TeamNewPipe/nanojson
get() {
  mkdir -p "extern/$1"
  git -C "extern/$1" init -q
  git -C "extern/$1" fetch -q --depth 1 "https://github.com/TeamNewPipe/$1" "$2"
  git -C "extern/$1" -c advice.detachedHead=false checkout -qf "$2"
  echo "$1 $2"
}
get NewPipeExtractor "$EXTRACTOR"
get nanojson "$NANOJSON"
