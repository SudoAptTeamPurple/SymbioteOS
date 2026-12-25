#!/usr/bin/env python3
"""Turns Fladder's source into our app: name, look, and what it may contact. Run by get-source.sh.

To give the app another name, change NAME (and BIN for the desktop command) here, the words in icons.js
and desktop/, and build again. Keep ID: it is what makes a new version replace the old one.
Every change checks that the place it edits is still there, and stops with a message when it moved."""
import json, re, sys
from pathlib import Path

NAME = "Symbiote Siphon"
BIN = "symbiote-siphon"
ID = "os.symbiote.siphon"
SCHEME = "siphon"
VERSION, CODE = "1.0.0", 1
SOURCE = "https://github.com/SudoAptTeamPurple/SymbioteOS"

T = Path(sys.argv[1])


def edit(path, *pairs):
    f = T / path
    s = f.read_text()
    for old, new in pairs:
        if old not in s:
            sys.exit(f"brand.py: {path} no longer contains: {old[:90]!r}")
        s = s.replace(old, new)
    f.write_text(s)


def resub(path, pattern, new, flags=re.S):
    f = T / path
    s, n = re.subn(pattern, lambda _: new, f.read_text(), flags=flags)
    if not n:
        sys.exit(f"brand.py: {path} no longer matches: {pattern[:90]!r}")
    f.write_text(s)


# --- Name -------------------------------------------------------------------------------------
edit("pubspec.yaml", ("version: 0.12.1+1", f"version: {VERSION}+{CODE}"))
for arb in sorted((T / "lib/l10n").glob("app_*.arb")):
    d = json.loads(arb.read_text())
    for k, v in d.items():
        # The donation message stays about Fladder: that is where the money goes.
        if isinstance(v, str) and not k.startswith("@") and k != "sponsorMessage":
            d[k] = re.sub(r"\bfladder://", f"{SCHEME}://", re.sub(r"\bFladder", NAME, v))
    if "aboutCreatedBy" in d:
        d["aboutCreatedBy"] = "Fladder 0.12.1 · DonutWare · GPL-3.0"
    arb.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
edit("lib/screens/shared/fladder_logo.dart",
     ("ref.read(applicationInfoProvider).name.capitalize()", f'"{NAME}"'),
     ("import 'package:fladder/util/application_info.dart';\n", ""),
     ("import 'package:fladder/util/string_extensions.dart';\n", ""))
edit("lib/bootstrap/app_bootstrap.dart", ("packageInfo.appName.capitalize()", f"'{NAME}'"),
     ("import 'package:fladder/util/string_extensions.dart';\n", ""))
edit("lib/util/auth_service.dart", ("'Fladder'", f"'{NAME}'"))
edit("lib/providers/window_title_provider.dart", ("super('Fladder')", f"super('{NAME}')"), ("'Tjilp' : 'Fladder'", f"'{NAME}' : '{NAME}'"))
edit("lib/screens/shared/default_title_bar.dart", ('"Fladder"', f'"{NAME}"'))
edit("lib/screens/settings/client_settings_page.dart", ('label: "Fladder"', f'label: "{NAME}"'))
edit("lib/screens/settings/settings_screen.dart", ('Text("Fladder, ${context.localized.latestReleases}")', f'const Text("{NAME}")'))
edit("lib/util/deep_link_helper.dart", ("deepLinkScheme = 'fladder'", f"deepLinkScheme = '{SCHEME}'"), (r"r'^fladder:", f"r'^{SCHEME}:"))
edit("lib/models/settings/arguments_model.dart", ("startsWith('fladder:')", f"startsWith('{SCHEME}:')"))
edit("lib/providers/linux_impeller_provider.dart", ("nl.jknaapen.fladder", ID))

# --- About: who made it, where the source is ---------------------------------------------------
edit("lib/screens/settings/about_settings_page.dart",
     ("""  _Socials(
    'Github',""", f"""  _Socials(
    'SymbioteOS',
    '{SOURCE}',
    FontAwesomeIcons.githubAlt.data,
  ),
  _Socials(
    'Fladder',"""),
     ("""  const _Socials(
    'Weblate',
    'https://hosted.weblate.org/projects/fladder/',
    IconsaxPlusLinear.global,
  ),
""", ""),
     ('applicationLegalese: "DonutWare"', f'applicationLegalese: "{NAME} is Fladder 0.12.1 by DonutWare with changes. GPL-3.0. Not made or supported by DonutWare or Jellyfin."'),
     ("        const SettingsUpdateInformation(),\n", ""),
     ("import 'package:fladder/screens/settings/widgets/settings_update_information.dart';\n", ""),
     ("import 'package:iconsax_plus/iconsax_plus.dart';\n", ""))

