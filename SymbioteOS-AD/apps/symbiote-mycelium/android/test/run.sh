#!/usr/bin/env bash
# Checks the phone's reminders and files on plain Java (17 or newer), with the same reminder cases as the window.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
JSON=libs/json-20240303.jar
mkdir -p libs
[ -f "$JSON" ] || curl -fsSLo "$JSON" https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
javac -nowarn -d "$work" -cp "$JSON" src/os/symbiote/notes/{Remind,Vaults,Due}.java test/NotesTest.java
java -cp "$work:$JSON" os.symbiote.notes.NotesTest ../shared/cases.json
