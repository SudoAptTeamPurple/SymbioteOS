#!/usr/bin/env bash
# Builds the RPM. Run on RHEL 10 or AlmaLinux 10 (a container is fine), after ../get-source.sh.
# Needs Flutter in PATH (the version in build-tree/.fvmrc), patchelf, and the packages listed in the README.
# Usage: build.sh [build-tree] [work folder]. SKIP_FLUTTER=1 only packs again.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TREE=$(realpath "${1:-$HERE/../build-tree}"); WORK=$(realpath -m "${2:-$HERE/../build-work}")
VERSION=$(sed -n 's/^version: \([^+]*\).*/\1/p' "$TREE/pubspec.yaml")
PLAYER=$WORK/player
[ -e "$PLAYER/lib/libmpv.so.2" ] || bash "$HERE/build-player.sh" "$WORK/work" "$PLAYER"

export PKG_CONFIG_PATH="$PLAYER/lib/pkgconfig" LIBRARY_PATH="$PLAYER/lib" LD_LIBRARY_PATH="$PLAYER/lib"
if [ -z "${SKIP_FLUTTER:-}" ]; then
  export PUB_CACHE=$WORK/pub # our own, because fix-video-close.py changes a package in it
  ( cd "$TREE"; flutter pub get; python3 "$HERE/fix-video-close.py" "$PUB_CACHE"; flutter build linux --release )
fi
unset LD_LIBRARY_PATH

STAGE=$WORK/stage; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -r "$TREE/build/linux/x64/release/bundle" "$STAGE/symbiote-siphon"
for lib in "$PLAYER"/lib/lib*.so.*; do # only the names that programs ask for, not the version links
  name=$(objdump -p "$lib" | awk '/SONAME/{print $2}')
  [ -L "$lib" ] || install -m755 "$lib" "$STAGE/symbiote-siphon/lib/$name"
done
for f in "$STAGE"/symbiote-siphon/lib/*.so*; do patchelf --set-rpath '$ORIGIN' "$f"; done
patchelf --set-rpath '$ORIGIN/lib' "$STAGE/symbiote-siphon/symbiote-siphon"
# Flutter's library also exports the C++ exception functions. Load the system's first, or any exception ends the app.
patchelf --add-needed libgcc_s.so.1 "$STAGE/symbiote-siphon/symbiote-siphon"
strip --strip-unneeded "$STAGE"/symbiote-siphon/lib/lib{av,sw,mpv,placebo,dav1d}*.so*
mkdir -p "$STAGE/licenses"
cp "$HERE/../LICENSE" "$STAGE/licenses/LICENSE"
cp "$WORK/work/dav1d/COPYING" "$STAGE/licenses/dav1d.txt"
cp "$WORK/work/ffmpeg/COPYING.GPLv3" "$STAGE/licenses/FFmpeg.txt"
cp "$WORK/work/libplacebo/LICENSE" "$STAGE/licenses/libplacebo.txt"
cp "$WORK/work/libass/COPYING" "$STAGE/licenses/libass.txt"
cp "$WORK/work/mpv/LICENSE.GPL" "$STAGE/licenses/mpv.txt"
cp "$HERE"/os.symbiote.siphon.{desktop,png} "$STAGE/"
rpmbuild -bb --quiet --define "_topdir $WORK/rpm" --define "stage $STAGE" --define "ver $VERSION" "$HERE/symbiote-siphon.spec"
ls -l "$WORK"/rpm/RPMS/x86_64/
