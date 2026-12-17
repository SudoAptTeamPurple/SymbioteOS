#!/usr/bin/env bash
# Installs Symbiote Browser into a throwaway HOME with fake engine/VPN tools,
# launches it, and checks the profile, desktop entry and status file.
set -eu
T="$(cd "$(dirname "$0")" && pwd)"; SRC="$T/.."
H="$(mktemp -d)"; export HOME="$H" XDG_DATA_HOME="$H/.local/share" XDG_CONFIG_HOME="$H/.config"
export PATH="$T/fakebin:/usr/bin:/bin"
fail() { echo "FAIL: $*"; exit 1; }
"$SRC/install.sh" >/dev/null
D="$H/.local/share/symbiote-browser"
[ -x "$H/.local/bin/symbiote-browser" ] || fail "launcher link"
grep -q "Exec=$D/bin/symbiote-browser %u" "$H/.local/share/applications/symbiote-browser.desktop" || fail "desktop Exec"
[ -f "$H/.local/share/icons/hicolor/256x256/apps/symbiote-browser.png" ] || fail icon
echo 'SYMBIOTE_SOCKS="localhost:1055"' >> "$H/.config/symbiote-browser/config"
echo 'user_pref("browser.uidensity", 1);' > "$H/.config/symbiote-browser/user-overrides.js"
"$H/.local/bin/symbiote-browser" https://example.org
grep -q -- "--profile $D/profile --name SymbioteBrowser --class SymbioteBrowser https://example.org" "$H/engine-args" || fail "engine args: $(cat "$H/engine-args")"
U="$D/profile/user.js"
grep -q "file://$D/start/index.html" "$U" || fail homepage
grep -q '"network.trr.mode", 5' "$U" || fail trr
grep -q '"network.proxy.socks_port", 1055' "$U" || fail socks
tail -1 "$U" | grep -q uidensity || fail overrides
[ -f "$D/profile/chrome/userChrome.css" ] || fail userChrome
grep -q '"group": "proton"' "$D/start/status.js" || fail "status proton"
grep -q '"protonKillSwitch": true' "$D/start/status.js" || fail killswitch
# VPN required, none up: must refuse without a dialog tool
printf '#!/bin/sh\necho "[]"\n' > "$H/ip"; chmod +x "$H/ip"
sed -i 's/SYMBIOTE_REQUIRE_VPN=0/SYMBIOTE_REQUIRE_VPN=1/' "$H/.config/symbiote-browser/config"
set +e; PATH="$H:$PATH" TS_OFF=1 "$H/.local/bin/symbiote-browser" 2>/dev/null; rc=$?; set -e
[ $rc = 2 ] || fail "require-vpn exit $rc"
PATH="$H:$PATH" "$H/.local/bin/symbiote-browser" --no-vpn-check || fail "no-vpn-check"
"$SRC/install.sh" --uninstall >/dev/null
[ ! -e "$H/.local/bin/symbiote-browser" ] && [ -d "$D/profile" ] || fail uninstall
echo "PASS ($H)"
