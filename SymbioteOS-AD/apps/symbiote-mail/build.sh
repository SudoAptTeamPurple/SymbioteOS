#!/usr/bin/env bash
# Builds out/symbiote-synapse.apk with the Debian/Ubuntu Android tools, like the other Symbiote phone apps.
# Needs: sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23, Java 17 or newer, and npm ci in this folder.
set -euo pipefail
: "${SYMBIOTE_KS_PASS:?Set SYMBIOTE_KS_PASS to the password of your signing key (a new key is made if there is none)}"
export SYMBIOTE_KS_PASS
cd "$(dirname "${BASH_SOURCE[0]}")"
SDK=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
KS=${KS:-symbiote-mail.keystore}
[ -d node_modules/dompurify ] || { echo "The fonts and the email cleaner are missing. Run: npm ci"; exit 1; }
source ./libs.sh
get "$API" org/robolectric/android-all/14-robolectric-10818077 "$API_SUM"
get "$MAIL" com/sun/mail/android-mail/1.6.8 "$MAIL_SUM"
get "$ACTIVATION" com/sun/mail/android-activation/1.6.8 "$ACTIVATION_SUM"

rm -rf out && mkdir -p out/gen out/classes out/assets
./stage.sh out/assets
aapt package -f -m -J out/gen -M AndroidManifest.xml -S res -A out/assets -I "$SDK" -F out/unsigned.apk
# The mail library's classes go in; its logging helpers and its web pages do not.
unzip -qo "libs/$MAIL" '*.class' -x 'com/sun/mail/util/logging/*' -d out/classes
unzip -qo "libs/$ACTIVATION" '*.class' -d out/classes
javac -nowarn -Xlint:-options --release 8 -cp "libs/$API:out/classes" -d out/classes $(find src out/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=out/classes.dex out/classes
(cd out && aapt add unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 out/unsigned.apk out/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass:env SYMBIOTE_KS_PASS -alias symbiote -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=Symbiote Synapse"
apksigner sign --ks "$KS" --ks-pass env:SYMBIOTE_KS_PASS --ks-key-alias symbiote --out out/symbiote-synapse.apk out/aligned.apk
apksigner verify --print-certs out/symbiote-synapse.apk | head -2
ls -l out/symbiote-synapse.apk
