#!/usr/bin/env python3
"""Turns a fresh Immich source tree into our app: name, colors, fonts, links, build files.

Run by get-source.sh. Needs: pip install fonttools. Every edit checks that its text is there, so an
Immich update that moves something stops here instead of building half a rebrand.

Nothing here touches how photos are found, checked, uploaded or deleted. test/untouched.sh proves it."""
import glob, json, os, re, shutil, sys
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__))
ENV = dict(re.findall(r'^(\w+)="?([^"\n]*)"?$', open(f"{HERE}/app.env").read(), re.M))
NAME, APP_ID = ENV["NAME"], ENV["APP_ID"]
HOME = "https://github.com/SudoAptTeamPurple/SymbioteOS/tree/main/SymbioteOS-AD/apps/symbiote-ocelli"
DOWNLOADS = "https://github.com/SudoAptTeamPurple/symbiote-installers"
T = sys.argv[1].rstrip("/")
M, W = f"{T}/mobile", f"{T}/web"
MAIN = f"{M}/android/app/src/main"


def edit(path, *pairs):
    text = open(path, encoding="utf-8").read()
    for old, new in pairs:
        if old not in text:
            sys.exit(f"brand.py: not found in {path}: {old[:80]!r}")
        text = text.replace(old, new)
    open(path, "w", encoding="utf-8").write(text)


def resub(path, *pairs):
    text = open(path, encoding="utf-8").read()
    for pattern, new in pairs:
        text, n = re.subn(pattern, new, text, flags=re.S)
        if not n:
            sys.exit(f"brand.py: no match in {path}: {pattern[:80]!r}")
    open(path, "w", encoding="utf-8").write(text)


# --- Words, in every language. Only lines about the app itself change: "Immich" stays where it means
# --- the server or the project, because that is still what they are.
APP_LINES = {
    "advanced_settings_proxy_headers_subtitle", "background_location_permission_content",
    "backup_controller_page_background_battery_info_message", "cleanup_confirm_description",
    "cleanup_step4_summary", "immich_logo", "location_permission_content", "manage_media_access_subtitle",
    "notification_enabled_list_tile_content", "open_in_immich_body", "open_in_immich_title",
    "reset_sqlite_done", "welcome_to_immich", "whats_new_settings_subtitle",
}
for path in glob.glob(f"{T}/i18n/*.json"):
    words = json.load(open(path, encoding="utf-8"))
    for key in APP_LINES & words.keys():
        words[key] = words[key].replace("Immich", NAME)
    if path.endswith("/en.json"):
        missing = APP_LINES - words.keys()
        if missing:
            sys.exit(f"brand.py: gone from en.json: {missing}")
        words["profile_drawer_github"] = "Source code"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(words, f, ensure_ascii=False, indent=2)
        f.write("\n")

# --- Fonts: Inter for text, Syne for titles, JetBrains Mono for numbers and logs
fonts = f"{M}/fonts/Symbiote"
os.makedirs(fonts)
for source, weights in (("Inter", (400, 500, 600, 700)), ("Inter-Italic", (400,)), ("JetBrainsMono", (400, 500, 600)), ("Syne", (800,))):
    for weight in weights:
        font = TTFont(f"{T}/fonts/{source}.ttf")
        axes = {"wght": weight, **({"opsz": 14} if any(a.axisTag == "opsz" for a in font["fvar"].axes) else {})}
        instantiateVariableFont(font, axes).save(f"{fonts}/{source}-{weight}.ttf")
shutil.rmtree(f"{M}/fonts/GoogleSans")
shutil.rmtree(f"{M}/fonts/GoogleSansCode")
entry = lambda family, files: f"    - family: {family}\n      fonts:\n" + "".join(
    f"        - asset: fonts/Symbiote/{file}.ttf\n          {'style: italic' if 'Italic' in file else 'weight: ' + file[-3:]}\n" for file in files)
