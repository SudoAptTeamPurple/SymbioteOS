#!/usr/bin/env bash
# Builds release/symbiote-rhizome-*.rpm and the source package on RHEL 10, its rebuilds or CentOS Stream 10.
# First: sudo dnf install dnf-plugins-core git rpm-build && sudo dnf config-manager --set-enabled crb
#        (on RHEL: sudo subscription-manager repos --enable codeready-builder-for-rhel-10-x86_64-rpms)
#        sudo dnf builddep symbiote-rhizome.spec
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
NAUTILUS=47.6
NAUTILUS_COMMIT=d25b870e4329e64f1dbb8ae7e3d818b6c91a40c4
RHEL_COMMIT=8d1947d5f83adc2190522100acbb5a58247434c9
here=$PWD
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

git clone -q --depth 1 -b "$NAUTILUS" https://github.com/GNOME/nautilus.git "$work/nautilus-$NAUTILUS"
git clone -q -b c10s https://gitlab.com/redhat/centos-stream/rpms/nautilus.git "$work/rhel"
[ "$(git -C "$work/nautilus-$NAUTILUS" rev-parse HEAD)" = "$NAUTILUS_COMMIT" ] || { echo "The GNOME Files source is not the one this was made for."; exit 1; }
git -C "$work/rhel" checkout -q "$RHEL_COMMIT"
awk '/^Patch:/ {print $2}' "$work/rhel/nautilus.spec" | while read -r p; do
  git -C "$work/nautilus-$NAUTILUS" apply --whitespace=nowarn "$work/rhel/$p"
done
rm -rf "$work/nautilus-$NAUTILUS/.git"

mkdir -p "$work/top/SOURCES" release
tar -C "$work" -czf "$work/top/SOURCES/nautilus-$NAUTILUS-rhel.tar.gz" "nautilus-$NAUTILUS"
cp rename.sh symbiote.patch "$work/top/SOURCES/"
rpmbuild -ba --quiet --define "_topdir $work/top" --define "_rpmdir $here/release" --define "_srcrpmdir $here/release" \
  --define "_rpmfilename %%{NAME}-%%{VERSION}-%%{RELEASE}.%%{ARCH}.rpm" symbiote-rhizome.spec
ls -l release/*.rpm
