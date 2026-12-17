#!/usr/bin/env bash
# Packages the SymbioteOS apps in this folder into release downloads.
# Usage: tools/make-release.sh [OUT_DIR] [--wallpapers DIR] [--apks DIR]
#   OUT_DIR       where the files go (default: ./dist, ignored by Git)
#   --wallpapers  folder of orchid PNGs to bundle with the Hyprland rice and as a zip
#   --apks        folder of signed Toxin APKs (from toxin-notes/android/build-all.sh)
set -euo pipefail
HERE="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$HERE/dist"; WALL=""; APKS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --wallpapers) WALL="$2"; shift 2 ;;
    --apks) APKS="$2"; shift 2 ;;
    *) OUT="$1"; shift ;;
  esac
done
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"
pack() { # pack <name> <folder> : tar.gz with one top folder <name>/, no tests
  local name="$1" src="$2" tmp; tmp="$(mktemp -d)"
  cp -a "$src" "$tmp/$name"
  rm -rf "$tmp/$name/test" "$tmp/$name/dist"
  find "$tmp/$name" \( -name '*.keystore' -o -name '*.jks' -o -name '.env' \) -delete
  tar -C "$tmp" -czf "$OUT/$name.tar.gz" "$name"
  rm -rf "$tmp"; echo "  $name.tar.gz"
}
echo "Packaging into $OUT"
for app in symbiote-notes symbiote-notes-writing vault-apps content-calendar-mail symbiote-code \
           proton-drive docs-sheets ebook-reader toxin-notes symbiote-browser media-server; do
  pack "$app" "$HERE/$app"
done
tar -C "$HERE" -czf "$OUT/symbiote-icons.tar.gz" icons && echo "  symbiote-icons.tar.gz"
# Hyprland rice: the installer expects a folder named symbiote-hyprland with wallpapers/
tmp="$(mktemp -d)"; cp -a "$HERE/hyprland-rice" "$tmp/symbiote-hyprland"; mkdir -p "$tmp/symbiote-hyprland/wallpapers"
if [ -n "$WALL" ]; then cp "$WALL"/*.png "$tmp/symbiote-hyprland/wallpapers/"; (cd "$WALL" && zip -qj "$OUT/symbioteos-wallpapers.zip" ./*.png) && echo "  symbioteos-wallpapers.zip"
else echo "  (no --wallpapers given: the rice is packed without wallpapers)"; fi
tar -C "$tmp" -czf "$OUT/symbiote-hyprland.tar.gz" symbiote-hyprland; rm -rf "$tmp"; echo "  symbiote-hyprland.tar.gz"
if [ -n "$APKS" ]; then
  (cd "$APKS" && zip -qj "$OUT/toxin-apks.zip" ./toxin-*.apk) && echo "  toxin-apks.zip"
fi
cp "$HERE/install/symbiote-install.sh" "$OUT/" && echo "  symbiote-install.sh"
(cd "$OUT" && rm -f SHA256SUMS && sha256sum -- * > SHA256SUMS) && echo "  SHA256SUMS"
