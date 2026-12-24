#!/usr/bin/env bash
# Gets the libraries for reading and making archives into libs/, and checks that they are the ones this app was tested with.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
mkdir -p libs
MAVEN=https://repo1.maven.org/maven2
get() { # name, address, SHA-256
  if [ ! -f "libs/$1" ]; then
    # Maven Central answers 429 when it is asked too often, so this waits and tries again.
    for wait in 5 15 30 60 0; do curl -fsSLo "libs/$1.new" "$2" && break; [ "$wait" = 0 ] && { echo "Could not get $1"; exit 1; }; sleep "$wait"; done
    mv "libs/$1.new" "libs/$1"
  fi
  echo "$3  libs/$1" | sha256sum -c --quiet
}
get json-20240303.jar "$MAVEN/org/json/json/20240303/json-20240303.jar" 3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed
get zip4j-2.12.0.jar "$MAVEN/net/lingala/zip4j/zip4j/2.12.0/zip4j-2.12.0.jar" 952cb751cd8ea7ec0397edc598ba8c9c772bdb4ab8caf4aa36f32653f0ce8cfa
get xz-1.13.jar "$MAVEN/org/tukaani/xz/1.13/xz-1.13.jar" f70ae2e4063c125d2eba65752e166445239162ba8f0cdc60230a08c1b6902e2c
get commons-compress-1.28.0.jar "$MAVEN/org/apache/commons/commons-compress/1.28.0/commons-compress-1.28.0.jar" e1522945218456f3649a39bc4afd70ce4bd466221519dba7d378f2141a4642ca
get commons-io-2.20.0.jar "$MAVEN/commons-io/commons-io/2.20.0/commons-io-2.20.0.jar" df90bba0fe3cb586b7f164e78fe8f8f4da3f2dd5c27fa645f888100ccc25dd72
get commons-lang3-3.18.0.jar "$MAVEN/org/apache/commons/commons-lang3/3.18.0/commons-lang3-3.18.0.jar" 4eeeae8d20c078abb64b015ec158add383ac581571cddc45c68f0c9ae0230720
get commons-codec-1.19.0.jar "$MAVEN/commons-codec/commons-codec/1.19.0/commons-codec-1.19.0.jar" 5c3881e4f556855e9c532927ee0c9dfde94cc66760d5805c031a59887070af5f
get libarchive-1.1.7.aar "$MAVEN/me/zhanghai/android/libarchive/library/1.1.7/library-1.1.7.aar" 060587bbec1b6b79f8b1fd02eebfbe638174d7889a6c3cfd6ce3f34b5da4d46b
get r8-8.9.35.jar "https://maven.google.com/com/android/tools/r8/8.9.35/r8-8.9.35.jar" 204b2fc2b0f4e888dc0ef748b58090def1bf4185068d36abbb94841dbc7107a8
[ -f libs/libarchive.jar ] || unzip -p libs/libarchive-1.1.7.aar classes.jar > libs/libarchive.jar
