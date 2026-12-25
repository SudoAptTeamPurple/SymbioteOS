#!/usr/bin/env bash
# The libraries that build.sh and test/run.sh fetch from Maven Central, each checked against its SHA-256.
# The newer Android calls come from Robolectric's copy of the Android 14 classes; it is only used to compile.
API=android-all-14-robolectric-10818077.jar     API_SUM=6be2218c6a53fe3c57bc22ebdc723edcb7270a8a6f187545708aa5c0ed813977
MAIL=android-mail-1.6.8.jar                     MAIL_SUM=aac196787ecb4381329dad849c6f48275c74fb462f41a3f1613fcb722e6b643c
ACTIVATION=android-activation-1.6.8.jar         ACTIVATION_SUM=d52c1844688c890b761271a00a87af55bd924fc7c4ef05a6bef36772c50a288d
JSON=json-20240303.jar                          JSON_SUM=3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed
get() {
  mkdir -p libs
  [ -f "libs/$1" ] || curl -fsSLo "libs/$1" "https://repo1.maven.org/maven2/$2/$1"
  echo "$3  libs/$1" | sha256sum -c --quiet
}
