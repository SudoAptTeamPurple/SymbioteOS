# shellcheck shell=bash
# Jellyfin and Immich on RHEL, with rootless Podman and systemd user services ("quadlets").
# Read by setup.sh, which defines the folders, ports and messages used here.
# https://jellyfin.org/docs/general/installation/container  https://docs.podman.io (podman-systemd.unit)
UNITS="${XDG_CONFIG_HOME:-$HOME/.config}/containers/systemd"
UC() { systemctl --user "$@"; }

podman_ready() {
  if ! command -v podman >/dev/null; then
    need_sudo; echo "   Installing Podman"; $SUDO dnf install -y -q podman >/dev/null || die "Podman could not be installed."
  fi
  UC show-environment >/dev/null 2>&1 || die "Your user services aren't reachable. Run this from your desktop or an SSH login, not through su or sudo."
  # Keep the services running when you are logged out, and start them with the computer.
  [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null)" = yes ] || { need_sudo; $SUDO loginctl enable-linger "$(id -un)"; }
  case "$DATA$MEDIA$PHOTOS" in *[[:space:]]*) die "Podman services can't use folders with spaces in their path.";; esac
  mkdir -p "$UNITS"
}

tailnet_ip() { command -v tailscale >/dev/null && tailscale ip -4 2>/dev/null | head -1 || true; }
ports() { # port: this computer and the tailnet only, never every address
  local ip; ip="$(tailnet_ip)"
  echo "PublishPort=127.0.0.1:$1:$1"
  if [ -n "$ip" ]; then echo "PublishPort=$ip:$1:$1"; fi
}
service() { # retries, so a tailnet address that comes up late at boot is fine
  printf '\n[Service]\nRestart=always\nRestartSec=15\nTimeoutStartSec=900\n\n[Install]\nWantedBy=default.target\n'
}
where() { # port
  local ip; ip="$(tailnet_ip)"
  if [ -n "$ip" ]; then
    ok "Running at http://localhost:$1  (on your tailnet: http://$(host_name):$1)"
    echo "   To let your other tailnet devices through the firewall, run once:"
    echo "     sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=100.64.0.0/10 port port=$1 protocol=tcp accept' && sudo firewall-cmd --reload"
  else ok "Running at http://localhost:$1  (this computer only; connect Tailscale and run this again for your other devices)"; fi
}

jellyfin_install() {
  say "Jellyfin"
  podman_ready
  local C="$DATA/jellyfin/config" B tmp
  mkdir -p "$C/config" "$DATA/jellyfin/cache" "$MEDIA/Movies" "$MEDIA/Shows" "$MEDIA/Music" "$MEDIA/Home Videos"
  B="$C/config/branding.xml"; tmp="$(mktemp)"; branding > "$tmp"
  if [ -f "$B" ] && ! cmp -s "$B" "$tmp" && [ ! -f "$B.before-orchid" ]; then
    cp -p "$B" "$B.before-orchid"; warn "Your old branding settings are saved as $B.before-orchid"
  fi
  cat "$tmp" > "$B"; rm -f "$tmp"
  { cat <<U
[Unit]
Description=Jellyfin (SymbioteOS media)

[Container]
Image=docker.io/jellyfin/jellyfin:latest
ContainerName=symbiote-jellyfin
AutoUpdate=registry
UserNS=keep-id
Volume=$C:/config:Z
Volume=$DATA/jellyfin/cache:/cache:Z
Volume=$MEDIA:/media:ro,z
U
    ports "$JF_PORT"; service; } > "$UNITS/symbiote-jellyfin.container"
  echo "   Downloading Jellyfin…"
  podman pull -q docker.io/jellyfin/jellyfin:latest >/dev/null || die "Jellyfin could not be downloaded."
  UC daemon-reload
  UC restart symbiote-jellyfin || die "Jellyfin didn't start. See:  journalctl --user -u symbiote-jellyfin -n 50"
  ok "Jellyfin installed with the orchid theme"
  launcher jellyfin "Jellyfin" "http://localhost:$JF_PORT" "Movies, shows and music"
  if wait_http "http://localhost:$JF_PORT/health" Jellyfin 120; then where "$JF_PORT"; fi
}

immich_unit() { # name image, extra [Container] lines on stdin
  { printf '[Unit]\nDescription=Immich %s (SymbioteOS media)\n' "$1"
    if [ "$1" = server ]; then printf 'Wants=symbiote-immich-redis.service symbiote-immich-database.service symbiote-immich-machine-learning.service\nAfter=symbiote-immich-redis.service symbiote-immich-database.service\n'; fi
    printf '\n[Container]\nImage=%s\nContainerName=symbiote-immich-%s\nNetwork=symbiote-immich.network\n' "$2" "$1"
    cat; service; } > "$UNITS/symbiote-immich-$1.container"
}
immich_install() {
  say "Immich"
  podman_ready
  mkdir -p "$IMMICH/cache" "$PHOTOS"
  curl -fsSL -o "$IMMICH/docker-compose.yml" https://github.com/immich-app/immich/releases/latest/download/docker-compose.yml
  if [ ! -f "$IMMICH/.env" ]; then
    curl -fsSL -o "$IMMICH/.env" https://github.com/immich-app/immich/releases/latest/download/example.env
    immich_env
  else ok "Keeping your existing $IMMICH/.env"; fi

  # The images come from Immich's own compose file, so they always fit the release.
  local ver server ml redis db i
  ver="$(sed -n 's/^IMMICH_VERSION=//p' "$IMMICH/.env")"
  image() { awk -v s="  $1:" '$0==s{f=1;next} /^  [^ ]/{f=0} f&&$1=="image:"{print $2;exit}' "$IMMICH/docker-compose.yml" | sed "s/\${IMMICH_VERSION:-release}/${ver:-release}/"; }
  server="$(image immich-server)"; ml="$(image immich-machine-learning)"; redis="$(image redis)"; db="$(image database)"
  for i in "$server" "$ml" "$redis" "$db"; do case "$i" in *'$'*|"") die "Immich changed its compose file, so this script needs an update.";; esac; done

  printf '[Network]\nNetworkName=symbiote-immich\n' > "$UNITS/symbiote-immich.network"
  immich_unit redis "$redis" <<< "NetworkAlias=redis"
  # The database gets its login from a private file, so the password is not in the unit.
  immich_unit database "$db" <<U
