#!/bin/bash
# Builds the SymbioteOS launcher APK with the Debian/Ubuntu android tools
# (aapt, javac, dalvik-exchange, zipalign, apksigner), the same way as the Toxin apps.
# Needs: apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
set -e
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to your signing keystore password (a new keystore is made with it if none exists)}"
cd "$(dirname "$0")"
SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KS=${KS:-symbiote-launcher.keystore}
rm -rf out && mkdir -p out/gen out/classes
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -A assets -I "$SDK" -F out/unsigned.apk
javac -nowarn -source 8 -target 8 -bootclasspath "$SDK" -d out/classes -sourcepath out/gen:src $(find src out/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=23 --output=out/classes.dex out/classes
(cd out && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 out/unsigned.apk out/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass "$SYMBIOTE_KS_PASS" -keypass "$SYMBIOTE_KS_PASS" \
  -alias symbiote -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=SymbioteOS Launcher" 2>/dev/null
apksigner sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --key-pass env:SYMBIOTE_KS_PASS --ks-key-alias symbiote \
  --out out/symbiote-launcher.apk out/aligned.apk
apksigner verify --print-certs out/symbiote-launcher.apk | head -2
ls -la out/symbiote-launcher.apk
