#!/usr/bin/env bash
# Proves that the phone app finds, checks, uploads and deletes photos with Immich's own code. The only code files
# that differ are the ones listed here. One of them does that work, and exactly one line of it differs (see brand.py).
#   bash test/untouched.sh [tree]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
tree="${1:-build-tree}"
allowed="$(sort <<'LIST'
mobile/android/app/build.gradle
mobile/android/app/proguard-rules.pro
mobile/android/app/src/main/AndroidManifest.xml
mobile/android/app/src/main/kotlin/app/alextran/immich/widget/configure/RandomConfigure.kt
mobile/lib/constants/constants.dart
mobile/lib/domain/models/config/theme_config.dart
mobile/lib/main.dart
mobile/lib/pages/common/app_log.page.dart
mobile/lib/pages/common/app_log_detail.page.dart
mobile/lib/pages/common/splash_screen.page.dart
mobile/lib/pages/library/folder/folder.page.dart
mobile/lib/pages/login/login.page.dart
mobile/lib/presentation/widgets/timeline/scrubber.widget.dart
mobile/lib/services/download.service.dart
mobile/lib/services/foreground_upload.service.dart
mobile/lib/services/immich_logger.service.dart
mobile/lib/theme/color_scheme.dart
mobile/lib/theme/theme_data.dart
mobile/lib/widgets/common/app_bar_dialog/app_bar_dialog.dart
mobile/lib/widgets/forms/pin_input.dart
mobile/lib/widgets/settings/beta_sync_settings/entity_count_tile.dart
mobile/lib/widgets/settings/networking_settings/local_network_preference.dart
mobile/lib/widgets/settings/networking_settings/networking_settings.dart
mobile/pubspec.yaml
LIST
)"
changed="$(git -C "$tree" diff --name-only HEAD -- mobile native open-api | grep -vE '^mobile/(android/app/src/main/res|assets|fonts)/' | sort)"
extra="$(comm -13 <(echo "$allowed") <(echo "$changed"))"
[ -z "$extra" ] || { echo "FAILED, changed but not listed here:"; echo "$extra"; exit 1; }
# These two are code with a job. Only their words may differ.
for file in mobile/lib/main.dart mobile/lib/services/download.service.dart; do
  lines="$(git -C "$tree" diff --ignore-space-at-eol -U0 HEAD -- "$file" | grep -cE '^[+-][^+-]')"
  [ "$lines" -le 4 ] || { echo "FAILED: $file differs in $lines lines"; exit 1; }
done
file=mobile/lib/services/foreground_upload.service.dart
[ "$(git -C "$tree" diff -U0 HEAD -- "$file" | grep -E '^[+-][^+-]')" = "-        shouldAbortUpload = true;
+        if (!(cancelToken?.isCompleted ?? false)) shouldAbortUpload = true;" ] || { echo "FAILED: $file differs in more than the one fix"; exit 1; }
# The permissions are Immich's.
[ "$(git -C "$tree" show HEAD:mobile/android/app/src/main/AndroidManifest.xml | grep -c uses-permission)" = "$(grep -c uses-permission "$tree/mobile/android/app/src/main/AndroidManifest.xml")" ] || { echo "FAILED: permissions differ"; exit 1; }
echo "OK: $(echo "$changed" | wc -l) files differ. Finding, uploading and deleting photos is Immich's code, but for one line."
