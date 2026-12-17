#!/bin/bash
# Builds the Toxin launcher APK and one APK per app. Usage: ./build-all.sh [versionCode] [versionName]
set -e
: "${TOXIN_KS_PASS:?Set TOXIN_KS_PASS to your signing keystore password (a new keystore is made with it if none exists)}"
cd "$(dirname "$0")"
VC=${1:-2}; VN=${2:-2.0}
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
WWW=${WWW:-..}
rm -rf out && mkdir -p out/gen out/classes out/apks
# Java once (R is generated for me.toxin.notes; every APK reuses it via --rename-manifest-package)
cp manifests/launcher.xml AndroidManifest.xml
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -I $SDK
rm -rf out/classes/*; javac -nowarn -source 8 -target 8 -bootclasspath $SDK -d out/classes -sourcepath out/gen:src $(find src out/gen -name '*.java') 2>&1 | grep -v "^warning\|^Picked up\|^Note:" || true
[ -f out/classes/me/toxin/notes/MainActivity.class ] && [ -f out/classes/me/toxin/notes/MapActivity.class ] || { echo "javac failed"; exit 1; }
dalvik-exchange --dex --min-sdk-version=23 --output=out/classes.dex out/classes
[ -f toxin.keystore ] || keytool -genkeypair -keystore toxin.keystore -storepass "$TOXIN_KS_PASS" -keypass "$TOXIN_KS_PASS" -alias toxin -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Toxin Notes" 2>/dev/null
# id|package suffix|label|start view|icon
while IFS='|' read -r ID PKG LABEL VIEW ICON; do
  [ -z "$ID" ] && continue
  W=out/www-$ID; rm -rf $W; mkdir -p $W/www; (cd "$WWW" && tar cf - --exclude=./android --exclude=./iconpack --exclude=./test --exclude=./README.md .) | tar xf - -C $W/www
  [ "$ID" = reader ] || [ "$ID" = docs ] || [ "$ID" = launcher ] || rm -f $W/www/pdf.min.js $W/www/pdf.worker.min.js
  [ "$ID" = storydeck ] || [ "$ID" = launcher ] || rm -f $W/www/storydeck.html
  [ "$ID" = launcher ] && cp -r wall $W/wall
  mkdir -p out/m-$ID
  if [ "$ID" = launcher ]; then cp manifests/launcher.xml out/m-$ID/AndroidManifest.xml; else sed -e "s/@LABEL@/$LABEL/g" -e "s/@VIEW@/$VIEW/g" -e "s/@ICON@/$ICON/g" manifests/single.xml > out/m-$ID/AndroidManifest.xml; fi
  # Docs & Sheets also opens PDF, Word, CSV, text and HTML files from other apps
  if [ "$ID" = docs ]; then sed -i -e "/<!--EXTRA-->/r manifests/docs-filters.xml" -e "/<!--EXTRA-->/d" out/m-$ID/AndroidManifest.xml; else sed -i "/<!--EXTRA-->/d" out/m-$ID/AndroidManifest.xml; fi
  # Maps (and the launcher) carry the private Google Maps view adapted from GMaps WV (AGPL-3.0)
  if [ "$ID" = maps ]; then sed -i -e "/<!--APPEXTRA-->/r manifests/map-activity.xml" -e "/<!--PERMS-->/r manifests/map-perms.xml" out/m-$ID/AndroidManifest.xml
  elif [ "$ID" = launcher ]; then printf '    <activity android:name=".MapActivity" android:label="Maps" android:exported="false" android:taskAffinity="me.toxin.map" android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|keyboard|uiMode"/>\n' > out/m-launcher-map.xml; sed -i -e "/<!--APPEXTRA-->/r out/m-launcher-map.xml" -e "/<!--PERMS-->/r manifests/map-perms.xml" out/m-$ID/AndroidManifest.xml; fi
  sed -i -e "/<!--APPEXTRA-->/d" -e "/<!--PERMS-->/d" out/m-$ID/AndroidManifest.xml
  M=out/m-$ID/AndroidManifest.xml
  aapt package -f -M $M -S res -A $W -I $SDK --rename-manifest-package me.toxin.$PKG --version-code $VC --version-name $VN -F out/u-$ID.apk
  (cd out && aapt add u-$ID.apk classes.dex >/dev/null)
  zipalign -f -p 4 out/u-$ID.apk out/a-$ID.apk
  apksigner sign --ks toxin.keystore --ks-pass env:TOXIN_KS_PASS --key-pass env:TOXIN_KS_PASS --ks-key-alias toxin --out "out/apks/toxin-$ID-$VN.apk" out/a-$ID.apk
  echo "built toxin-$ID-$VN.apk ($(stat -c %s "out/apks/toxin-$ID-$VN.apk") bytes, package me.toxin.$PKG)"
done < apps.txt
