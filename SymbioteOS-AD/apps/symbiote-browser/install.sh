#!/usr/bin/env bash
# Install Symbiote Browser for the current user (no root needed).
#   ./install.sh              install or update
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

appdir() {
  for d in /usr/lib/firefox-esr /usr/lib64/firefox-esr /usr/lib/firefox /opt/firefox; do [ -d "$d" ] && { echo "$d"; return; }; done
  local b; b="$(readlink -f "$(command -v firefox-esr || command -v firefox)" 2>/dev/null || true)"; [ -n "$b" ] && dirname "$b"
}
if [ "${1:-}" = "--system-hook" ] || [ "${1:-}" = "--remove-system-hook" ]; then
  [ "$(id -u)" = 0 ] || { echo "Run this one with sudo:  sudo bash install.sh $1"; exit 1; }
  A="$(appdir)"; [ -n "$A" ] || { echo "Can't find the engine's folder."; exit 1; }
  if [ "$1" = "--remove-system-hook" ]; then rm -f "$A/symbiote.cfg" "$A/defaults/pref/symbiote-autoconfig.js"; echo "System hook removed from $A."; exit 0; fi
  mkdir -p "$A/defaults/pref"
  cp "$SRC/hook/symbiote.cfg" "$A/symbiote.cfg"
  cp "$SRC/hook/autoconfig.js" "$A/defaults/pref/symbiote-autoconfig.js"
  chmod 644 "$A/symbiote.cfg" "$A/defaults/pref/symbiote-autoconfig.js"
  echo "System hook installed in $A. It only acts on the Symbiote profile (path contains /symbiote-browser/profile)."
  echo "Restart Symbiote Browser, then check:  symbiote-browser --doctor"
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

engine=""
for c in firefox-esr firefox; do command -v "$c" >/dev/null && { engine="$c"; break; }; done
if [ -z "$engine" ]; then
  echo "The browser engine isn't installed. Run this, then run ./install.sh again:"
  echo "  sudo apt install firefox-esr"
  exit 1
fi
command -v python3 >/dev/null || echo "Note: python3 is missing, so the start page can't show VPN status (sudo apt install python3)."

mkdir -p "$DATA/hook" "$DATA/defaults/chrome" "$DATA/start" "$DATA/bin" "$DATA/profile" "$CONF" "$BIN" "$APPS"
cp -f "$SRC/profile/user.js" "$DATA/defaults/user.js"
cp -f "$SRC/profile/chrome/"*.css "$DATA/defaults/chrome/"
cp -f "$SRC/hook/symbiote-hook.js" "$DATA/hook/"
cp -f "$SRC/start/index.html" "$SRC/start/about.html" "$SRC/start/start.css" "$SRC/start/start.js" "$SRC/start/icon.png" "$DATA/start/"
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
  xdg-settings set default-web-browser symbiote-browser.desktop && echo "Symbiote Browser is now the default browser."
fi

"$DATA/bin/symbiote-netstatus" "$DATA/start/status.js" 2>/dev/null || true
echo "Installed Symbiote Browser (engine: $($engine --version 2>/dev/null | head -1))."
echo "Open it from the app menu, or run: symbiote-browser"
echo "For the full SymbioteOS look (own name, new tab, About, VPN button) run once:  sudo bash install.sh --system-hook"