NetworkAlias=database
EnvironmentFile=$IMMICH/database.env
ShmSize=128mb
Volume=symbiote-immich-db:/var/lib/postgresql/data
U
  (umask 077; sed -n -e 's/^DB_PASSWORD=/POSTGRES_PASSWORD=/p' -e 's/^DB_USERNAME=/POSTGRES_USER=/p' -e 's/^DB_DATABASE_NAME=/POSTGRES_DB=/p' "$IMMICH/.env" > "$IMMICH/database.env"
    echo "POSTGRES_INITDB_ARGS=--data-checksums" >> "$IMMICH/database.env")
  immich_unit machine-learning "$ml" <<U
NetworkAlias=immich-machine-learning
EnvironmentFile=$IMMICH/.env
Volume=symbiote-immich-models:/cache
U
  { cat <<U
NetworkAlias=immich-server
EnvironmentFile=$IMMICH/.env
Volume=$PHOTOS:/data:z
Volume=$IMMICH/cache:/cache:Z
Volume=/etc/localtime:/etc/localtime:ro
U
    ports "$IM_PORT"; } | immich_unit server "$server"

  echo "   Downloading Immich (about 2 GB the first time)…"
  for i in "$redis" "$db" "$ml" "$server"; do podman pull -q "$i" >/dev/null || die "Could not download $i"; done
  UC daemon-reload
  UC restart symbiote-immich-redis symbiote-immich-database symbiote-immich-machine-learning symbiote-immich-server \
    || die "Immich didn't start. See:  journalctl --user -u 'symbiote-immich-*' -n 80"
  launcher immich "Immich" "http://localhost:$IM_PORT" "Photos and videos"
  if wait_http "http://localhost:$IM_PORT/api/server/ping" Immich 240; then where "$IM_PORT"; fi
}

status() {
  say "Status"
  podman ps -a --filter name=symbiote- --format '   {{.Names}}: {{.Status}}' 2>/dev/null || true
  curl -fsS -o /dev/null --max-time 2 "http://localhost:$JF_PORT/health" 2>/dev/null && ok "Jellyfin answers at http://localhost:$JF_PORT" || warn "Jellyfin not answering on :$JF_PORT"
  curl -fsS -o /dev/null --max-time 2 "http://localhost:$IM_PORT/api/server/ping" 2>/dev/null && ok "Immich answers at http://localhost:$IM_PORT" || warn "Immich not answering on :$IM_PORT"
  echo "   Media folder: $MEDIA    Photos folder: $PHOTOS"
}

uninstall() {
  local s
  case "${1:-}" in
    jellyfin)
      UC stop symbiote-jellyfin 2>/dev/null || true
      rm -f "$UNITS/symbiote-jellyfin.container" "$APPS/symbiote-jellyfin.desktop" "$ICONS/symbiote-jellyfin.png"; UC daemon-reload
      if [ "${2:-}" = --purge ]; then rm -rf "${DATA:?}/jellyfin"; fi
      ok "Jellyfin removed${2:+ with its library database}. $MEDIA is untouched." ;;
    immich)
      for s in server machine-learning database redis; do UC stop "symbiote-immich-$s" 2>/dev/null || true; rm -f "$UNITS/symbiote-immich-$s.container"; done
      UC stop symbiote-immich-network 2>/dev/null || true
      rm -f "$UNITS/symbiote-immich.network" "$APPS/symbiote-immich.desktop" "$ICONS/symbiote-immich.png"; UC daemon-reload
      podman network rm symbiote-immich >/dev/null 2>&1 || true
      if [ "${2:-}" = --purge ]; then podman volume rm symbiote-immich-db symbiote-immich-models >/dev/null 2>&1 || true; rm -rf "$IMMICH"; ok "Immich removed with its database. Photos in $PHOTOS are untouched."
      else ok "Immich stopped. Database kept in the Podman volume symbiote-immich-db (add --purge to delete it). Photos in $PHOTOS are untouched."; fi ;;
    *) die "Say which one:  --uninstall jellyfin  or  --uninstall immich" ;;
  esac
}

next() {
  say "Next"
  echo "   Open Jellyfin and Immich from your app menu. The first visit asks you to make an admin account."
  echo "   Jellyfin: add libraries from /media (your $MEDIA). Immich on your phone: http://$(host_name):$IM_PORT, once your tailnet is let through."
}
