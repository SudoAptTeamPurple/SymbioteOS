#!/usr/bin/env bash
# Tests the calendar, the reminders, the mail engine and the page against real mail servers on this computer, with made-up mail.
# Needs: npm ci, Java 17 or newer, dovecot-imapd, openssl, Python with aiosmtpd, Go (for the Bridge stand-in) and Playwright.
# SHOTS=folder also saves screenshots.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source ./libs.sh
get "$MAIL" com/sun/mail/android-mail/1.6.8 "$MAIL_SUM"
get "$ACTIVATION" com/sun/mail/android-activation/1.6.8 "$ACTIVATION_SUM"
get "$JSON" org/json/json/20240303 "$JSON_SUM"
work="$(mktemp -d)"
trap 'exec 9>&- || true; wait || true; rm -rf "$work"' EXIT

node --test test/plan.test.mjs

[ -x libs/bridge-stand-in ] || (cd test/bridge && go build -o ../../libs/bridge-stand-in .)
mkdir "$work/classes" "$work/app" "$work/servers"
unzip -qo "libs/$MAIL" '*.class' -d "$work/classes"; unzip -qo "libs/$ACTIVATION" '*.class' -d "$work/classes"
CLASSPATH="$work/classes:libs/$JSON"
javac -nowarn -d "$work/classes" -cp "$CLASSPATH" src/os/symbiote/mail/{Engine,Pin,Bells}.java test/*.java
java -cp "$CLASSPATH" os.symbiote.mail.BellsTest

serve() { # new servers for each test, because the tests move mail about
  exec 9>&- || true; wait || true
  rm -rf "$work/servers" "$work/in" "$work/ports"; mkdir "$work/servers"; mkfifo "$work/in"
  python3 -W ignore test/servers.py "$work/servers" libs/bridge-stand-in < "$work/in" > "$work/ports" 9>&- &
  exec 9> "$work/in"
  for _ in $(seq 300); do [ -s "$work/ports" ] && return; kill -0 $! 2>/dev/null || break; sleep .1; done
  echo "The test mail servers did not start."; exit 1
}
exec 9>/dev/null
serve
LC_ALL=C.UTF-8 java -cp "$CLASSPATH" os.symbiote.mail.EngineTest "$(cat "$work/ports")"
serve
./stage.sh "$work/app"
export CLASSPATH UI="$work/app/ui" PORTS="$(cat "$work/ports")" NODE_PATH="${NODE_PATH:-$(npm root -g)}"
node --test test/page.test.mjs