resub(f"{M}/pubspec.yaml", (r"    - family: GoogleSans\n.*?(?=flutter_launcher_icons:)",
      entry("Inter", ("Inter-400", "Inter-Italic-400", "Inter-500", "Inter-600", "Inter-700")) +
      entry("Syne", ("Syne-800",)) + entry("JetBrainsMono", ("JetBrainsMono-400", "JetBrainsMono-500", "JetBrainsMono-600"))))
for path in glob.glob(f"{M}/lib/**/*.dart", recursive=True):
    text = open(path, encoding="utf-8").read()
    if "GoogleSans" in text:
        open(path, "w", encoding="utf-8").write(text.replace("GoogleSansCode", "JetBrainsMono").replace("GoogleSans", "Inter"))

# --- One fix in the backup, the only change there. Coming back to the app cancels the running backup and starts
# --- another; the cancelled one then told the new one to stop too, after three files. A cancelled backup stops
# --- by its own cancelToken, so it has no need to. test/services/backup_restart_test.dart shows it.
edit(f"{M}/lib/services/foreground_upload.service.dart",
     ("""      } else if (result.isCancelled) {
        shouldAbortUpload = true;
""", """      } else if (result.isCancelled) {
        if (!(cancelToken?.isCompleted ?? false)) shouldAbortUpload = true;
"""))

# --- Phone: name, id, version, signing key from outside, no Google Play code
edit(f"{M}/android/app/build.gradle",
     ('applicationId "app.alextran.immich"', f'applicationId "{APP_ID}"'),
     ('versionCode flutter.versionCode', f'versionCode {ENV["VERSION_CODE"]}'),
     ('versionName flutter.versionName', f'versionName "{ENV["VERSION"]}"'),
     ('resValue "string", "app_name", "Immich"\n', f'resValue "string", "app_name", "{NAME}"\n'),
     ("      def keyAliasVal", '''      // The signing key stays outside the repo: KS is its path, SYMBIOTE_KS_PASS its password.
      if (System.getenv("KS")) {
        storeFile file(System.getenv("KS"))
        storePassword System.getenv("SYMBIOTE_KS_PASS")
        keyAlias "symbiote"
        keyPassword System.getenv("SYMBIOTE_KS_PASS")
        return
      }
      def keyAliasVal'''),
     ('def hasKeystore = ', 'def hasKeystore = System.getenv("KS") || '),
     ("//f configurations.all {\n//f     exclude group: 'com.google.android.gms'\n//f }",
      "// As in F-Droid's build: no Google Play services in the app.\nconfigurations.all {\n    exclude group: 'com.google.android.gms'\n}"))
with open(f"{M}/android/app/proguard-rules.pro", "a") as f:
    f.write("\n# The location library uses Play services only where they exist, and they are left out here.\n-dontwarn com.google.android.gms.**\n")
edit(f"{MAIN}/AndroidManifest.xml", ("Upload to Immich", f"Upload to {NAME}"), ("View in Immich", f"View in {NAME}"))
# Android asks the website for proof before it lets an app open its links. my.immich.app only vouches for
# the official app, so this could never work here.
resub(f"{MAIN}/AndroidManifest.xml",
      (r' *<!-- my\.immich\.app deep link -->\s*<intent-filter android:autoVerify="true">.*?</intent-filter>\n', ""))
edit(f"{MAIN}/res/values/strings.xml", ("from Immich", f"from {NAME}"))
edit(f"{MAIN}/res/values/colors.xml", ("#ffffff", "#070709"))
edit(f"{MAIN}/kotlin/app/alextran/immich/widget/configure/RandomConfigure.kt", ("the Immich App", NAME))
edit(f"{MAIN}/res/mipmap-anydpi-v26/ic_launcher.xml",
     ("@drawable/ic_launcher_foreground", "@mipmap/ic_foreground"), ("@drawable/ic_launcher_monochrome", "@mipmap/ic_mono"))
