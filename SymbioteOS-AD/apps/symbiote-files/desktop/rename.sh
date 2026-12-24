#!/usr/bin/env bash
# Gives the GNOME Files source its own identity, so it can be installed beside GNOME Files:
# its own app id, settings, D-Bus names, data folder and program name. Run it in the source folder.
set -euo pipefail
files=$(git ls-files data src eel meson.build | grep -vE '\.(png|svg)$' | grep -v '^data/tracker/\|^data/ontology/')
# shellcheck disable=SC2086
sed -i -e 's/org\.gnome\.Nautilus/os.symbiote.Files/g' -e 's/org\.gnome\.nautilus/os.symbiote.files/g' \
  -e 's#/org/gnome/Nautilus#/os/symbiote/Files#g' -e 's#/org/gnome/nautilus#/os/symbiote/files#g' $files
git ls-files data src | grep 'org\.gnome\.[Nn]autilus' | grep -v '^data/tracker/\|^data/ontology/' | while read -r f; do
  t=$(sed -e 's/org\.gnome\.Nautilus/os.symbiote.Files/' -e 's/org\.gnome\.nautilus/os.symbiote.files/' <<<"$f")
  mkdir -p "$(dirname "$t")" && git mv "$f" "$t"
done
sed -i 's/get_user_data_dir (), "nautilus"/get_user_data_dir (), "symbiote-files"/' src/nautilus-tag-manager.c src/nautilus-file-utilities.c
sed -i 's/"share", "nautilus", "scripts"/"share", "symbiote-files", "scripts"/; s/USER_DIRECTORY_NAME "nautilus"/USER_DIRECTORY_NAME "symbiote-files"/' src/nautilus-file-utilities.c
# GNOME's own app icons are not used. The patch adds ours.
git rm -q -f data/icons/hicolor/scalable/apps/os.symbiote.Files.svg data/icons/hicolor/scalable/apps/os.symbiote.FilesDevel.svg \
  data/icons/hicolor/symbolic/apps/os.symbiote.Files-symbolic.svg data/os.symbiote.Files.Source.svg
rm -f data/os.symbiote.Files.metainfo.xml.in.in && git rm -q -f --cached data/os.symbiote.Files.metainfo.xml.in.in
