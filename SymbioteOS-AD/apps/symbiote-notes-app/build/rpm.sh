#!/usr/bin/env bash
# Build release/symbiote-notes-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-notes
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The older symbiote-apps package also has a symbiote-notes.desktop, in /usr/share. The one in /usr/local/share
# comes first, so the menu shows one Symbiote Notes: this app. Symbiote Code keeps its own notes pane.
cat > "$work/$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote Notes
Comment=Notes, calendar, to-do and reminders, one vault at a time
Exec=/opt/$name/$name
Icon=$name-app
Terminal=false
Categories=Office;Utility;
Keywords=notes;markdown;calendar;todo;reminder;brief;vault;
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
Summary: Notes, calendar, to-do and reminders, one vault at a time
License: LicenseRef-Proprietary
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
$requires

%description
Symbiote Notes keeps linked Markdown notes in your own folders, with a daily brief, a calendar,
a scheduler, to-dos and reminders. Each of the three vaults is a separate folder.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/local/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$name
cp "$work/$name.desktop" %{buildroot}/usr/local/share/applications/
cp "$PWD/ui/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/$name-app.png
cp "$PWD/ui/icons/mark.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$name-app.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$name
/usr/local/share/applications/$name.desktop
/usr/share/icons/hicolor/*/apps/$name-app.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$name-$version-1.x86_64.rpm"
