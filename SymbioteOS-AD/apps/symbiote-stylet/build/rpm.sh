#!/usr/bin/env bash
# Build release/symbiote-stylet-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-stylet
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote Stylet
Comment=Watch YouTube without a Google account
Exec=/opt/$name/$name %U
Icon=$name
Terminal=false
Categories=AudioVideo;Video;Player;
Keywords=youtube;video;watch;subscriptions;channels;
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
Summary: Watch YouTube without a Google account
License: LicenseRef-Proprietary
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
$requires
Requires: /usr/bin/xdg-open
# The same app under its old name: installing this one replaces it.
Obsoletes: symbiote-tube < 1.1.0

%description
Symbiote Stylet searches and plays YouTube without an account. Subscriptions, history and saved
lists stay on this computer.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$name
cp "$work/$name.desktop" %{buildroot}/usr/share/applications/
cp "$PWD/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/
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
