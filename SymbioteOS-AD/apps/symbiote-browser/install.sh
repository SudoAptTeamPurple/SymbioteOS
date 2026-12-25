#!/usr/bin/env bash
# Install Symbiote Orbweaver for the current user (no root needed).
#   ./install.sh              install or update
#   ./install.sh --full       everything: installs the engine if it is missing and adds the
#                             system hook. Asks for your password only if one is needed.
#   ./install.sh --default    also make it the default web browser
#   sudo ./install.sh --system-hook         one-time step: lets the Symbiote profile (only)
#                                           rename the window, menus and About page, use
#                                           its own new tab and show the VPN button
#   sudo ./install.sh --remove-system-hook  undo that step
#   ./install.sh --uninstall  remove it (your browsing profile is kept unless you add --purge)
set -eu
SRC="$(cd "$(dirname "$0")" && pwd)"
DATA="${XDG_DATA_HOME:-$HOME/.local/share}/symbiote-browser"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/symbiote-browser"
BIN="$HOME/.local/bin"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"

# Ubuntu's "firefox" is a snap. Snaps can't read hidden folders such as ~/.local, where the
# Symbiote profile lives, so it doesn't count as an engine.
is_snap() {
  local p; p="$(readlink -f "$(command -v "$1")")"
  case "$p" in /snap/*|*/bin/snap) return 0 ;; esac
  [ "$(head -c 2 "$p" | tr -d '\0')" = '#!' ] && grep -q /snap/bin/ "$p"
}
find_engine() {
  local c; for c in firefox-esr firefox; do
    command -v "$c" >/dev/null && ! is_snap "$c" && { echo "$c"; return 0; }
  done
  return 1
}

# Ubuntu has no firefox-esr package, so it comes from Mozilla's own repository there:
# https://support.mozilla.org/kb/manually-install-firefox-linux
# The regular Firefox snap is left alone. On RHEL and its rebuilds the "firefox" package is the
# ESR. RHEL 10.2 and later install Firefox as a Flatpak instead, which can't take the Symbiote
# look, so the package is added next to it.
install_engine() {
  if command -v dnf >/dev/null; then
    echo "Installing Firefox, the browser engine. sudo may ask for your password."
    sudo dnf install -y firefox
    return
  fi
  command -v apt-get >/dev/null || { echo "Install Firefox ESR with your package manager first."; exit 1; }
  echo "Installing Firefox ESR, the browser engine. sudo may ask for your password."
  sudo apt-get update
  if ! LC_ALL=C apt-cache policy firefox-esr | grep -q 'Candidate: [0-9]'; then
    for t in curl gpg; do command -v "$t" >/dev/null || { echo "Install $t first: sudo apt install curl gpg"; exit 1; }; done
    local key; key="$(mktemp)"
    curl -fsSL --proto '=https' https://packages.mozilla.org/apt/repo-signing-key.gpg -o "$key"
    local found; found="$(gpg --show-keys --with-colons "$key" 2>/dev/null | awk -F: '$1=="fpr"{print $10}')"
    [ "$found" = 35BAA0B33E9EB396F59CA838C0BA5CE6DC6315A3 ] || { rm -f "$key"; echo "Stopped: Mozilla's signing key is not the expected one."; exit 1; }
    echo "Adding Mozilla's package repository: /etc/apt/sources.list.d/mozilla.sources"
    sudo install -D -m 644 "$key" /etc/apt/keyrings/packages.mozilla.org.asc
    rm -f "$key"
    printf '%s\n' 'Types: deb' 'URIs: https://packages.mozilla.org/apt' 'Suites: mozilla' 'Components: main' \
      'Signed-By: /etc/apt/keyrings/packages.mozilla.org.asc' | sudo tee /etc/apt/sources.list.d/mozilla.sources >/dev/null
    sudo apt-get update
  fi
  sudo apt-get install -y firefox-esr
}

# Newer engines only run privileged scripts from their own folder, so the hook goes inside the config.
hook_cfg() { sed -e "/@HOOK@/{r $SRC/hook/symbiote-hook.js" -e 'd}' "$SRC/hook/symbiote.cfg"; }

