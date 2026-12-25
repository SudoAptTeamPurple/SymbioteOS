#!/usr/bin/env bash
# Installs Symbiote Orbweaver into a throwaway HOME with fake engine/VPN tools,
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
"$H/.local/bin/symbiote-browser"
grep -q "start/index.html" "$D/profile/user.js" || fail "settings not applied without user-overrides.js"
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

# Ubuntu: "firefox" is a wrapper around a snap, which can't read the profile. It must be refused,
# and --full must add Mozilla's repository, but only with the right signing key.
U="$H/ubuntu"; mkdir -p "$U/bin" "$U/home" "$U/root"
for t in bash sh env dirname readlink head tr grep cat cp mkdir ln sed chmod rm mktemp awk cmp id python3 mv; do ln -s "$(command -v $t)" "$U/bin/$t"; done
printf '#!/bin/sh\nexec /snap/bin/firefox "$@"\n' > "$U/bin/firefox"
printf '#!/bin/sh\necho "$@" >> "%s/log"\n' "$U" > "$U/bin/sudo"
printf '#!/bin/sh\necho "  Candidate: (none)"\n' > "$U/bin/apt-cache"
printf '#!/bin/sh\nexit 0\n' > "$U/bin/apt-get"
printf '#!/bin/sh\nexit 0\n' > "$U/bin/curl"
printf '#!/bin/sh\necho "fpr:::::::::$KEY:"\n' > "$U/bin/gpg"
chmod +x "$U/bin/"*
run() { env -i PATH="$U/bin" HOME="$U/home" KEY="${KEY:-}" bash "$SRC/install.sh" "$@" 2>&1; }
run | grep -q -- "--full" || fail "snap firefox accepted as engine"
KEY=WRONG run --full | grep -q "not the expected one" || fail "wrong signing key accepted"
grep -q "keyrings\|install -y" "$U/log" && fail "changed the system after a wrong key"
KEY=35BAA0B33E9EB396F59CA838C0BA5CE6DC6315A3 run --full >/dev/null || true
grep -q "tee /etc/apt/sources.list.d/mozilla.sources" "$U/log" || fail "repository not added"
grep -q "apt-get install -y firefox-esr" "$U/log" || fail "engine not installed"
# RHEL: no engine yet (its Flatpak doesn't count), so --full installs the package with dnf.
rm "$U/bin/firefox" "$U/bin/apt-get" "$U/bin/apt-cache"; : > "$U/log"
printf '#!/bin/sh\nexit 0\n' > "$U/bin/dnf"; chmod +x "$U/bin/dnf"
run --full >/dev/null || true
grep -qx "dnf install -y firefox" "$U/log" || fail "RHEL engine not installed"
echo "PASS ($H)"
