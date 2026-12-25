#!/usr/bin/env bash
# Build release/symbiote-leafcutter-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-sorter  # the program, its folders and its settings keep this name, so an update finds them
package=symbiote-leafcutter
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote Leafcutter
Comment=Sort files by your rules, one vault at a time
Exec=/opt/$name/$name
Icon=$name
Terminal=false
Categories=Utility;FileTools;
Keywords=files;sort;organize;downloads;vault;
StartupWMClass=$name
EOF
cat > "$work/$name.service" <<EOF
[Unit]
Description=Symbiote Leafcutter: run the rules that are due

[Service]
Type=oneshot
Environment=ELECTRON_RUN_AS_NODE=1
ExecStart=/opt/$name/$name /opt/$name/resources/app.asar/src/due.js
Nice=10
EOF
cat > "$work/$name.timer" <<EOF
[Unit]
Description=Symbiote Leafcutter: look for rules that are due

[Timer]
OnCalendar=*:0/15
Persistent=true

[Install]
WantedBy=timers.target
EOF

# Depend on the libraries the app links to, by name, so it works across releases.
requires="$(objdump -p "$app/$name" | awk '$1 == "NEEDED" {print $2}' |
  grep -vE '^(libffmpeg\.so|ld-linux.*)$' | sed 's/.*/Requires: &()(64bit)/')"

cat > "$work/app.spec" <<EOF
%global _build_id_links none
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _binary_payload w19T0.zstdio
Name: $package
Version: $version
Release: 1
Summary: Sort files by your rules, one vault at a time
License: LicenseRef-Proprietary
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
Provides: $name = $version-1
Obsoletes: $name < $version-1
$requires
Recommends: /usr/bin/notify-send

%description
Symbiote Leafcutter files, copies or bins files by rules that belong to one of the three vaults.
Every run can be previewed and undone.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps %{buildroot}/usr/lib/systemd/user
cp -r "$app" %{buildroot}/opt/$name
cp "$work/$name.desktop" %{buildroot}/usr/share/applications/
cp "$work/$name.service" "$work/$name.timer" %{buildroot}/usr/lib/systemd/user/
cp "$PWD/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/
cp "$PWD/../ui/icons/mark.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$name.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$name
/usr/share/applications/$name.desktop
/usr/share/icons/hicolor/*/apps/$name.*
/usr/lib/systemd/user/$name.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$package-$version-1.x86_64.rpm"
