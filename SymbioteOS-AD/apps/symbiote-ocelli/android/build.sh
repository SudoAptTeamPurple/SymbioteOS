#!/usr/bin/env bash
# Builds the phone app from ../build-tree (made by ../get-source.sh).
#
# Needs: Flutter 3.47.9, rustup, nasm, libclang, Node, JDK 21, the Android SDK (ANDROID_HOME) with
# platform 36, build-tools 36.0.0 and ndk 28.2.13676358, and openapi-generator-cli 2.44.0 from npm.
# KS=/path/to/key.keystore SYMBIOTE_KS_PASS=… bash android/build.sh [arm64|x64]   (x64 is for the emulator)
# TREE names another source folder. SKIP_CODEGEN=1 leaves out the first half when it was done before.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
. ./app.env
out="$PWD/android/out"
tree="$(realpath "${TREE:-build-tree}")"
arch="${1:-arm64}"
: "${KS:?set KS to the keystore file}" "${SYMBIOTE_KS_PASS:?set SYMBIOTE_KS_PASS to its password}"
rust="$(sed -n 's/^channel = "\(.*\)"/\1/p' "$tree/native/crates/native_core_ffi/rust-toolchain.toml")"

# The same steps as Immich's own build (mobile/mise.toml).
if [ -z "${SKIP_CODEGEN:-}" ]; then
  (cd "$tree/open-api" && bash bin/generate-dart-sdk.sh)
  cd "$tree/mobile"
  flutter pub get --enforce-lockfile
  node scripts/build_runner_patch.mjs
  dart run easy_localization:generate -S ../i18n
  dart run bin/generate_keys.dart
  for file in pigeon/*.dart; do dart run pigeon --input "$file"; done
  dart run drift_dev make-migrations
  (cd ../native/native_core && RUSTUP_TOOLCHAIN="$rust" cargo build -p native_core_ffi && flutter pub get && dart run ffigen --config ffigen.yaml)
  dart run build_runner build
fi
cd "$tree/mobile"
flutter build apk --release --split-per-abi --target-platform "android-$arch"
mkdir -p "$out"
case "$arch" in arm64) abi=arm64-v8a ;; x64) abi=x86_64 ;; esac
cp "build/app/outputs/flutter-apk/app-$abi-release.apk" "$out/$SLUG-$arch.apk"
ls -l "$out/$SLUG-$arch.apk"
