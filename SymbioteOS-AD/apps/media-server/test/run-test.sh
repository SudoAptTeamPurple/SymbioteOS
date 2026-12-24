#!/usr/bin/env bash
# Runs setup.sh against fake apt/docker/curl in a throwaway HOME and /etc, then checks what it wrote.
set -eu
T="$(cd "$(dirname "$0")" && pwd)"; SRC="$T/.."
H="$(mktemp -d)"; mkdir -p "$H/root/etc/apt/sources.list.d" "$H/home/user"; export HOME="$H/home/user" XDG_DATA_HOME="$H/home/user/.local/share"
chmod 700 "$HOME"
printf 'ID=debian\nVERSION_CODENAME=trixie\n' > "$H/root/etc/os-release"
export SYMBIOTE_ROOT="$H/root" SYMBIOTE_ALLOW_ROOT=1 PATH="$T/fakebin:/usr/bin:/bin"
fail() { echo "FAIL: $*"; cat "$HOME/log" 2>/dev/null | tail -20; exit 1; }
bash "$SRC/setup.sh" > "$H/out" 2>&1 || fail "setup exit: $(tail -5 "$H/out")"
S="$H/root/etc/apt/sources.list.d/jellyfin.sources"
grep -q 'URIs: https://repo.jellyfin.org/debian' "$S" && grep -q 'Suites: trixie' "$S" && grep -q 'Architectures: amd64' "$S" || fail "jellyfin sources"
grep -q 'apt-get install -y -qq jellyfin libicu76' "$HOME/log" || fail "icu"
B="$H/root/etc/jellyfin/branding.xml"
python3 -c "import xml.etree.ElementTree as E,sys; r=E.parse(sys.argv[1]).getroot(); assert '--sos-berry' in r.find('CustomCss').text and '+' in r.find('CustomCss').text" "$B" || fail "branding.xml"
[ -d "$HOME/Media/Movies" ] || fail "media dirs"
grep -q "setfacl -R -m u:jellyfin:rX $HOME/Media" "$HOME/log" || fail "media acl"
grep -q "setfacl -m u:jellyfin:x $HOME\$" "$HOME/log" || fail "home traverse acl"
E="$HOME/.local/share/symbiote-media/immich/.env"
grep -q "^UPLOAD_LOCATION=$HOME/Pictures/Immich\$" "$E" && grep -q '^TZ=America/New_York$' "$E" && grep -q "^DB_DATA_LOCATION=$HOME/.local/share/symbiote-media/immich/postgres\$" "$E" || fail ".env paths"
pw="$(sed -n 's/^DB_PASSWORD=//p' "$E")"; [ ${#pw} = 32 ] && [ "$pw" != postgres ] || fail "password"
[ "$(stat -c %a "$E")" = 600 ] || fail "env perms"
grep -q 'docker compose up -d --remove-orphans' "$HOME/log" || fail "compose up"
for a in jellyfin immich; do grep -q "Icon=symbiote-$a" "$XDG_DATA_HOME/applications/symbiote-$a.desktop" && [ -f "$XDG_DATA_HOME/icons/hicolor/256x256/apps/symbiote-$a.png" ] || fail "launcher $a"; done
grep -q 'http://desktop:8096' "$H/out" && grep -q 'http://desktop:2283' "$H/out" || fail "tailnet urls"
# second run keeps .env and branding backup logic
bash "$SRC/setup.sh" immich >/dev/null 2>&1 || fail rerun
[ "$(sed -n 's/^DB_PASSWORD=//p' "$E")" = "$pw" ] || fail "env overwritten"
echo "<BrandingOptions><CustomCss>mine</CustomCss></BrandingOptions>" > "$B"
bash "$SRC/setup.sh" jellyfin >/dev/null 2>&1 || fail rerun-jf
grep -q mine "$B.before-orchid" || fail "branding backup"
# repo without a trixie build falls back to bookworm
NO_CANDIDATE=1 bash "$SRC/setup.sh" jellyfin > "$H/out2" 2>&1 || fail "fallback run"
grep -q 'Suites: bookworm' "$S" || fail "bookworm fallback"
bash "$SRC/setup.sh" --uninstall immich >/dev/null 2>&1 || fail "uninstall"
[ -f "$E" ] && [ -d "$HOME/Pictures/Immich" ] && [ ! -e "$XDG_DATA_HOME/applications/symbiote-immich.desktop" ] || fail "uninstall keeps data"
bash "$SRC/setup.sh" --uninstall immich --purge >/dev/null 2>&1; [ ! -e "$E" ] && [ -d "$HOME/Pictures/Immich" ] || fail purge
# RHEL: rootless Podman services instead of packages, reachable from this computer and the tailnet only
printf 'ID="rhel"\nID_LIKE="centos fedora"\nVERSION_ID="10.3"\n' > "$H/root/etc/os-release"
export HOME="$H/home/rhel"; export XDG_DATA_HOME="$HOME/.local/share" XDG_CONFIG_HOME="$HOME/.config"; mkdir -p "$HOME"
P="$H/rhelbin"; mkdir "$P"
for t in podman loginctl dnf; do printf '#!/bin/sh\necho "%s $*" >> "$HOME/log"\n' $t > "$P/$t"; done
printf '#!/bin/sh\necho "${TS_IP:-}"\n' > "$P/tailscale"; chmod +x "$P"/*
TS_IP=100.64.0.9 PATH="$P:$PATH" bash "$SRC/setup.sh" > "$H/out3" 2>&1 || fail "rhel setup: $(tail -5 "$H/out3")"
U="$XDG_CONFIG_HOME/containers/systemd"
grep -q "apt-get\|docker " "$HOME/log" && fail "rhel used apt or docker"
for a in jellyfin:8096 immich-server:2283; do grep -qx "PublishPort=127.0.0.1:${a#*:}:${a#*:}" "$U/symbiote-${a%:*}.container" && grep -qx "PublishPort=100.64.0.9:${a#*:}:${a#*:}" "$U/symbiote-${a%:*}.container" || fail "ports $a"; done
[ "$(cat "$U"/*.container | grep -c ^PublishPort)" = 4 ] || fail "other ports published"
grep -q '^Image=ghcr.io/immich-app/immich-server:' "$U/symbiote-immich-server.container" && ! grep -q 'Image=.*\$' "$U"/*.container || fail "images"
pw="$(sed -n 's/^DB_PASSWORD=//p' "$XDG_DATA_HOME/symbiote-media/immich/.env")"
[ ${#pw} = 32 ] && ! grep -rq "$pw" "$U" "$H/out3" || fail "password shown"
grep -qx "POSTGRES_PASSWORD=$pw" "$XDG_DATA_HOME/symbiote-media/immich/database.env" && [ "$(stat -c %a "$XDG_DATA_HOME/symbiote-media/immich/database.env")" = 600 ] || fail "database.env"
PATH="$P:$PATH" bash "$SRC/setup.sh" jellyfin >/dev/null 2>&1; [ "$(grep -c ^PublishPort "$U/symbiote-jellyfin.container")" = 1 ] || fail "ports without tailscale"
PATH="$P:$PATH" bash "$SRC/setup.sh" --uninstall immich --purge >/dev/null 2>&1; [ ! -e "$U/symbiote-immich-server.container" ] && [ -d "$HOME/Pictures/Immich" ] || fail "rhel purge"
echo "PASS"
