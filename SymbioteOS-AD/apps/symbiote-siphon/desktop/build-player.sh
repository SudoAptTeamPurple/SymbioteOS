#!/usr/bin/env bash
# Builds the video player libraries (dav1d, FFmpeg, libplacebo, mpv) that the desktop app ships.
# RHEL has no mpv, and its FFmpeg cannot play H.264 or H.265, so the app carries its own copy.
# Run on RHEL 10 / AlmaLinux 10. Usage: build-player.sh WORKDIR PREFIX
set -euo pipefail
WORK=$(realpath -m "${1:?work folder}"); PREFIX=$(realpath -m "${2:?install folder}")
DAV1D=1.5.5 FFMPEG=n9.0.3 PLACEBO=v7.387.0 MPV=v0.42.0
mkdir -p "$WORK" "$PREFIX"; cd "$WORK"
export PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig"
export LDFLAGS="-Wl,-z,relro,-z,now"
get() { [ -d "$3" ] || git -c advice.detachedHead=false clone -q --depth 1 --branch "$2" ${4:-} "https://github.com/$1" "$3"; }
get videolan/dav1d "$DAV1D" dav1d
get FFmpeg/FFmpeg "$FFMPEG" ffmpeg
get haasn/libplacebo "$PLACEBO" libplacebo "--recurse-submodules --shallow-submodules"
get mpv-player/mpv "$MPV" mpv
rm -rf {dav1d,ffmpeg,libplacebo,libass,mpv}/b
M="--prefix=$PREFIX --libdir=lib --buildtype=release"

meson setup dav1d/b dav1d $M -Denable_tools=false -Denable_tests=false >/dev/null
ninja -C dav1d/b install >/dev/null; echo "dav1d done"

mkdir -p ffmpeg/b; ( cd ffmpeg/b
  # Decoding, network and filters only: no encoders beyond the few mpv uses for screenshots.
  ../configure --prefix="$PREFIX" --enable-shared --disable-static --enable-gpl --enable-version3 \
    --disable-programs --disable-doc --disable-debug --enable-pic --disable-autodetect \
    --enable-zlib --enable-bzlib --enable-lzma --enable-openssl --enable-libdav1d \
    --enable-vaapi --enable-libdrm --disable-encoders --enable-encoder=png,mjpeg,ffv1 \
    --extra-ldflags='-Wl,-z,relro,-z,now' >"$WORK/ffmpeg.log" 2>&1 || { tail -20 "$WORK/ffmpeg.log"; exit 1; }
  make -j"$(nproc)" >/dev/null 2>"$WORK/ffmpeg.log" || { tail -20 "$WORK/ffmpeg.log"; exit 1; }
  make install >/dev/null ); echo "FFmpeg done"

meson setup libplacebo/b libplacebo $M -Dvulkan=disabled -Dshaderc=disabled -Dglslang=disabled \
  -Dlcms=enabled -Dopengl=enabled -Ddemos=false -Dtests=false >/dev/null
ninja -C libplacebo/b install >/dev/null; echo "libplacebo done"

if [ ! -d libass ]; then get libass/libass 0.17.5 libass; fi
meson setup libass/b libass $M -Dtest=disabled >/dev/null; ninja -C libass/b install >/dev/null; echo "libass done"

meson setup mpv/b mpv $M -Dgpl=true -Dlibmpv=true -Dcplayer=false -Dtests=false \
  -Dlua=disabled -Djavascript=disabled -Dbuild-date=false -Dmanpage-build=disabled -Dhtml-build=disabled \
  -Degl=enabled -Dgl=enabled -Dplain-gl=enabled -Dvulkan=disabled -Dvaapi=enabled -Ddrm=enabled \
  -Dpulse=enabled -Dpipewire=enabled -Dalsa=enabled -Dlcms2=enabled \
  -Dx11=disabled -Dwayland=disabled
ninja -C mpv/b install >/dev/null; echo "mpv done"
