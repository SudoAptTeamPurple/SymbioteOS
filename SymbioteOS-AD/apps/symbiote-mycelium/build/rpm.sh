#!/usr/bin/env bash
# Build release/symbiote-mycelium-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-mycelium
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Version 1.0.0 was called Symbiote Notes. The menu entry keeps its old file name and window class, so a pinned
# icon still works. It also stands in for the older Notes entry of the symbiote-apps package, which has the same file
# name in /usr/share: /usr/local/share comes first. Symbiote Genome keeps its own notes pane.
entry=symbiote-notes
cat > "$work/$entry.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote Mycelium
Comment=Notes, calendar, to-do and reminders, one vault at a time
Exec=/opt/$name/$name
Icon=$name-app
Terminal=false
Categories=Office;Utility;
Keywords=notes;markdown;calendar;todo;reminder;brief;vault;
StartupWMClass=$entry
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
Obsoletes: symbiote-notes < 1.1.0
Provides: symbiote-notes = $version
$requires

%description
Symbiote Mycelium keeps linked Markdown notes in your own folders, with a daily brief, a calendar,
a scheduler, to-dos and reminders. Each of the three vaults is a separate folder.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/local/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$name
cp "$work/$entry.desktop" %{buildroot}/usr/local/share/applications/
cp "$PWD/ui/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/$name-app.png
cp "$PWD/ui/icons/mark.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$name-app.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$name
/usr/local/share/applications/$entry.desktop
/usr/share/icons/hicolor/*/apps/$name-app.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$name-$version-1.x86_64.rpm"
