#!/usr/bin/env bash
# Runs a script inside a real, headless GNOME Shell with stand-ins for the system services it wants.
# In a RHEL 10 or AlmaLinux 10 container, as a normal user, with symbiote-theme installed and python-dbusmock from pip:
#   bash session.sh undo.sh     bash session.sh screens.sh
# Never run it on your own desktop account: it changes that account's settings.
set -u
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
[ -f /.dockerenv ] || [ -f /run/.containerenv ] || { echo "Only in a container." >&2; exit 1; }
# Needed once per container, as root: mkdir -m1777 /tmp/.X11-unix
XDG_RUNTIME_DIR=$(mktemp -d); export XDG_RUNTIME_DIR
export XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=GNOME XDG_SESSION_ID=c1 LIBGL_ALWAYS_SOFTWARE=1 GSK_RENDERER=cairo GTK_A11Y=none LANG=C.UTF-8
ext=$HOME/.local/share/gnome-shell/extensions/unsafe@test; mkdir -p "$ext"
echo '{"uuid":"unsafe@test","name":"test","description":"Lets the test ask the shell for screenshots","shell-version":["49"],"url":""}' > "$ext/metadata.json"
cat > "$ext/extension.js" <<'JS'
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
export default class E extends Extension { enable() { global.context.unsafe_mode = true; } disable() {} }
JS
{ read -r DBUS_SYSTEM_BUS_ADDRESS; read -r bus; } < <(dbus-daemon --session --fork --print-address=1 --print-pid=1); export DBUS_SYSTEM_BUS_ADDRESS
for t in logind upower polkitd; do python3 -m dbusmock --system --template $t >/dev/null 2>&1 & done
python3 -m dbusmock --system org.gnome.DisplayManager /org/gnome/DisplayManager/Manager org.gnome.DisplayManager.Manager >/dev/null 2>&1 &
python3 - <<'PY'
import dbus, getpass, os, time
bus = dbus.bus.BusConnection(os.environ['DBUS_SYSTEM_BUS_ADDRESS'])
def mock(name, path):
    for _ in range(100):
        try: return dbus.Interface(bus.get_object(name, path), 'org.freedesktop.DBus.Mock')
        except dbus.DBusException: time.sleep(.1)
    raise SystemExit(name + ' did not start')
login = mock('org.freedesktop.login1', '/org/freedesktop/login1')
login.AddSeat('seat0'); login.AddSession('c1', 'seat0', dbus.UInt32(os.getuid()), getpass.getuser(), True)
mock('org.gnome.DisplayManager', '/org/gnome/DisplayManager/Manager').AddProperty('org.gnome.DisplayManager.Manager', 'Version', '49.0')
PY
export HERE=$here SCRIPT=$here/$1 LOG=${LOG:-/tmp/shell-$(id -un).log}
# shellcheck disable=SC2016
dbus-run-session -- bash -c '
  gsettings set org.gnome.shell welcome-dialog-last-shown-version 99
  on=$(gsettings get org.gnome.shell enabled-extensions | sed "s/^@as //")
  case $on in *unsafe@test*) ;; "[]") gsettings set org.gnome.shell enabled-extensions "[\"unsafe@test\"]" ;; *) gsettings set org.gnome.shell enabled-extensions "${on%]}, \"unsafe@test\"]" ;; esac
  gnome-shell --wayland --headless --virtual-monitor "${MONITOR:-1920x1280}" --wayland-display wayland-t >"$LOG" 2>&1 & shell=$!
  export WAYLAND_DISPLAY=wayland-t
  ev() { gdbus call --session -d org.gnome.Shell -o /org/gnome/Shell -m org.gnome.Shell.Eval "$1"; }
  shot() { gdbus call --session -d org.gnome.Shell.Screenshot -o /org/gnome/Shell/Screenshot -m org.gnome.Shell.Screenshot.Screenshot false false "${SHOTS:-/tmp}/$1.png"; }
  export -f ev shot
  for _ in $(seq 60); do ev "Main.layoutManager._startingUp" 2>/dev/null | grep -q "true, .false" && break; sleep .5; done
  bash "$SCRIPT"; code=$?
  kill $shell; exit $code' </dev/null; code=$?
pkill -u "$(id -u)" -f dbusmock; kill "$bus"
exit $code
