#!/usr/bin/env bash
# SymbioteOS media setup: Jellyfin (movies, shows, music) and Immich (photos, videos) on this machine.
# Run as your normal user; it asks for your sudo password when it needs it.
#   bash setup.sh                 set up both (safe to run again: it updates and keeps your data)
#   bash setup.sh jellyfin        only Jellyfin
#   bash setup.sh immich          only Immich
#   bash setup.sh --status        show what is running and where
#   bash setup.sh --uninstall jellyfin|immich [--purge]
#                                 remove one. Your media and photo folders are never deleted.
set -eu
SRC="$(cd "$(dirname "$0")" && pwd)"
R="${SYMBIOTE_ROOT:-}"                       # tests only: prefix for /etc paths
SUDO="sudo"; [ "$(id -u)" = 0 ] && SUDO=""
if [ "$(id -u)" = 0 ] && [ -z "${SYMBIOTE_ALLOW_ROOT:-}" ]; then
  echo "Run this as your normal user (not with sudo). It calls sudo itself when needed."; exit 1
fi
DATA="${XDG_DATA_HOME:-$HOME/.local/share}/symbiote-media"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor/256x256/apps"
MEDIA="${SYMBIOTE_MEDIA_DIR:-$HOME/Media}"
PHOTOS="${SYMBIOTE_PHOTOS_DIR:-$HOME/Pictures/Immich}"
IMMICH="$DATA/immich"
JF_PORT=8096; IM_PORT=2283

say()  { printf '\n\033[1;35m== %s\033[0m\n' "$*"; }
ok()   { printf '   \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '   \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31mStopped:\033[0m %s\n' "$*"; exit 1; }
rhel_like() { . "$R/etc/os-release"; case " ${ID:-} ${ID_LIKE:-} " in *" rhel "*|*" fedora "*) return 0;; esac; return 1; }
need_sudo() { [ -z "$SUDO" ] && return; command -v sudo >/dev/null || die "sudo isn't installed. As root run:  apt install sudo && usermod -aG sudo $USER   then log out and in."; }
codename() { . "$R/etc/os-release"; echo "${VERSION_CODENAME:-}"; }
distro()   { . "$R/etc/os-release"; case "${ID:-} ${ID_LIKE:-}" in *ubuntu*) echo ubuntu;; *) echo debian;; esac; }
arch()     { dpkg --print-architecture; }
host_name() { hostname 2>/dev/null || echo localhost; }

launcher() { # id name url comment
  mkdir -p "$APPS" "$ICONS"
  cp -f "$SRC/icons/$1.png" "$ICONS/symbiote-$1.png"
  cat > "$APPS/symbiote-$1.desktop" <<D
[Desktop Entry]
Type=Application
Name=$2
Comment=$4
Exec=xdg-open $3
Icon=symbiote-$1
Terminal=false
Categories=AudioVideo;Graphics;
StartupNotify=false
D
  command -v update-desktop-database >/dev/null && update-desktop-database -q "$APPS" || true
  ok "Launcher \"$2\" added to your app menu"
}

