#!/usr/bin/env bash
# Checks how addresses, https, trackers and file names are handled, on plain Java 11 or newer.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
javac -encoding UTF-8 -d "$work" src/os/symbiote/browser/Address.java test/AddressTest.java
java -cp "$work" os.symbiote.browser.AddressTest
