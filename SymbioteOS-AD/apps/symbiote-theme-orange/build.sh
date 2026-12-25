#!/usr/bin/env bash
# build.sh <purple symbiote-theme or symbiote-cuttlefish .rpm>: writes release/symbiote-cuttlefish-orange-*.noarch.rpm
# Build the purple one first (../symbiote-theme/build.sh); this only changes its colors.
# Needs rpm2cpio, cpio, rpmbuild, python3, node and rsvg-convert, with the Syne font installed for the emblem wallpaper.
set -euo pipefail
rpm=$(realpath "${1:?the purple .rpm}")
cd "$(dirname "${BASH_SOURCE[0]}")"; P=symbiote-cuttlefish-orange V=$(sed -n 's/^Version: *//p' symbiote-cuttlefish-orange.spec)
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT; mkdir -p release "$w/purple" "$w/SOURCES"
(cd "$w/purple"; rpm2cpio "$rpm" | cpio -idm --quiet)
python3 -I recolor.py "$w/purple" "$w/$P-$V"
bash render.sh ../symbiote-theme ../../../brand "$w/$P-$V/backgrounds"
cp symbiote-orange-backgrounds.xml "$w/$P-$V/"; cp $P "$w/$P-$V/command.sh"
chmod -R u=rwX,go=rX "$w/$P-$V"
tar -C "$w" --owner=0 --group=0 -czf "$w/SOURCES/$P-$V.tar.gz" "$P-$V"
rpmbuild -bb --quiet --define "_topdir $w" --define "_binary_payload w19.zstdio" --define "_binary_filedigest_algorithm 8" --define "_build_id_links none" --define "_buildshell /bin/bash" $P.spec
mv "$w"/RPMS/noarch/*.rpm release/; ls -l release/*.rpm
