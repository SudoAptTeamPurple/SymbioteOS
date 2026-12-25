#!/usr/bin/env bash
# Pictures of the main places, after "symbiote-cuttlefish apply", in $SHOTS.
symbiote-cuttlefish apply >/dev/null; sleep 7
shot overview; ev 'Main.overview.hide()'; sleep 1; shot desktop
for m in quickSettings dateMenu; do ev "Main.panel.statusArea.$m.menu.open(false)"; sleep 1; shot $m; ev "Main.panel.statusArea.$m.menu.close(false)"; done
xdg-user-dirs-update; mkdir -p ~/Projects
nautilus >/dev/null 2>&1 & sleep 4; gnome-calculator >/dev/null 2>&1 & sleep 3; shot files; pkill nautilus; pkill gnome-calcu
gnome-control-center multitasking >/dev/null 2>&1 & sleep 4; shot settings; pkill gnome-control-c
gnome-extensions-app >/dev/null 2>&1 & sleep 3; shot extensions
ev 'Main.screenShield.lock(false)'; sleep 1; ev 'Main.screenShield._shortLightbox.lightOff()'; sleep 1; shot lock
