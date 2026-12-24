#!/bin/bash
# Builds a Symbiote phone app (default: clock) with the shared symbiote-base, using Ubuntu's Android tools.
# Needs: sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# The keyboard has its own script: keyboard/build.sh.
# Signing: the one shared Symbiote phone key (same key as the Remora launcher), so the suite shares one signature.
#   SYMBIOTE_KS=/path/to/keystore SYMBIOTE_KS_PASS=... bash build.sh [app-folder]
set -e
here="$(cd "$(dirname "$0")" && pwd)"
APP=${1:-clock}
[ "$APP" != keyboard ] || exec bash "$here/keyboard/build.sh"
SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KS=${SYMBIOTE_KS:-$here/symbiote-phone.keystore}  # never committed; see .gitignore
ALIAS=${SYMBIOTE_KS_ALIAS:-symbiote}
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to the signing keystore password}"
OUT=${OUT:-$here/out/$APP}
rm -rf "$OUT" && mkdir -p "$OUT/gen" "$OUT/classes"
cd "$here/$APP"
aapt package -f -m --auto-add-overlay -J "$OUT/gen" -M AndroidManifest.xml -S res -S "$here/symbiote-base/res" \
  -I "$SDK" -F "$OUT/unsigned.apk"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$SDK" -d "$OUT/classes" \
  $(find src "$here/symbiote-base/src" "$OUT/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=23 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
NAME=$(sed -n 's/.*package="\([^"]*\)".*/\1/p' AndroidManifest.xml | head -1)
VER=$(sed -n 's/.*versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml | head -1)
apksigner sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --key-pass env:SYMBIOTE_KS_PASS --ks-key-alias "$ALIAS" \
  --out "$OUT/$NAME-$VER.apk" "$OUT/aligned.apk"
apksigner verify "$OUT/$NAME-$VER.apk"
ls -la "$OUT/$NAME-$VER.apk"
