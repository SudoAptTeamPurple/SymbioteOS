#!/bin/bash
# Builds Symbiote Keyboard. It has its own script because password manager suggestions need a newer Android SDK
# than Ubuntu ships, and voice typing needs the Vosk engine and its English model.
# Needs: ANDROID_HOME with platforms;android-35 and build-tools;35.0.0, plus java 11 or later, curl and unzip.
#   SYMBIOTE_KS=/path/to/keystore SYMBIOTE_KS_PASS=... bash keyboard/build.sh
# The engine and model are downloaded once into .cache/ and checked against the sums below.
# NO_VOICE=1 leaves the model out, for a quick test build.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
base="$here/../symbiote-base"
SDK=${ANDROID_HOME:?Set ANDROID_HOME to the Android SDK}
JAR="$SDK/platforms/android-35/android.jar"
BT="$SDK/build-tools/35.0.0"
KS=${SYMBIOTE_KS:?Set SYMBIOTE_KS to the signing keystore}  # never committed; see .gitignore
ALIAS=${SYMBIOTE_KS_ALIAS:-symbiote}
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to the signing keystore password}"
OUT=${OUT:-$here/../out/keyboard}
CACHE=${CACHE:-$here/.cache}
MODEL=vosk-model-small-en-us-0.15
MAVEN=https://repo1.maven.org/maven2

fetch() { # file sha256 url
  mkdir -p "$CACHE"
  [ -f "$CACHE/$1" ] || { curl -fL --retry 3 -o "$CACHE/$1.part" "$3" && mv "$CACHE/$1.part" "$CACHE/$1"; }
  echo "$2  $CACHE/$1" | sha256sum -c --quiet || { echo "$1 is not the expected file; delete it and try again" >&2; exit 1; }
}
fetch vosk-android-0.3.75.aar ab2f8b91ac8051561aa325546b35fed9a68b36b8121bac5c6fb927525c4adfad \
  $MAVEN/com/alphacephei/vosk-android/0.3.75/vosk-android-0.3.75.aar
fetch jna-5.18.1.aar 7f053e3ec99e14dd71259c82c1c8a02738d64a13c31226b2acc170f3060951e0 \
  $MAVEN/net/java/dev/jna/jna/5.18.1/jna-5.18.1.aar

rm -rf "$OUT" && mkdir -p "$OUT"/{gen,classes,dex,vosk,jna,pack/lib,assets}
unzip -q "$CACHE/vosk-android-0.3.75.aar" -d "$OUT/vosk"
unzip -q "$CACHE/jna-5.18.1.aar" -d "$OUT/jna"
for abi in arm64-v8a armeabi-v7a ${EXTRA_ABI:-}; do
  mkdir -p "$OUT/pack/lib/$abi"
  cp "$OUT/vosk/jni/$abi/libvosk.so" "$OUT/jna/jni/$abi/libjnidispatch.so" "$OUT/pack/lib/$abi/"
done
cp "$here/assets/words.txt" "$OUT/assets/"
cp "$here/Symbiote Keyboard credits.md" "$OUT/assets/credits.md"
if [ -z "${NO_VOICE:-}" ]; then
  fetch $MODEL.zip 30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498 https://alphacephei.com/vosk/models/$MODEL.zip
  mkdir -p "$OUT/assets/voice" && unzip -q "$CACHE/$MODEL.zip" -d "$OUT/assets/voice"
fi

cd "$here"
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" compile --dir "$base/res" -o "$OUT/base.zip"
"$BT/aapt2" link --auto-add-overlay -I "$JAR" --manifest AndroidManifest.xml --java "$OUT/gen" -A "$OUT/assets" \
  -o "$OUT/unsigned.apk" "$OUT/base.zip" "$OUT/res.zip"
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -classpath "$JAR:$OUT/vosk/classes.jar:$OUT/jna/classes.jar" \
  -d "$OUT/classes" $(find src "$base/src" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 23 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class') \
  "$OUT/vosk/classes.jar" "$OUT/jna/classes.jar"
cp "$OUT"/dex/*.dex "$OUT/pack/"
(cd "$OUT/pack" && zip -qr ../unsigned.apk .)
"$BT/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
VER=$(sed -n 's/.*versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml | head -1)
APK="$OUT/os.symbiote.keyboard-$VER.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --key-pass env:SYMBIOTE_KS_PASS --ks-key-alias "$ALIAS" \
  --out "$APK" "$OUT/aligned.apk"
"$BT/apksigner" verify "$APK"
ls -la "$APK"