appdir() {
  for d in /usr/lib/firefox-esr /usr/lib64/firefox-esr /usr/lib64/firefox /usr/lib/firefox /opt/firefox; do [ -d "$d" ] && { echo "$d"; return; }; done
  local e; e="$(find_engine)" || return 0
  dirname "$(readlink -f "$(command -v "$e")")"
}
if [ "${1:-}" = "--system-hook" ] || [ "${1:-}" = "--remove-system-hook" ]; then
  [ "$(id -u)" = 0 ] || { echo "Run this one with sudo:  sudo bash install.sh $1"; exit 1; }
  A="$(appdir)"; [ -n "$A" ] || { echo "Can't find the engine's folder."; exit 1; }
  if [ "$1" = "--remove-system-hook" ]; then rm -f "$A/symbiote.cfg" "$A/defaults/pref/symbiote-autoconfig.js"; echo "System hook removed from $A."; exit 0; fi
  mkdir -p "$A/defaults/pref"
  hook_cfg > "$A/symbiote.cfg"
  cp "$SRC/hook/autoconfig.js" "$A/defaults/pref/symbiote-autoconfig.js"
  chmod 644 "$A/symbiote.cfg" "$A/defaults/pref/symbiote-autoconfig.js"
  echo "System hook installed in $A. It only acts on the Symbiote profile (path contains /symbiote-browser/profile)."
  echo "Restart Symbiote Orbweaver, then check:  symbiote-browser --doctor"
  exit 0
fi

if [ "${1:-}" = "--uninstall" ]; then
  rm -f "$BIN/symbiote-browser" "$APPS/symbiote-browser.desktop"
  rm -f "$ICONS"/*/apps/symbiote-browser.png
  rm -rf "$DATA/defaults" "$DATA/start" "$DATA/bin" "$DATA/hook"
  if [ "${2:-}" = "--purge" ]; then rm -rf "$DATA" "$CONF"; echo "Removed, including the browsing profile."
  else echo "Removed. Your browsing profile is still in $DATA/profile (use --uninstall --purge to delete it)."; fi
  command -v update-desktop-database >/dev/null && update-desktop-database -q "$APPS" || true
  exit 0
fi

if [ "${1:-}" = "--full" ] && ! find_engine >/dev/null; then install_engine; hash -r; fi
engine="$(find_engine)" || {
  echo "The browser engine isn't installed. This installs it and the browser:"
  echo "  bash install.sh --full"
  exit 1
}
command -v python3 >/dev/null || echo "Note: python3 is missing, so the start page can't show VPN status (install the python3 package)."

mkdir -p "$DATA/defaults/chrome" "$DATA/start" "$DATA/bin" "$DATA/profile" "$CONF" "$BIN" "$APPS"
cp -f "$SRC/profile/user.js" "$DATA/defaults/user.js"
cp -f "$SRC/profile/chrome/"*.css "$DATA/defaults/chrome/"
cp -f "$SRC/start/index.html" "$SRC/start/about.html" "$SRC/start/start.css" "$SRC/start/start.js" "$SRC/start/icon.png" "$SRC/start/fonts.css" "$DATA/start/"
mkdir -p "$DATA/start/fonts"; cp -f "$SRC/start/fonts/"* "$DATA/start/fonts/"
cp -f "$SRC/bin/symbiote-netstatus" "$SRC/bin/symbiote-browser" "$DATA/bin/"
chmod +x "$DATA/bin/"*
ln -sf "$DATA/bin/symbiote-browser" "$BIN/symbiote-browser"
[ -f "$CONF/config" ] || cp "$SRC/config.example" "$CONF/config"

for s in 48 128 256 512; do
  mkdir -p "$ICONS/${s}x${s}/apps"
  cp -f "$SRC/icons/symbiote-browser-$s.png" "$ICONS/${s}x${s}/apps/symbiote-browser.png"
done
sed "s#@BIN@#$DATA/bin/symbiote-browser#g" "$SRC/symbiote-browser.desktop" > "$APPS/symbiote-browser.desktop"
command -v update-desktop-database >/dev/null && update-desktop-database -q "$APPS" || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t "$ICONS" 2>/dev/null || true

if [ "${1:-}" = "--default" ]; then
  xdg-settings set default-web-browser symbiote-browser.desktop && echo "Symbiote Orbweaver is now the default browser."
fi

hooked() {
  local a; a="$(appdir)"
  hook_cfg | cmp -s - "$a/symbiote.cfg" && cmp -s "$SRC/hook/autoconfig.js" "$a/defaults/pref/symbiote-autoconfig.js"
}
if [ "${1:-}" = "--full" ] && ! hooked; then
  echo "Adding the SymbioteOS look to the engine (Symbiote profile only). sudo may ask for your password."
  sudo bash "$SRC/install.sh" --system-hook
fi

"$DATA/bin/symbiote-netstatus" "$DATA/start/status.js" 2>/dev/null || true
echo "Installed Symbiote Orbweaver (engine: $($engine --version 2>/dev/null | head -1))."
echo "Open it from the app menu, or run: symbiote-browser"
hooked || echo "For the full SymbioteOS look (own name, new tab, About, VPN button) run once:  sudo bash install.sh --system-hook"
