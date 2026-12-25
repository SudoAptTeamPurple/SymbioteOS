#!/usr/bin/env bash
# Runs the built app's own classes on Robolectric's copy of Android 14. Needs Maven, and ./build.sh first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
source ./libs.sh
deps=libs/robolectric
if [ ! -d "$deps" ]; then
  mvn -q -f test/phone/pom.xml dependency:copy-dependencies -DoutputDirectory="$PWD/$deps.new"
  for a in "$deps.new"/*.aar; do unzip -p "$a" classes.jar > "${a%.aar}.jar"; rm "$a"; done
  mv "$deps.new" "$deps"
fi
t=out/phone-test; rm -rf "$t"; mkdir -p "$t/com/android/tools"
cat > "$t/com/android/tools/test_config.properties" <<P
android_merged_manifest=$PWD/AndroidManifest.xml
android_merged_assets=$PWD/out/assets
android_resource_apk=$PWD/out/unsigned.apk
android_custom_package=os.symbiote.mail
P
javac -nowarn -d "$t" -cp "out/classes:$deps/*:libs/$API" test/phone/PhoneTest.java
java --add-opens java.base/java.io=ALL-UNNAMED -Drobolectric.offline=true -Drobolectric.usePreinstrumentedJars=false -Drobolectric.dependency.dir="$PWD/libs" -cp "$t:out/classes:$deps/*:libs/$API" org.junit.runner.JUnitCore os.symbiote.mail.PhoneTest
