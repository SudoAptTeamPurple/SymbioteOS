#!/usr/bin/env bash
# Checks the phone's engine on plain Java (17 or newer), against the same cases as the desktop.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
JSON=libs/json-20240303.jar
mkdir -p libs
[ -f "$JSON" ] || curl -fsSLo "$JSON" https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
javac -nowarn -d "$work" -cp "$JSON" src/os/symbiote/files/Engine.java test/EngineTest.java
LC_ALL=C.UTF-8 java -cp "$work:$JSON" os.symbiote.files.EngineTest ../shared
