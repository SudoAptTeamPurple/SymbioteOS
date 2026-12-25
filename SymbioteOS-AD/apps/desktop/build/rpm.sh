#!/usr/bin/env bash
# Build release/symbiote-apps-<version>-1.x86_64.rpm for RHEL, its rebuilds and Fedora.
# Run it with: npm run rpm (needs rpmbuild: sudo dnf install rpm-build).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
command -v rpmbuild >/dev/null || { echo "Install rpmbuild first: sudo dnf install rpm-build (Debian, Ubuntu: sudo apt install rpm)"; exit 1; }
version="$(node -p 'require("./package.json").version')"
app="$PWD/release/symbiote-apps-linux-x64"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

entry() { # app, id, name, comment, categories, extra lines
  cat > "$work/$2.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$3
Comment=$4
Exec=/opt/symbiote-apps/symbiote-apps --app=$1${7:-}
Icon=$2
Terminal=false
Categories=$5
StartupWMClass=$2
$6
EOF
}
entry code symbiote-code "Symbiote Genome" "Edit code with your notes, GitHub and AI beside you" "Development;IDE;TextEditor;" $'Keywords=code;editor;\nMimeType=text/plain;inode/directory;' " %f"
entry notes symbiote-notes "Symbiote Hypha" "Linked notes in your own folder" "Office;" "Keywords=notes;vault;markdown;"
entry mail symbiote-mail "Symbiote Synapse" "Private mail through your local mail bridge" "Network;Email;" "Keywords=mail;email;proton;"
entry calendar symbiote-calendar "Symbiote Circadian" "Plan sessions, deadlines and events" "Office;Calendar;" "Keywords=calendar;planner;ics;"

# Depend on the libraries the app links to, by name, so it works across releases.
requires="$(objdump -p "$app/symbiote-apps" | awk '$1 == "NEEDED" {print $2}' |
  grep -vE '^(libffmpeg\.so|ld-linux.*)$' | sed 's/.*/Requires: &()(64bit)/')"

cat > "$work/app.spec" <<EOF
%global _build_id_links none
%global debug_package %{nil}
%global __os_install_post %{nil}
%global _binary_payload w19T0.zstdio
Name: symbiote-apps
Version: $version
Release: 1
Summary: Symbiote Genome, Hypha, Synapse and Circadian
License: LicenseRef-Proprietary
URL: https://github.com/SudoAptTeamPurple/SymbioteOS
AutoReqProv: no
$requires
Requires: /usr/bin/script
Recommends: git
Recommends: python3
Recommends: /usr/bin/secret-tool

%description
Symbiote Genome, Hypha, Synapse and Circadian for the SymbioteOS desktop.

%install
mkdir -p %{buildroot}/opt %{buildroot}/usr/share/applications %{buildroot}/usr/share/icons/hicolor/256x256/apps
cp -r "$app" %{buildroot}/opt/symbiote-apps
cp "$work"/*.desktop %{buildroot}/usr/share/applications/
cp "$PWD"/page/icons/*.png %{buildroot}/usr/share/icons/hicolor/256x256/apps/
chmod -R u=rwX,go=rX %{buildroot}

%files
%defattr(-,root,root,-)
/opt/symbiote-apps
/usr/share/applications/symbiote-*.desktop
/usr/share/icons/hicolor/256x256/apps/symbiote-*.png
EOF
rpmbuild -bb --quiet --target x86_64 --define "_topdir $work/top" --define "_rpmdir $PWD/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" "$work/app.spec"
