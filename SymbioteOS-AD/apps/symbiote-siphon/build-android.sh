#!/usr/bin/env bash
# Builds the signed APKs. Needs Flutter (the version in build-tree/.fvmrc), JDK 17+ and the Android SDK (ANDROID_HOME).
# KS=/path/to/your.keystore SYMBIOTE_KS_PASS=... bash build-android.sh [build-tree]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/${1:-build-tree}" 2>/dev/null || cd "$1"
: "${KS:?path of the keystore}" "${SYMBIOTE_KS_PASS:?its password}"
ALIAS=$(keytool -list -keystore "$KS" -storepass:env SYMBIOTE_KS_PASS 2>/dev/null | sed -n 's/^\([^,]*\),.*PrivateKeyEntry.*/\1/p' | head -1)
trap 'rm -f "$PWD/android/app/key.properties" "$PWD/android/app/keystore.jks"' EXIT
( umask 077; cp "$KS" android/app/keystore.jks
  printf 'keyAlias=%s\nkeyPassword=%s\nstorePassword=%s\n' "$ALIAS" "$SYMBIOTE_KS_PASS" "$SYMBIOTE_KS_PASS" > android/app/key.properties )
flutter build apk --release --flavor production --split-per-abi --target-platform "${ABIS:-android-arm64}"
ls -l build/app/outputs/flutter-apk/*release.apk