os.remove(f"{MAIN}/res/drawable/ic_launcher_foreground.xml")
os.remove(f"{MAIN}/res/drawable/ic_launcher_monochrome.xml")
edit(f"{MAIN}/res/values-v31/styles.xml", ("#f6f8fe", "#070709"))
edit(f"{MAIN}/res/values-night-v31/styles.xml", ("#000000", "#070709"))
for folder in ("drawable", "drawable-v21", "drawable-night", "drawable-night-v21"):
    edit(f"{MAIN}/res/{folder}/launch_background.xml",
         ('<bitmap android:gravity="fill" android:src="@drawable/background"/>', '<color android:color="#070709"/>'))
L = f"{M}/lib"
edit(f"{L}/main.dart", ("title: 'Immich'", f"title: '{NAME}'"))
edit(f"{L}/services/immich_logger.service.dart", ('"Immich logs', f'"{NAME} logs'))
edit(f"{L}/services/download.service.dart", ("'DCIM/Immich'", f"'DCIM/{NAME}'"))
edit(f"{L}/constants/constants.dart",
     ("https://play.google.com/store/apps/details?id=app.alextran.immich", DOWNLOADS))
# Problems with this app are not Immich's to solve, so those links come to us.
resub(f"{L}/pages/common/splash_screen.page.dart",
      (r"title: 'Immich'", f"title: '{NAME}'"),
      (r"            _ActionLink\(\n              icon: Icons\.chat_bubble_outline,.*?\n            \),\n", ""),
      (r"https://github\.com/immich-app/immich/issues", "https://github.com/SudoAptTeamPurple/SymbioteOS/issues"))
edit(f"{L}/widgets/common/app_bar_dialog/app_bar_dialog.dart", ("https://github.com/immich-app/immich'", HOME + "'"))

# --- Phone colors: Symbiote Colony red on Void. It takes the place of Immich's "red", and is the default.
edit(f"{L}/domain/models/config/theme_config.dart",
     ("@Default(ThemeMode.system)", "@Default(ThemeMode.dark)"), ("@Default(ImmichColorPreset.indigo)", "@Default(ImmichColorPreset.red)"))
resub(f"{L}/theme/color_scheme.dart", (r"  ImmichColorPreset\.red: ImmichTheme\(.*?\n  \),\n", '''  ImmichColorPreset.red: ImmichTheme(
    light: ColorScheme.fromSeed(
      seedColor: const Color(0xFF6E1A1A),
    ).copyWith(primary: const Color(0xFF8A2222), onPrimary: Colors.white),
    dark: ColorScheme.fromSeed(seedColor: const Color(0xFFE24A4A), brightness: Brightness.dark).copyWith(
      primary: const Color(0xFFE86A6A),
      onPrimary: const Color(0xFF1A0909),
      primaryContainer: const Color(0xFF6E1A1A),
      onPrimaryContainer: const Color(0xFFF2A6A6),
      secondaryContainer: const Color(0xFF3A1212),
      onSecondaryContainer: const Color(0xFFF2A6A6),
      surface: const Color(0xFF070709),
      surfaceDim: const Color(0xFF070709),
      surfaceBright: const Color(0xFF2A2A33),
      surfaceContainerLowest: const Color(0xFF070709),
      surfaceContainerLow: const Color(0xFF101014),
      surfaceContainer: const Color(0xFF14141A),
      surfaceContainerHigh: const Color(0xFF1A1A21),
      surfaceContainerHighest: const Color(0xFF2A2A33),
      onSurface: const Color(0xFFF3EFF8),
      onSurfaceVariant: const Color(0xFFA9A3B5),
      outlineVariant: const Color(0xFF2A2A33),
      surfaceTint: Colors.transparent,
    ),
  ),
'''))
edit(f"{L}/theme/theme_data.dart", ('''        color: colorScheme.primary,
        fontFamily: _getFontFamilyFromLocale(locale),
        fontWeight: FontWeight.w600,
        fontSize: 18,''', '''        color: colorScheme.onSurface,
        fontFamily: 'Syne',
        fontWeight: FontWeight.w800,
        fontSize: 18,'''))

