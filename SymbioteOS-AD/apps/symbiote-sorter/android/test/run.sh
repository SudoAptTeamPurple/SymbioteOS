#!/usr/bin/env bash
# Checks the phone's engine on plain Java (17 or newer), against the same cases as the desktop.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
JSON=libs/json-20240303.jar
mkdir -p libs
[ -f "$JSON" ] || curl -fsSLo "$JSON" https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
javac -nowarn -d "$work" -cp "$JSON" src/os/symbiote/sorter/{Engine,Store}.java test/EngineTest.java
java -cp "$work:$JSON" os.symbiote.sorter.EngineTest ../shared