# ---------------- Jellyfin ----------------
branding() { # Jellyfin's branding.xml with the orchid theme
  python3 - "$SRC/jellyfin/orchid.css" <<'PY'
import sys, html
css = open(sys.argv[1], encoding="utf-8").read()
print('<?xml version="1.0" encoding="utf-8"?>')
print('<BrandingOptions xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">')
print('  <LoginDisclaimer>SymbioteOS media · grow together</LoginDisclaimer>')
print('  <CustomCss>' + html.escape(css, quote=False) + '</CustomCss>')
print('  <SplashscreenEnabled>false</SplashscreenEnabled>')
print('</BrandingOptions>')
PY
}
jellyfin_install() {
  say "Jellyfin"
  need_sudo
  local os cn ar; os="$(distro)"; cn="$(codename)"; ar="$(arch)"
  [ -n "$cn" ] || die "Can't read the release codename from /etc/os-release."
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq curl gnupg acl ca-certificates >/dev/null
  $SUDO mkdir -p "$R/etc/apt/keyrings"
  if [ ! -s "$R/etc/apt/keyrings/jellyfin.gpg" ]; then
    curl -fsSL https://repo.jellyfin.org/jellyfin_team.gpg.key | $SUDO gpg --dearmor --yes -o "$R/etc/apt/keyrings/jellyfin.gpg"
  fi
  write_jf_sources() {
    printf 'Types: deb\nURIs: https://repo.jellyfin.org/%s\nSuites: %s\nComponents: main\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/jellyfin.gpg\n' "$os" "$1" "$ar" \
      | $SUDO tee "$R/etc/apt/sources.list.d/jellyfin.sources" >/dev/null
  }
  write_jf_sources "$cn"
  if ! $SUDO apt-get update -qq 2>/dev/null || [ -z "$(apt-cache policy jellyfin 2>/dev/null | awk '/Candidate:/{print $2}' | grep -v none)" ]; then
    [ "$os" = debian ] || die "Jellyfin's repository has nothing for $os $cn yet."
    warn "Jellyfin's repository has no '$cn' build yet, using the bookworm build instead"
    write_jf_sources bookworm; $SUDO apt-get update -qq
  fi
  ok "Jellyfin repository added ($os $cn, $ar)"
  # Debian 13: the server crash-loops without ICU, so make sure the newest libicu is present.
  local icu; icu="$(apt-cache search --names-only '^libicu[0-9]+$' 2>/dev/null | awk '{print $1}' | sort -V | tail -1)"
  $SUDO apt-get install -y -qq jellyfin ${icu:+"$icu"} >/dev/null
  ok "Jellyfin installed"

  # Orchid theme: Jellyfin reads its Custom CSS from branding.xml
  local B="$R/etc/jellyfin/branding.xml" tmp; tmp="$(mktemp)"
  branding > "$tmp"
  $SUDO mkdir -p "$R/etc/jellyfin"
  if [ -f "$B" ] && ! $SUDO cmp -s "$B" "$tmp" && [ ! -f "$B.before-orchid" ]; then
    $SUDO cp -p "$B" "$B.before-orchid"; warn "Your old branding settings are saved as $B.before-orchid"
  fi
  $SUDO install -m 644 "$tmp" "$B"; rm -f "$tmp"
  id jellyfin >/dev/null 2>&1 && $SUDO chown jellyfin:jellyfin "$B" 2>/dev/null || true
  ok "Orchid theme applied (Dashboard > General > Custom CSS shows it)"

  # Media folders Jellyfin can read without opening up the rest of your home
  mkdir -p "$MEDIA/Movies" "$MEDIA/Shows" "$MEDIA/Music" "$MEDIA/Home Videos"
  if id jellyfin >/dev/null 2>&1; then
    local d="$MEDIA"; while d="$(dirname "$d")"; [ "$d" != "/" ]; do   # let it pass through parents (Debian homes are 0700)
      case "$(stat -c %A "$d")" in *x|*t) ;; *) setfacl -m u:jellyfin:x "$d" 2>/dev/null || $SUDO setfacl -m u:jellyfin:x "$d";; esac; done
    setfacl -R -m u:jellyfin:rX "$MEDIA" && setfacl -R -d -m u:jellyfin:rX "$MEDIA"
    ok "Jellyfin can read $MEDIA (Movies, Shows, Music, Home Videos)"
  fi
  $SUDO systemctl enable --now jellyfin >/dev/null 2>&1 || true
  $SUDO systemctl restart jellyfin || true
  launcher jellyfin "Jellyfin" "http://localhost:$JF_PORT" "Movies, shows and music"
  wait_http "http://localhost:$JF_PORT/health" Jellyfin 60 \
    && ok "Running at http://localhost:$JF_PORT  (on your tailnet: http://$(host_name):$JF_PORT)"
}

wait_http() { # url name seconds
  local i=0; while [ $i -lt "$3" ]; do curl -fsS -o /dev/null --max-time 2 "$1" 2>/dev/null && return 0; sleep 2; i=$((i+2)); done
  warn "$2 didn't answer at $1 yet. Check:  bash $0 --status"; return 1
}

# ---------------- Docker (for Immich) ----------------
docker_ok() { $SUDO docker compose version >/dev/null 2>&1 || return 1
  local v; v="$($SUDO docker version --format '{{.Server.Version}}' 2>/dev/null | cut -d. -f1)"; [ "${v:-0}" -ge 25 ] 2>/dev/null; }
