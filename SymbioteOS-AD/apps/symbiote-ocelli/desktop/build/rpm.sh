#!/usr/bin/env bash
# Builds release/<name>-<version>-<release>.x86_64.rpm for RHEL 10, its rebuilds and Fedora. Needs rpm-build.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. ../app.env
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
app="$PWD/release/$SLUG-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/$SLUG.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$NAME
Comment=Your photos, from your own Immich server
Exec=/opt/$SLUG/$SLUG
Icon=$SLUG
Terminal=false
Categories=Graphics;Photography;Viewer;
Keywords=photos;pictures;videos;albums;gallery;immich;backup;
StartupWMClass=$SLUG
EOF

# Depend on the libraries the app links to, by name, so it works across releases.
# libX11-xcb is not linked but opened while starting: without it the window never comes.
requires="$(objdump -p "$app/$SLUG" | awk '$1 == "NEEDED" {print $2}' |
  grep -vE '^(libffmpeg\.so|ld-linux.*)$' | sed 's/.*/Requires: &()(64bit)/')"

cat > "$work/app.spec" <<EOF
%global _build_id_links none
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _binary_payload w19T0.zstdio
Name: $SLUG
Version: $VERSION
Release: $RELEASE
Summary: Your photos, from your own Immich server
License: AGPL-3.0-only
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
$requires
Requires: libX11-xcb.so.1()(64bit)
Requires: /usr/bin/xdg-open

%description
$NAME shows, searches and uploads the photos on your own Immich server.
It is built from the source of Immich $VERSION and changed. The Immich project does not make or support it.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$SLUG
cp "$work/$SLUG.desktop" %{buildroot}/usr/share/applications/
cp "$PWD/art/icon.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/$SLUG.png
cp "$PWD/art/icon.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$SLUG.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$SLUG
/usr/share/applications/$SLUG.desktop
/usr/share/icons/hicolor/*/apps/$SLUG.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$SLUG-$VERSION-$RELEASE.x86_64.rpm"