# --- What it contacts: your Jellyfin only. No update check at GitHub ----------------------------
edit("lib/util/update_checker.dart",
     ("Future<List<ReleaseInfo>> fetchRecentReleases({int count = 5}) async {\n",
      "Future<List<ReleaseInfo>> fetchRecentReleases({int count = 5}) async {\n    if (owner.isEmpty) return [];\n"),
     ("owner = 'DonutWare'", "owner = ''"), ("repo = 'Fladder'", "repo = ''"))

# --- The MDK player is a closed-source library, so it is left out. mpv plays everything ---------
(T / "lib/wrappers/players/lib_mdk.dart").unlink()
for f in ("lib/wrappers/media_control_wrapper.dart", "lib/screens/photo_viewer/simple_video_player.dart"):
    resub(f, r"import 'package:fladder/wrappers/players/lib_mdk\.dart'\s+if \(dart\.library\.js_interop\) 'package:fladder/stubs/web/lib_mdk_web\.dart';",
          "import 'package:fladder/stubs/web/lib_mdk_web.dart';")
edit("lib/screens/photo_viewer/simple_video_player.dart",
     ("PlayerOptions.libMDK => LibMDK()", "PlayerOptions.libMDK => LibMPV()"), ("_ => LibMDK()", "_ => LibMPV()"),
     ("import 'package:fladder/stubs/web/lib_mdk_web.dart';\n", ""))
edit("lib/models/settings/video_player_settings.dart",
     ("TargetPlatform.android => PlayerOptions.values", "TargetPlatform.android => {PlayerOptions.libMPV, PlayerOptions.nativePlayer}"),
     ("_ => {PlayerOptions.libMDK, PlayerOptions.libMPV}", "_ => {PlayerOptions.libMPV}"))
resub("pubspec.yaml", r"  fvp: [^\n]*\n", "")

# --- Look: Colony red on Void, dark, no colors taken from posters or wallpaper ------------------
edit("lib/util/custom_color_themes.dart",
     ("name: 'Fladder',\n    color: kDebugMode ? Colors.purpleAccent : Colors.orange,", "name: 'Symbiote Colony',\n    color: colonyRed,"),
     ("import 'package:flutter/foundation.dart';\n", ""),
     ("enum ColorThemes {", """const colonyRed = Color(0xFFE24A4A);

/// The Symbiote Colony colors from the SymbioteOS brand kit.
const colonyDark = ColorScheme(
  brightness: Brightness.dark,
  primary: colonyRed,
  onPrimary: Color(0xFF1A0909),
  primaryContainer: Color(0xFF6E1A1A),
  onPrimaryContainer: Color(0xFFF7DCDC),
  secondary: Color(0xFFF2A6A6),
  onSecondary: Color(0xFF1A0909),
  secondaryContainer: Color(0xFF3A1414),
  onSecondaryContainer: Color(0xFFF2A6A6),
  tertiary: Color(0xFFF2A6A6),
  onTertiary: Color(0xFF1A0909),
  tertiaryContainer: Color(0xFF6E1A1A),
  onTertiaryContainer: Color(0xFFF7DCDC),
  error: Color(0xFFFFB4AB),
  onError: Color(0xFF690005),
  errorContainer: Color(0xFF93000A),
  onErrorContainer: Color(0xFFFFDAD6),
  surface: Color(0xFF070709),
  onSurface: Color(0xFFF3EFF8),
  onSurfaceVariant: Color(0xFFA9A3B5),
  surfaceDim: Color(0xFF070709),
  surfaceBright: Color(0xFF2A2A33),
  surfaceContainerLowest: Color(0xFF070709),
  surfaceContainerLow: Color(0xFF101014),
  surfaceContainer: Color(0xFF101014),
  surfaceContainerHigh: Color(0xFF1A1A21),
  surfaceContainerHighest: Color(0xFF1A1A21),
  outline: Color(0xFF6B6675),
  outlineVariant: Color(0xFF2A2A33),
  inverseSurface: Color(0xFFF3EFF8),
  onInverseSurface: Color(0xFF070709),
  inversePrimary: Color(0xFF6E1A1A),
  surfaceTint: Colors.transparent,
);

enum ColorThemes {"""),
     ("    return ColorScheme.fromSeed(seedColor: color, brightness: Brightness.dark);",
      "    if (this == ColorThemes.fladder) return colonyDark;\n    return ColorScheme.fromSeed(seedColor: color, brightness: Brightness.dark);"))
