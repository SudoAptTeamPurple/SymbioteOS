#!/usr/bin/env bash
# Checks the phone's engine on plain Java (17 or newer): files and vaults, and archives.
# With 7z installed, archives are also compared with it.
# RAR needs libarchive's library built for this computer: LIBARCHIVE=<folder with libarchive-jni.so> SAMPLES=<folder with archives>.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
bash libs.sh
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
CP="$(printf '%s:' libs/json-*.jar libs/zip4j-*.jar libs/xz-*.jar libs/commons-*.jar libs/libarchive.jar)"
javac -nowarn -d "$work" -cp "$CP" src/os/symbiote/files/{Archives,Engine}.java test/{EngineTest,ArchiveTest}.java test/android/system/*.java
java() { LC_ALL=C.UTF-8 command java -Djava.library.path="${LIBARCHIVE:-}" -cp "$work:$CP" "$@"; }
java os.symbiote.files.EngineTest ../shared &
java os.symbiote.files.ArchiveTest ../shared "$(command -v 7z || true)" "${SAMPLES:-}"
wait $!