docker_install() {
  if docker_ok; then ok "Docker with Compose v2 is ready"; return; fi
  if dpkg -s docker.io >/dev/null 2>&1; then
    die "Debian's docker.io package is installed, which Immich doesn't support well. Remove it with
     sudo apt remove docker.io docker-compose
   (your containers' data stays in /var/lib/docker) and run this again."
  fi
  local os cn; os="$(distro)"; cn="$(codename)"
  $SUDO install -m 0755 -d "$R/etc/apt/keyrings"
  $SUDO curl -fsSL "https://download.docker.com/linux/$os/gpg" -o "$R/etc/apt/keyrings/docker.asc"
  $SUDO chmod a+r "$R/etc/apt/keyrings/docker.asc"
  printf 'Types: deb\nURIs: https://download.docker.com/linux/%s\nSuites: %s\nComponents: stable\nArchitectures: %s\nSigned-By: /etc/apt/keyrings/docker.asc\n' "$os" "$cn" "$(arch)" \
    | $SUDO tee "$R/etc/apt/sources.list.d/docker.sources" >/dev/null
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
  $SUDO systemctl enable --now docker >/dev/null 2>&1 || true
  docker_ok || die "Docker installed but 'docker compose' doesn't work. Try: sudo systemctl status docker"
  ok "Docker installed from Docker's repository"
}

# ---------------- Immich ----------------
immich_env() { # fill in Immich's example settings
  local pw tz; pw="$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 32)"
  tz="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo Etc/UTC)"
  sed -i \
    -e "s|^UPLOAD_LOCATION=.*|UPLOAD_LOCATION=$PHOTOS|" \
    -e "s|^DB_DATA_LOCATION=.*|DB_DATA_LOCATION=$IMMICH/postgres|" \
    -e "s|^DB_PASSWORD=.*|DB_PASSWORD=$pw|" \
    -e "s|^# *TZ=.*|TZ=$tz|" "$IMMICH/.env"
  grep -q '^TZ=' "$IMMICH/.env" || echo "TZ=$tz" >> "$IMMICH/.env"
  chmod 600 "$IMMICH/.env"
  ok "Settings written to $IMMICH/.env (photos in $PHOTOS, random database password)"
}
immich_install() {
  say "Immich"
  need_sudo
  $SUDO apt-get update -qq; $SUDO apt-get install -y -qq curl ca-certificates >/dev/null
  docker_install
  mkdir -p "$IMMICH" "$PHOTOS"
  curl -fsSL -o "$IMMICH/docker-compose.yml" https://github.com/immich-app/immich/releases/latest/download/docker-compose.yml
  if [ ! -f "$IMMICH/.env" ]; then
    curl -fsSL -o "$IMMICH/.env" https://github.com/immich-app/immich/releases/latest/download/example.env
    immich_env
  else
    ok "Keeping your existing $IMMICH/.env"
  fi
  # Older Docker engines reject start_interval; ours is 25+, but keep the compose file usable either way
  echo "   Downloading Immich (about 2 GB the first time)…"
  (cd "$IMMICH" && $SUDO docker compose pull -q && $SUDO docker compose up -d --remove-orphans) || die "docker compose failed. Logs:  cd $IMMICH && sudo docker compose logs"
  launcher immich "Immich" "http://localhost:$IM_PORT" "Photos and videos"
  wait_http "http://localhost:$IM_PORT/api/server/ping" Immich 180 \
    && ok "Running at http://localhost:$IM_PORT  (on your tailnet: http://$(host_name):$IM_PORT)"
}

status() {
  say "Status"
  if systemctl is-active --quiet jellyfin 2>/dev/null; then ok "Jellyfin service running"; else warn "Jellyfin service not running"; fi
  curl -fsS -o /dev/null --max-time 2 "http://localhost:$JF_PORT/health" 2>/dev/null && ok "Jellyfin answers at http://localhost:$JF_PORT" || warn "Jellyfin not answering on :$JF_PORT"
  if [ -f "$IMMICH/docker-compose.yml" ]; then (cd "$IMMICH" && $SUDO docker compose ps --format '   {{.Name}}: {{.State}}' 2>/dev/null) || true; fi
  curl -fsS -o /dev/null --max-time 2 "http://localhost:$IM_PORT/api/server/ping" 2>/dev/null && ok "Immich answers at http://localhost:$IM_PORT" || warn "Immich not answering on :$IM_PORT"
  echo "   Media folder: $MEDIA    Photos folder: $PHOTOS"
}

uninstall() {
  need_sudo
  case "${1:-}" in
    jellyfin)
      $SUDO systemctl disable --now jellyfin 2>/dev/null || true
      if [ "${2:-}" = --purge ]; then $SUDO apt-get purge -y -qq jellyfin jellyfin-server jellyfin-web 2>/dev/null || true; $SUDO rm -rf "$R/var/lib/jellyfin" "$R/etc/jellyfin"
      else $SUDO apt-get remove -y -qq jellyfin jellyfin-server jellyfin-web 2>/dev/null || true; fi
      $SUDO rm -f "$R/etc/apt/sources.list.d/jellyfin.sources"
      rm -f "$APPS/symbiote-jellyfin.desktop" "$ICONS/symbiote-jellyfin.png"
      ok "Jellyfin removed${2:+ with its library database}. $MEDIA is untouched." ;;
    immich)
      [ -f "$IMMICH/docker-compose.yml" ] && (cd "$IMMICH" && $SUDO docker compose down) || true
      rm -f "$APPS/symbiote-immich.desktop" "$ICONS/symbiote-immich.png"
      if [ "${2:-}" = --purge ]; then $SUDO rm -rf "$IMMICH"; ok "Immich removed with its database. Photos in $PHOTOS are untouched."
      else ok "Immich stopped. Database kept in $IMMICH (add --purge to delete it). Photos in $PHOTOS are untouched."; fi ;;
    *) die "Say which one:  --uninstall jellyfin  or  --uninstall immich" ;;
  esac
}

next() {
say "Next"
echo "   Open Jellyfin and Immich from your app menu. The first visit asks you to make an admin account."
echo "   Jellyfin: add libraries from $MEDIA. Immich: install the phone app and point it at http://$(host_name):$IM_PORT"
}
# RHEL, its rebuilds and Fedora run both apps with Podman instead (same commands and folders).
if rhel_like; then . "$SRC/podman.sh"; fi

case "${1:-all}" in
  all) jellyfin_install; immich_install; status; next ;;
  jellyfin) jellyfin_install; next ;;
  immich) immich_install; next ;;
  --status) status ;;
  --uninstall) shift; uninstall "$@" ;;
  -h|--help) sed -n '2,10p' "$0" ;;
  *) die "Unknown option $1 (try --help)" ;;
esac