# --- Computer: the web app's pages, for the window in desktop/
lib = f"{W}/src/lib"
shutil.rmtree(f"{lib}/assets/fonts/GoogleSans")
shutil.rmtree(f"{lib}/assets/fonts/GoogleSansCode")
for font in ("Inter", "JetBrainsMono", "Syne"):
    shutil.copy(f"{T}/fonts/{font}.ttf", f"{lib}/assets/fonts/{font}.ttf")
edit(f"{W}/src/hooks.server.ts",
     ("GoogleSansCode/GoogleSansCode.ttf", "JetBrainsMono.ttf"), ("GoogleSans/GoogleSans.ttf", "Inter.ttf"),
     ("GoogleSansCode", "Mono"), ("GoogleSans", "Inter"))
resub(f"{W}/src/app.css",
      (r"  @font-face \{\n    font-family: 'GoogleSans';.*?\}\n\n  @font-face \{\n    font-family: 'GoogleSansCode';.*?\}\n",
       "".join(f"""  @font-face {{
    font-family: '{family}';
    src: url('./lib/assets/fonts/{file}.ttf') format('truetype-variations');
    font-weight: {weights};
    font-style: normal;
  }}

""" for family, file, weights in (("Inter", "Inter", "100 900"), ("JetBrains Mono", "JetBrainsMono", "100 800"), ("Syne", "Syne", "400 800"))).rstrip("\n") + "\n"),
      (r"'GoogleSans', sans-serif", "'Inter', sans-serif"), (r"'GoogleSansCode', monospace", "'JetBrains Mono', monospace"))
with open(f"{W}/src/app.css", "a", encoding="utf-8") as f:
    f.write("\n" + open(f"{HERE}/desktop/colony.css", encoding="utf-8").read())
edit(f"{W}/src/app.html",
     ("To use Immich, you", "You"), ("background-color: black", "background-color: #070709"))
stencil = open(f"{HERE}/overlay/logos/immich-logo.svg").read()
resub(f"{W}/src/app.html", (r'(<div id="stencil">\s*)<svg.*?</svg>', lambda m: m[1] + stencil), ("loadspin 8s linear infinite", "none"))
edit(f"{W}/src/routes/+layout.svelte", (" - Immich</title>", f" - {NAME}</title>"))
edit(f"{W}/src/routes/+layout.ts", ("title: 'Immich'", f"title: '{NAME}'"))
edit(f"{lib}/components/layouts/AuthPageLayout.svelte", ('alt="Immich logo"', 'alt=""'))
edit(f"{lib}/components/pages/SharedLinkPage.svelte", ("' - Immich'", f"' - {NAME}'"))
edit(f"{lib}/components/pages/SharedLinkErrorPage.svelte", (" - Immich<", f" - {NAME}<"))
edit(f"{lib}/components/asset-viewer/AssetViewer.svelte", ("#adcbfa", "#E24A4A"))
edit(f"{W}/src/routes/admin/queues/[name]/QueueGraph.svelte", ("#4250af", "#E24A4A"))
resub(f"{W}/static/manifest.json", (r'"name": "Immich"', f'"name": "{NAME}"'), (r'"short_name": "Immich"', f'"short_name": "{NAME}"'))
# Immich's logo sits in a library that is installed later, so the build swaps the picture files there.
edit(f"{W}/vite.config.ts", ("const cspManifest = (): Plugin", f'''const ourLogos = (): Plugin => ({{
  name: 'symbiote:logos',
  enforce: 'pre',
  load(id) {{
    const logo = /@immich\\/ui\\/dist\\/assets\\/(immich-logo[\\w-]*\\.svg)/.exec(id);
    if (logo) {{
      const svg = readFileSync(path.join({json.dumps(os.path.abspath(HERE + "/overlay/logos"))}, logo[1]), 'utf8');
      return `export default ${{JSON.stringify('data:image/svg+xml,' + encodeURIComponent(svg))}}`;
    }}
  }},
}});

const cspManifest = (): Plugin'''), ("  plugins: [\n", "  plugins: [\n    ourLogos(),\n"))
print(f"brand.py: {NAME} from Immich {ENV['VERSION']}")
