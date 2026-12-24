#!/usr/bin/env bash
# SymbioteOS Orchid rice for Hyprland: installer for Debian 13 (trixie).
#
#   bash install.sh            copy the rice into ~/.config (backs up what's there)
#   bash install.sh --deps     first install the packages it uses (asks for your password)
#   bash install.sh --dry-run  show what would happen, change nothing
#   bash install.sh --restore  put back the most recent backup
#
# Nothing outside your home folder is changed, except packages with --deps.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG="${XDG_CONFIG_HOME:-$HOME/.config}"
BG="$HOME/.local/share/backgrounds/symbioteos"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$CFG/symbiote-backup/$STAMP"
DRY=0; DEPS=0; RESTORE=0
for a in "$@"; do case "$a" in
  --dry-run) DRY=1 ;; --deps) DEPS=1 ;; --restore) RESTORE=1 ;;
  -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
  *) echo "Unknown option: $a" >&2; exit 2 ;;
esac; done

p() { printf '\033[38;2;255;122;184m▸\033[0m %s\n' "$*"; }
run() { if [ $DRY = 1 ]; then echo "  would run: $*"; else "$@"; fi; }

# Packages: name in Debian 13. Hyprland itself comes from trixie-backports.
HYPR_PKGS=(hyprland hyprlock hypridle xdg-desktop-portal-hyprland)
PKGS=(waybar fuzzel mako-notifier kitty swaybg grim slurp wl-clipboard cliphist
      brightnessctl playerctl wireplumber pavucontrol network-manager-gnome
      libnotify-bin libgtk-3-bin xdg-desktop-portal-gtk
      fonts-inter fonts-jetbrains-mono papirus-icon-theme fastfetch)
POLKIT_CHOICES=(hyprpolkitagent polkit-kde-agent-1 mate-polkit lxpolkit)

