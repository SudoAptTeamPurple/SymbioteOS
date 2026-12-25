#!/usr/bin/env bash
# Applies the look over settings and a stylesheet of the user's own, twice, and checks that undo puts everything back.
set -u
css=$HOME/.config/gtk-4.0/gtk.css; fail=0
is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: $2"; fail=1; fi; }
symbiote-cuttlefish undo >/dev/null
mkdir -p "$(dirname "$css")"; echo 'label { color: pink; }' > "$css"
gsettings set org.gnome.desktop.interface icon-theme hicolor
gsettings set org.gnome.shell disabled-extensions "['x@y', 'dash-to-dock@micxgx.gmail.com']"
# Only the places the look touches: background services write their own notes elsewhere.
snap() { for d in desktop shell TextEditor Ptyxis; do dconf dump "/org/gnome/$d/" | grep -vE 'uuid|^$|^\[/\]'; done; cat "$css"; }
before=$(snap)
symbiote-cuttlefish apply >/dev/null && symbiote-cuttlefish apply >/dev/null; is "apply works twice" $? 0
sleep 3
is "the shell uses our stylesheet" "$(ev 'Main.getThemeStylesheet().get_path()')" "(true, '\"/usr/share/themes/Symbiote/gnome-shell/gnome-shell.css\"')"
is "both extensions run" "$(gnome-extensions list --enabled --active | grep -cE 'user-theme|dash-to-dock')" 2
is "their own style rule is kept" "$(grep -c pink "$css")" 1
symbiote-cuttlefish undo >/dev/null; sleep 2
is "undo gives the same settings" "$(diff <(echo "$before") <(snap))" ""
is "the shell is back to stock" "$(ev 'String(Main.getThemeStylesheet())')" "(true, '\"null\"')"
is "nothing is left behind" "$(ls -d ~/.local/state/symbiote-theme ~/.local/share/org.gnome.Ptyxis/palettes/symbiote.palette 2>/dev/null)" ""
rm -f "$css"; symbiote-cuttlefish apply >/dev/null; symbiote-cuttlefish undo >/dev/null
is "no stylesheet before, none after" "$([ -e "$css" ] && echo there)" ""
exit $fail
