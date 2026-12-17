#!/bin/bash
# Builds the Toxin OS icon pack APK. Usage: ./build.sh [versionCode] [versionName]. Run `node gen.js` first after changing icons or the map.
set -e
: "${TOXIN_KS_PASS:?Set TOXIN_KS_PASS to your signing keystore password (a new keystore is made with it if none exists)}"
cd "$(dirname "$0")"
VC=${1:-1}; VN=${2:-1.0}
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
KS=${KS:-../proj/toxin.keystore}
rm -rf out && mkdir -p out/gen out/classes
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -I $SDK
javac -nowarn -source 8 -target 8 -bootclasspath $SDK -d out/classes -sourcepath out/gen:src $(find src out/gen -name '*.java') 2>&1 | grep -v "^warning\|^Picked up\|^Note:" || true
dalvik-exchange --dex --min-sdk-version=23 --output=out/classes.dex out/classes
aapt package -f -M AndroidManifest.xml -S res -A assets -I $SDK --version-code $VC --version-name $VN -F out/u.apk
(cd out && aapt add u.apk classes.dex >/dev/null)
zipalign -f -p 4 out/u.apk out/a.apk
apksigner sign --ks $KS --ks-pass env:TOXIN_KS_PASS --key-pass env:TOXIN_KS_PASS --ks-key-alias toxin --out out/toxin-icons-$VN.apk out/a.apk
echo "built out/toxin-icons-$VN.apk ($(stat -c %s out/toxin-icons-$VN.apk) bytes)"
