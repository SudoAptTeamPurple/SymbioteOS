#!/usr/bin/env bash
# Builds out/symbiote-office.apk with the Debian/Ubuntu Android tools, like the Sorter.
# Needs: sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Run it with: SYMBIOTE_KS_PASS=... KS=/path/to/symbiote-office.keystore npm run apk
set -euo pipefail
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to the password of your signing key (a new key is made if there is none)}"
export SYMBIOTE_KS_PASS
cd "$(dirname "${BASH_SOURCE[0]}")"
SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KS=${KS:-symbiote-office.keystore}
out="$PWD/../out/android"
# The newer Android calls come from Robolectric's copy of the Android 14 classes on Maven Central.
API="$PWD/../out/libs/android-all-14-robolectric-10818077.jar"
mkdir -p "$(dirname "$API")"
[ -f "$API" ] || curl -fsSLo "$API" "https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/$(basename "$API")"
[ -f ../out/web/office.js ] || { echo "The interface is missing. Run: npm ci && npm run stage"; exit 1; }
rm -rf "$out" && mkdir -p "$out"/{gen,classes,assets}
cp -r ../out/web "$out/assets/ui"
cp shell.js "$out/assets/ui/"
sed -i 's|<script type="module" src="office.js">|<script src="shell.js"></script>\n&|' "$out/assets/ui/index.html"
grep -q 'src="shell.js"' "$out/assets/ui/index.html"
aapt package -f -m -J "$out/gen" -M AndroidManifest.xml -S res -A "$out/assets" -I "$SDK" -F "$out/unsigned.apk"
javac -nowarn -Xlint:-options --release 8 -cp "$API" -d "$out/classes" $(find src "$out/gen" -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$out/classes.dex" "$out/classes"
(cd "$out" && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass:env SYMBIOTE_KS_PASS -alias symbiote -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Symbiote Office"
apksigner sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --ks-key-alias symbiote --out ../out/symbiote-office.apk "$out/aligned.apk"
apksigner verify --print-certs ../out/symbiote-office.apk | head -2
ls -l ../out/symbiote-office.apk
