#!/usr/bin/env bash
# Build release/symbiote-storydeck-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-storydeck
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "${work:?}"' EXIT

# The window is in English, so the other languages of Chromium's own menus stay out.
find "$app/locales" -name '*.pak' ! -name 'en-US.pak' -delete

cat > "$work/$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote StoryDeck
Comment=Draw story cards and keep the readings as notes
Exec=/opt/$name/$name
Icon=$name
Terminal=false
Categories=Office;Utility;
Keywords=story;writing;cards;tarot;spread;prompt;novel;
StartupWMClass=$name
EOF

# Depend on the libraries the app links to, by name, so it works across releases.
requires="$(objdump -p "$app/$name" | awk '$1 == "NEEDED" {print $2}' |
  grep -vE '^(libffmpeg\.so|ld-linux.*)$' | sed 's/.*/Requires: &()(64bit)/')"

cat > "$work/app.spec" <<EOF
%global _build_id_links none
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _binary_payload w19T0.zstdio
Name: $name
Version: $version
Release: 1
Summary: Draw story cards and keep the readings as notes
License: GPL-3.0-or-later AND Apache-2.0 AND MIT AND OFL-1.1
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
$requires

%description
Symbiote StoryDeck deals spreads from a deck of 102 story cards, with room to write under each card.
Claude can talk the cards over with you, using a key of your own.
Readings are kept as plain Markdown notes in one folder that each account picks for itself.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$name
cp "$work/$name.desktop" %{buildroot}/usr/share/applications/
cp "$PWD/ui/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/$name.png
cp "$PWD/ui/icons/mark.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$name.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$name
/usr/share/applications/$name.desktop
/usr/share/icons/hicolor/*/apps/$name.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$name-$version-1.x86_64.rpm"
