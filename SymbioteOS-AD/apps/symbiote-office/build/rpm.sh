#!/usr/bin/env bash
# Builds release/symbiote-folium-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
name=symbiote-office  # the program, its folders and its settings keep this name, so an update finds them
package=symbiote-folium
version="$(node -p 'JSON.parse(require("fs").readFileSync("package.json")).version')"
app="$PWD/release/$name-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cat > "$work/$name.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Symbiote Folium
GenericName=Office suite
Comment=Documents, spreadsheets, PDF, Markdown and text files
Exec=/opt/$name/$name %F
Icon=$name
Terminal=false
Categories=Office;WordProcessor;Spreadsheet;Viewer;
Keywords=office;document;docx;spreadsheet;xlsx;csv;pdf;markdown;text;vault;
MimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document;application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;application/vnd.ms-excel.sheet.macroEnabled.12;text/csv;text/tab-separated-values;application/pdf;text/markdown;text/plain;text/html;
StartupWMClass=$name
Actions=document;spreadsheet;

[Desktop Action document]
Name=New document
Exec=/opt/$name/$name --new-document

[Desktop Action spreadsheet]
Name=New spreadsheet
Exec=/opt/$name/$name --new-spreadsheet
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
Summary: Documents, spreadsheets, PDF, Markdown and text files in one app
License: LicenseRef-Proprietary
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
Provides: $name = $version-1
Obsoletes: $name < $version-1
$requires

%description
Symbiote Folium opens and edits Word documents, Excel workbooks, CSV, Markdown and text files,
and reads and fills in PDF files. Its library shows the files of the three vaults. It works offline.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps %{buildroot}/usr/share/icons/hicolor/scalable/apps
cp -r "$app" %{buildroot}/opt/$name
cp "$PWD/out/web/LICENSES.txt" %{buildroot}/opt/$name/LICENSES.txt
cp "$work/$name.desktop" %{buildroot}/usr/share/applications/
cp "$PWD/icons/$name.png" %{buildroot}/usr/share/icons/hicolor/256x256/apps/
cp "$PWD/icons/mark.svg" %{buildroot}/usr/share/icons/hicolor/scalable/apps/$name.svg
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/$name
/usr/share/applications/$name.desktop
/usr/share/icons/hicolor/*/apps/$name.*
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
ls -l "release/$package-$version-1.x86_64.rpm"
