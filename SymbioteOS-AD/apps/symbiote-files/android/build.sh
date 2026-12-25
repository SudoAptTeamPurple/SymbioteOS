#!/usr/bin/env bash
# Builds out/symbiote-rhizome.apk with the Debian/Ubuntu Android tools, like the Remora launcher.
# Needs: sudo apt install aapt apksigner zipalign android-sdk-platform-23 openjdk-21-jdk-headless npm unzip
set -euo pipefail
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to the password of your signing key (a new key is made if there is none)}"
export SYMBIOTE_KS_PASS
cd "$(dirname "${BASH_SOURCE[0]}")"
SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KS=${KS:-symbiote-files.keystore}
# The newer Android calls come from Robolectric's copy of the Android 14 classes on Maven Central.
API=libs/android-all-14-robolectric-10818077.jar
mkdir -p libs
[ -f "$API" ] || curl -fsSLo "$API" "https://repo1.maven.org/maven2/org/robolectric/android-all/14-robolectric-10818077/$(basename "$API")"
bash libs.sh
if [ ! -f ../ui/fonts/syne.woff2 ]; then
  mkdir -p ../ui/fonts
  for f in syne@5.3.1 inter@5.3.2 jetbrains-mono@5.3.1; do
    n=${f%@*}; t=$(mktemp -d)
    (cd "$t" && npm pack --silent "@fontsource-variable/$f" >/dev/null && tar xzf ./*.tgz)
    cp "$t/package/files/$n-latin-wght-normal.woff2" "../ui/fonts/$n.woff2"
    cp "$t/package/LICENSE" "../ui/fonts/$n.LICENSE.txt"
    rm -rf "$t"
  done
fi
rm -rf out && mkdir -p out/gen out/classes out/assets
cp -r ../ui out/assets/ui
cp ../shared/kinds.json ../shared/folders.json shell.js NOTICE.txt out/assets/ui/
sed -i "s/'self'/'self' file:/g" out/assets/ui/index.html
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -A out/assets -I "$SDK" -F out/unsigned.apk
CP="$(printf '%s:' libs/zip4j-*.jar libs/xz-*.jar libs/commons-*.jar libs/libarchive.jar)"
javac -nowarn -Xlint:-options --release 8 -cp "$API:$CP" -d out/classes $(find src out/gen -name '*.java')
(cd out/classes && jar cf ../app.jar .)
# The libraries go in whole, so what is packed is what test/run.sh tests.
java -cp libs/r8-*.jar com.android.tools.r8.D8 --release --min-api 30 --lib "$API" --output out out/app.jar libs/zip4j-*.jar libs/xz-*.jar libs/commons-*.jar libs/libarchive.jar
mkdir -p out/lib && unzip -qo libs/libarchive-*.aar 'jni/arm64-v8a/*' 'jni/armeabi-v7a/*' 'jni/x86_64/*' -d out && cp -r out/jni/* out/lib/
(cd out && aapt add unsigned.apk classes*.dex lib/*/*.so >/dev/null)
zipalign -f -p 4 out/unsigned.apk out/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass:env SYMBIOTE_KS_PASS -alias symbiote -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Symbiote Rhizome"
apksigner sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --ks-key-alias symbiote --out out/symbiote-rhizome.apk out/aligned.apk
apksigner verify --print-certs out/symbiote-rhizome.apk | head -2
ls -l out/symbiote-rhizome.apk