install_deps() {
  if ! command -v apt-get >/dev/null; then
    echo "  This installs packages on Debian 13 only. RHEL doesn't ship Hyprland, so use its GNOME desktop there." >&2
    exit 1
  fi
  p "Installing packages (sudo will ask for your password)"
  run sudo apt-get update
  local bpo=""
  if apt-cache policy hyprland 2>/dev/null | grep -q 'bpo'; then bpo="-t trixie-backports"; fi
  if ! apt-cache show hyprland >/dev/null 2>&1; then
    echo "  Hyprland isn't in your apt sources. Enable trixie-backports first:"
    echo "    echo 'deb http://deb.debian.org/debian trixie-backports main' | sudo tee /etc/apt/sources.list.d/backports.list"
    echo "    sudo apt update"
    echo "  then run this again with --deps."
    exit 1
  fi
  # shellcheck disable=SC2086
  run sudo apt-get install -y $bpo "${HYPR_PKGS[@]}"
  local ok=() missing=()
  for pk in "${PKGS[@]}"; do
    if apt-cache show "$pk" >/dev/null 2>&1; then ok+=("$pk"); else missing+=("$pk"); fi
  done
  for pk in "${POLKIT_CHOICES[@]}"; do
    if apt-cache show "$pk" >/dev/null 2>&1; then ok+=("$pk"); break; fi
  done
  run sudo apt-get install -y "${ok[@]}"
  [ ${#missing[@]} -eq 0 ] || echo "  Not in your apt sources (skipped): ${missing[*]}"
}

restore() {
  local last; last=$(ls -1d "$CFG"/symbiote-backup/*/ 2>/dev/null | tail -n1)
  [ -n "$last" ] || { echo "No backup found in $CFG/symbiote-backup"; exit 1; }
  p "Restoring $last"
  for item in "$last"*; do
    local name; name=$(basename "$item")
    run rm -rf "${CFG:?}/$name"
    run cp -a "$item" "$CFG/$name"
  done
  p "Done. Log out and back in."
}

# Copy a folder of the rice into ~/.config, backing up the old one.
# Files named user.conf are only written when missing, so your tweaks survive.
place() {
  local src="$HERE/$1" dst="$CFG/$1"
  if [ -e "$dst" ] && [ ! -e "$BACKUP/$1" ]; then
    run mkdir -p "$BACKUP"; run cp -a "$dst" "$BACKUP/$1"
  fi
  run mkdir -p "$dst"
  (cd "$src" && find . -type f) | while read -r f; do
    f=${f#./}
    if [ "$(basename "$f")" = user.conf ] && [ -e "$dst/$f" ]; then continue; fi
    run mkdir -p "$(dirname "$dst/$f")"
    run cp "$src/$f" "$dst/$f"
  done
}

hypr_version() {
  local v=""
  if command -v hyprctl >/dev/null && [ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ]; then
    v=$(hyprctl version 2>/dev/null | grep -oE 'v?[0-9]+\.[0-9]+\.[0-9]+' | head -n1)
  fi
  [ -n "$v" ] || v=$(dpkg-query -W -f='${Version}' hyprland 2>/dev/null || true)
  echo "${v#v}"
}

[ $RESTORE = 1 ] && { restore; exit 0; }
[ $DEPS = 1 ] && install_deps

p "Installing the SymbioteOS Orchid rice into $CFG"
for d in hypr waybar fuzzel mako kitty fastfetch; do place "$d"; done

# GTK: only gtk.css and settings.ini, keeping anything else you have there
for g in gtk-3.0 gtk-4.0; do
  for f in gtk.css settings.ini; do
    if [ -e "$CFG/$g/$f" ] && [ ! -e "$BACKUP/$g/$f" ]; then
      run mkdir -p "$BACKUP/$g"; run cp -a "$CFG/$g/$f" "$BACKUP/$g/$f"
    fi
    run mkdir -p "$CFG/$g"; run cp "$HERE/$g/$f" "$CFG/$g/$f"
  done
done

# Window rules: new syntax on Hyprland 0.53+, the old one before that
ver=$(hypr_version); major=0; minor=0
if [[ "$ver" =~ ^([0-9]+)\.([0-9]+) ]]; then major=${BASH_REMATCH[1]}; minor=${BASH_REMATCH[2]}; fi
if [ -n "$ver" ] && [ "$major" -eq 0 ] && [ "$minor" -lt 53 ]; then
  p "Hyprland $ver found: using the older window rule syntax"
  run cp "$HERE/hypr/symbiote/rules-legacy.conf" "$CFG/hypr/symbiote/rules.conf"
else
  p "Hyprland ${ver:-not found yet}: using the 0.53+ window rule syntax"
fi

p "Wallpapers into $BG"
run mkdir -p "$BG"
run cp "$HERE"/wallpapers/*.png "$BG/"
[ -e "$CFG/hypr/symbiote/wallpaper" ] || run ln -sfn "$BG/symbioteos-orchid-3840x2160.png" "$CFG/hypr/symbiote/wallpaper"

run chmod +x "$CFG"/hypr/scripts/* "$CFG"/waybar/scripts/*

# GNOME-style settings that GTK 4 apps and portals read
if command -v gsettings >/dev/null; then
  p "Dark mode, icons and fonts"
  run gsettings set org.gnome.desktop.interface color-scheme prefer-dark 2>/dev/null || true
  run gsettings set org.gnome.desktop.interface gtk-theme Adwaita-dark 2>/dev/null || true
  run gsettings set org.gnome.desktop.interface icon-theme Papirus-Dark 2>/dev/null || true
  run gsettings set org.gnome.desktop.interface font-name 'Inter 11' 2>/dev/null || true
  run gsettings set org.gnome.desktop.interface monospace-font-name 'JetBrains Mono 11' 2>/dev/null || true
  run gsettings set org.gnome.desktop.interface cursor-theme Adwaita 2>/dev/null || true
fi

# Tell you about anything still missing
need=(Hyprland hyprlock hypridle waybar fuzzel mako kitty swaybg grim slurp wl-copy brightnessctl wpctl)
miss=(); for c in "${need[@]}"; do command -v "$c" >/dev/null || miss+=("$c"); done
[ ${#miss[@]} -eq 0 ] || p "Still missing: ${miss[*]}  (run: bash install.sh --deps)"

if [ -n "${HYPRLAND_INSTANCE_SIGNATURE:-}" ] && [ $DRY = 0 ]; then
  hyprctl reload >/dev/null && p "Reloaded Hyprland"
  pkill -x waybar; (setsid -f waybar >/dev/null 2>&1)
  pkill -x mako;   (setsid -f mako >/dev/null 2>&1)
  "$CFG/hypr/scripts/wallpaper" restore
else
  p "Done. Log out, pick Hyprland on the login screen, and log in."
fi
[ -d "$BACKUP" ] && p "Your old configs are in $BACKUP (undo with: bash install.sh --restore)"
p "Super + / shows every shortcut. grow together."
