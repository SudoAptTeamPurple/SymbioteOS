#!/bin/bash
# Builds Toxin Notes for Android with the Ubuntu android tools (aapt, javac, dx, zipalign, apksigner).
set -e
: "${TOXIN_KS_PASS:?Set TOXIN_KS_PASS to your signing keystore password (a new keystore is made with it if none exists)}"
cd "$(dirname "$0")"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf out && mkdir -p out/gen out/classes
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -A assets -I $SDK -F out/unsigned.apk
javac -nowarn -source 8 -target 8 -bootclasspath $SDK -d out/classes -sourcepath out/gen:src $(find src out/gen -name '*.java') 2>&1 | grep -v "^warning\|^Picked up\|^Note:" || true
dalvik-exchange --dex --min-sdk-version=23 --output=out/classes.dex out/classes
(cd out && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 out/unsigned.apk out/aligned.apk
[ -f toxin.keystore ] || keytool -genkeypair -keystore toxin.keystore -storepass "$TOXIN_KS_PASS" -keypass "$TOXIN_KS_PASS" -alias toxin -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Toxin Notes" 2>/dev/null
apksigner sign --ks toxin.keystore --ks-pass env:TOXIN_KS_PASS --key-pass env:TOXIN_KS_PASS --ks-key-alias toxin --out out/toxin-notes.apk out/aligned.apk
apksigner verify --print-certs out/toxin-notes.apk | head -2
ls -la out/toxin-notes.apk