edit("lib/theme.dart",
     ("  if (theme == null) return null;\n", "  if (theme == null) return null;\n  if (identical(theme, colonyDark)) return theme;\n"),
     ("    return ColorScheme.fromSeed(seedColor: ColorThemes.fladder.color, brightness: brightness);",
      "    if (brightness == Brightness.dark) return colonyDark;\n    return ColorScheme.fromSeed(seedColor: ColorThemes.fladder.color, brightness: brightness);"))
edit("lib/models/settings/client_settings_model.dart",
     ("      themeMode: leanBackMode ? ThemeMode.dark : ThemeMode.system,\n",
      "      themeMode: ThemeMode.dark,\n      themeColor: ColorThemes.fladder,\n      deriveColorsFromItem: false,\n      checkForUpdates: false,\n"),
     ("dynamicPosterColors: !lightweightDefaults", "dynamicPosterColors: false"))
# Syne for titles, Inter for everything else. Syne is about 1.4 times as wide as Fladder's font, so titles get smaller
# sizes, or "Symbiote" would break in the middle on a phone.
SIZES = {"displayLarge": 40, "displayMedium": 32, "displaySmall": 26,
         "headlineLarge": 23, "headlineMedium": 21, "headlineSmall": 19}
fonts = T / "lib/theme/fonts.dart"
out, head = [], False
for line in fonts.read_text().splitlines():
    if m := re.match(r"      (\w+): TextStyle\(", line):
        head = SIZES.get(m[1])
    line = line.replace("'Rubik'", "'Syne'" if head else "'Inter'")
    if head:
        line = re.sub(r"fontSize: .*", f"fontSize: {head},", line)
        line = re.sub(r"FontVariation\('wght', \d+\)", "FontVariation('wght', 800)", line)
    out.append(line)
fonts.write_text("\n".join(out) + "\n")
for part in ("media_header", "item_logo"):
    edit(f"lib/screens/shared/media/components/{part}.dart", ("fontSize: 55", "fontSize: 38"))
resub("pubspec.yaml", r"    - family: Rubik\n.*?(?=    - family: OpenSans)", """    - family: Syne
      fonts:
        - asset: assets/fonts/symbiote/Syne.ttf
    - family: Inter
      fonts:
        - asset: assets/fonts/symbiote/Inter.ttf

""")
edit("pubspec.yaml", ("    - assets/fonts/\n", "    - assets/fonts/\n    - assets/fonts/symbiote/\n"))

# --- Android -----------------------------------------------------------------------------------
A = "android/app/src/main"
edit(f"{A}/AndroidManifest.xml", ('android:label="Fladder"', f'android:label="{NAME}" android:allowBackup="false"'),
     ('android:scheme="fladder"', f'android:scheme="{SCHEME}"'))
edit("android/app/build.gradle", ('applicationId = "nl.jknaapen.fladder"', f'applicationId = "{ID}"'))
edit(f"{A}/kotlin/nl/jknaapen/fladder/Theme.kt", ("0xFFFF9800", "0xFFE24A4A"), ("PaletteStyle.Expressive", "PaletteStyle.Fidelity"))
edit("android/app/src/production/res/values/colors.xml", ("#FF3A2101", "#FF070709"))

# --- Desktop -----------------------------------------------------------------------------------
# The name that the system's sound settings show.
edit("lib/wrappers/players/lib_mpv.dart",
     ('title: "nl.jknaapen.fladder"', f'title: "{NAME}"'),
     ("      await native.setProperty('force-seekable', 'yes');\n",
      f"      await native.setProperty('audio-client-name', '{NAME}');\n      await native.setProperty('force-seekable', 'yes');\n"))
# A minimal desktop has no Documents folder set up, and the app would then not start.
edit("lib/bootstrap/app_bootstrap.dart",
     ("await getApplicationDocumentsDirectory()",
      "Platform.isLinux ? await getApplicationSupportDirectory() : await getApplicationDocumentsDirectory()"))
edit("linux/CMakeLists.txt", ('BINARY_NAME "fladder"', f'BINARY_NAME "{BIN}"'), ("nl.jknaapen.fladder", ID))
edit("linux/my_application.cc", ('"Fladder"', f'"{NAME}"'), ('g_set_prgname("fladder")', f'g_set_prgname("{ID}")'))
print(f"{NAME} {VERSION} ({CODE}) is ready in {T}")
