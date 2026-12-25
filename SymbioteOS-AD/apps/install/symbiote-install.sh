#!/usr/bin/env bash
# SymbioteOS installer: downloads one part from the GitHub release and runs its own installer.
# Usage: bash symbiote-install.sh <part> [--tag TAG] [-- extra args for the part's installer]
# Parts:
#   browser       Symbiote Orbweaver (Firefox ESR profile + launcher), runs install.sh
#   media-server  Jellyfin + Immich in Docker, runs setup.sh (asks for sudo itself)
#   rice          Orchid Hyprland rice, runs install.sh (add -- --deps the first time)
#   apps          desktop HTML apps, unpacked to ~/SymbioteOS-apps (see the README there)
#   wallpapers    orchid wallpapers to ~/Pictures/SymbioteOS
#   toxin         Toxin Android APKs to ~/Downloads/toxin-apks (copy to the phone and install)
#   list          show the files in the release
set -euo pipefail
REPO="SudoAptTeamPurple/SymbioteOS"
PART="${1:-}"; shift || true
TAG="latest"; EXTRA=()
while [ $# -gt 0 ]; do
  case "$1" in --tag) TAG="$2"; shift 2 ;; --) shift; EXTRA=("$@"); break ;; *) EXTRA+=("$1"); shift ;; esac
done
if [ "$TAG" = latest ]; then BASE="https://github.com/$REPO/releases/latest/download"
else BASE="https://github.com/$REPO/releases/download/$TAG"; fi
WORK="${XDG_CACHE_HOME:-$HOME/.cache}/symbiote-install"; mkdir -p "$WORK"
get() { # get <file>: download and check against SHA256SUMS
  echo "Downloading $1"
  curl -fL --proto '=https' -o "$WORK/$1" "$BASE/$1"
  curl -fsL --proto '=https' -o "$WORK/SHA256SUMS" "$BASE/SHA256SUMS"
  (cd "$WORK" && grep " $1\$" SHA256SUMS | sha256sum -c -) || { echo "Checksum failed for $1" >&2; exit 1; }
}
unpack() { get "$1.tar.gz"; rm -rf "${WORK:?}/$1"; tar -C "$WORK" -xzf "$WORK/$1.tar.gz"; }
case "$PART" in
  browser)      unpack symbiote-browser; bash "$WORK/symbiote-browser/install.sh" "${EXTRA[@]}" ;;
  media-server) unpack media-server; bash "$WORK/media-server/setup.sh" "${EXTRA[@]}" ;;
  rice)         unpack symbiote-hyprland; bash "$WORK/symbiote-hyprland/install.sh" "${EXTRA[@]}" ;;
  apps)
    DEST="$HOME/SymbioteOS-apps"; mkdir -p "$DEST"
    for a in symbiote-notes symbiote-notes-writing vault-apps content-calendar-mail symbiote-code proton-drive docs-sheets ebook-reader toxin-notes; do
      unpack "$a"; rm -rf "${DEST:?}/$a"; cp -a "$WORK/$a" "$DEST/$a"
    done
    echo "Apps are in $DEST. They run in the Claude desktop app: publish a folder as an artifact, then use Install as app (see each README)." ;;
  wallpapers)   get symbioteos-wallpapers.zip; mkdir -p "$HOME/Pictures/SymbioteOS"; unzip -qo "$WORK/symbioteos-wallpapers.zip" -d "$HOME/Pictures/SymbioteOS"; echo "Saved to ~/Pictures/SymbioteOS" ;;
  toxin)        get toxin-apks.zip; mkdir -p "$HOME/Downloads/toxin-apks"; unzip -qo "$WORK/toxin-apks.zip" -d "$HOME/Downloads/toxin-apks"; echo "APKs are in ~/Downloads/toxin-apks. Copy them to the phone and install (allow installs from your file manager)." ;;
  list)         curl -fsL "https://api.github.com/repos/$REPO/releases/$([ "$TAG" = latest ] && echo latest || echo "tags/$TAG")" | grep -o '"name": *"[^"]*"' | sed 's/"name": *//' ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac
