#!/usr/bin/env bash
# Inside session.sh, in a container, as the account that gets the orange look. The purple symbiote-theme must be installed too.
set -u
P=symbiote-cuttlefish-orange css=$HOME/.config/gtk-4.0/gtk.css; fail=0
is() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: $2"; fail=1; fi; }
$P undo >/dev/null; symbiote-theme undo >/dev/null
mkdir -p "$(dirname "$css")"; echo 'label { color: pink; }' > "$css"
gsettings set org.gnome.desktop.interface icon-theme hicolor
gsettings set org.gnome.shell disabled-extensions "['x@y', 'dash-to-dock@micxgx.gmail.com']"
snap() { for d in desktop shell TextEditor Ptyxis; do dconf dump "/org/gnome/$d/" | grep -vE 'uuid|^$|^\[/\]'; done; cat "$css"; }
before=$(snap)
$P apply >/dev/null && $P apply >/dev/null; is "apply works twice" $? 0
sleep 3
is "the shell uses the orange stylesheet" "$(ev 'Main.getThemeStylesheet().get_path()')" "(true, '\"/usr/share/themes/Symbiote-Orange/gnome-shell/gnome-shell.css\"')"
is "both extensions run" "$(gnome-extensions list --enabled --active | grep -cE 'user-theme|dash-to-dock')" 2
is "their own style rule is kept once" "$(grep -c pink "$css")" 1
is "status finds nothing changed" "$($P status | grep -c changed)" 0
$P undo >/dev/null; sleep 2
is "undo gives the same settings" "$(diff <(echo "$before") <(snap))" ""
is "the shell is back to stock" "$(ev 'String(Main.getThemeStylesheet())')" "(true, '\"null\"')"
is "nothing is left behind" "$(ls -d ~/.local/state/$P ~/.local/share/org.gnome.Ptyxis/palettes/symbiote-orange.palette 2>/dev/null)" ""
# Over the purple look
symbiote-theme apply >/dev/null; sleep 1; purple=$(snap)
$P apply >/dev/null; sleep 2
is "orange over purple: the shell turns orange" "$(ev 'Main.getThemeStylesheet().get_path()')" "(true, '\"/usr/share/themes/Symbiote-Orange/gnome-shell/gnome-shell.css\"')"
is "orange over purple: no purple app colors stay" "$(grep -ciE '7c3fe0|cdaeff' "$css")" 0
is "orange over purple: their own rule is kept" "$(grep -c pink "$css")" 1
$P undo >/dev/null; sleep 1
is "undo gives the purple look back" "$(diff <(echo "$purple") <(snap))" ""
symbiote-theme undo >/dev/null
is "and purple's undo gives the first look back" "$(diff <(echo "$before") <(snap))" ""
rm -f "$css"; $P apply >/dev/null; $P undo >/dev/null
is "no stylesheet before, none after" "$([ -e "$css" ] && echo there)" ""
exit $fail
