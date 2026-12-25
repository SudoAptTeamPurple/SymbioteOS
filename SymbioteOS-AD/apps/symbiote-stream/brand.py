#!/usr/bin/env python3
"""Turns a fresh NewPipe source tree into Symbiote Lamprey: name, colors, fonts, links, build files.

Run by get-source.sh. Every edit checks that its text is there, so a NewPipe update that moves
something stops here instead of building half a rebrand."""
import colorsys, glob, re, sys

NAME, APP_ID, CODE, VERSION = "Symbiote Lamprey", "os.symbiote.stream", 201, "2.0.1"
HOME = "https://github.com/SudoAptTeamPurple/SymbioteOS/tree/main/SymbioteOS-AD/apps/symbiote-stream"
T = sys.argv[1].rstrip("/")
RES, JAVA = f"{T}/app/src/main/res", f"{T}/app/src/main/java/org/schabi/newpipe"
SHARED = f"{T}/shared/src/commonMain"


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


# --- Build: our id and version, libraries from source, Android only, signing key from outside
edit(f"{T}/buildSrc/src/main/kotlin/ProjectConfig.kt",
     ("NEWPIPE_VERSION_CODE = 1017", f"NEWPIPE_VERSION_CODE = {CODE}"),
     ('NEWPIPE_VERSION_NAME = "0.29.3"', f'NEWPIPE_VERSION_NAME = "{VERSION}"'),
     ("NEWPIPE_VERSION_SDK_MIN = 23", "NEWPIPE_VERSION_SDK_MIN = 26"))
edit(f"{T}/app/build.gradle.kts",
     ("applicationId = NEWPIPE_APPLICATION_ID_OLD", f'applicationId = "{APP_ID}"'),
     ('resValue("string", "app_name", "NewPipe")', f'resValue("string", "app_name", "{NAME}")'),
     ('"NewPipe Debug"', f'"{NAME} Debug"'),
     ("    buildTypes {\n", '''    // The signing key stays outside the repo: KS is its path, SYMBIOTE_KS_PASS its password.
    val key = System.getenv("KS")
    if (key != null) signingConfigs.create("symbiote") {
        storeFile = file(key)
        storePassword = System.getenv("SYMBIOTE_KS_PASS")
        keyAlias = "symbiote"
        keyPassword = storePassword
    }

    buildTypes {
'''),
     ("            isMinifyEnabled = true\n",
      '            signingConfig = signingConfigs.findByName("symbiote")\n            isMinifyEnabled = true\n'))
resub(f"{T}/settings.gradle.kts",
      (r' *maven\(url = "https://jitpack.io"\)\n *maven\(url = "https://repo.clojars.org"\)\n', ""),
      (r'include\(":desktopApp"\)\n(include\("shared"\)\n).*', r'''\1
// The libraries NewPipe takes from jitpack.io, compiled here from their own source instead.
listOf("nanojson", "extractor", "filepicker", "groupie", "groupie-viewbinding", "bridge").forEach { include(":libs:$it") }
'''))
with open(f"{T}/build.gradle.kts", "a", encoding="utf-8") as f:
    f.write("\nallprojects {\n    configurations.configureEach {\n        resolutionStrategy.dependencySubstitution {\n")
    for module, lib in (("TeamNewPipe:NewPipeExtractor", "extractor"), ("TeamNewPipe:nanojson", "nanojson"),
                        ("TeamNewPipe:NoNonsense-FilePicker", "filepicker"), ("lisawray.groupie:groupie", "groupie"),
                        ("lisawray.groupie:groupie-viewbinding", "groupie-viewbinding"), ("livefront:bridge", "bridge")):
        f.write(f'            substitute(module("com.github.{module}")).using(project(":libs:{lib}"))\n')
    f.write("        }\n    }\n}\n")
resub(f"{T}/shared/build.gradle.kts",
      (r"    listOf\(\n        iosArm64\(\).*?(?=    jvm\(\)\n)", ""),
      ("src/iosMain/resources/aboutlibraries.json", "build/aboutlibraries.json"),
      (' *variant = "metadataIosMain"\n', ""),
      ('APP_NAME = "NewPipe"', f'APP_NAME = "{NAME}"'))

# --- Words, in every language. Lines about the NewPipe project itself keep its name.
ABOUT_NEWPIPE = {"import_settings_vulnerable_format", "donation_encouragement", "website_encouragement", "faq_description"}
OURS = {  # English only: the translations say something that is not true of this app
    "privacy_policy_title": "Privacy",
    "privacy_policy_encouragement": f"{NAME} has no server and collects nothing. Your history, lists and settings stay on this phone. "
                                    "The sites you open see your address, as they do in a browser.",
    "start_accept_privacy_policy": "This opens a public page on GitHub. Nothing is sent by itself. "
                                   "A report you paste there can be read by anyone, so check it first.",
    "website_title": "Built on NewPipe",
    "website_encouragement": f"{NAME} is NewPipe 0.29.3 by Team NewPipe and its contributors, with our name and look. "
                             "They do not make or support this version. Visit their website.",
    "donation_title": "Donate to NewPipe",
    "contribution_encouragement": f"The source of {NAME}, and what differs from NewPipe.",
    "contribution_title": "Source code",
}


def words(path, base):
    text = open(path, encoding="utf-8").read()

    def one(m):
        head, key, body, tail = m.groups()
        if key in OURS:
            return f"{head}{OURS[key]}{tail}" if base else ""
        return m[0] if key in ABOUT_NEWPIPE else head + body.replace("NewPipe", NAME) + tail

    text = re.sub(r'( *<string name="([^"]+)"[^>]*>)(.*?)(</string>\n?)', one, text, flags=re.S)
    open(path, "w", encoding="utf-8").write(text)


for folder in (RES, f"{SHARED}/composeResources"):
    for path in glob.glob(f"{folder}/values*/strings.xml"):
        words(path, "/values/" in path)
edit(f"{RES}/values/donottranslate.xml",
     ("https://github.com/TeamNewPipe/NewPipe<", HOME + "<"),
     ("https://newpipe.net/legal/privacy/", HOME + "#privacy"))
edit(f"{SHARED}/kotlin/net/newpipe/app/Constants.kt",
     ("https://github.com/TeamNewPipe/NewPipe", HOME), ("https://newpipe.net/legal/privacy/", HOME + "#privacy"))
edit(f"{JAVA}/settings/tabs/Tab.java", ('return "NewPipe"', f'return "{NAME}"'))
edit(f"{JAVA}/fragments/BlankFragment.java", ('setTitle("NewPipe")', f'setTitle("{NAME}")'))
edit(f"{JAVA}/settings/NewPipeSettings.java", ('new File(dir, "NewPipe")', f'new File(dir, "{NAME}")'))
edit(f"{JAVA}/settings/BackupRestoreSettingsFragment.java", ('"NewPipeData-"', '"SymbioteLampreyData-"'))

# --- Behaviour: reports never go to NewPipe's team, no backup to a cloud account, no campaign dialog
resub(f"{JAVA}/error/ErrorActivity.kt",
      (r'binding\.errorReportEmailButton\.setOnClickListener \{ _ ->\n.*?\n        \}',
       "binding.errorReportEmailButton.visibility = android.view.View.GONE"),
      (r'if \(action == "EMAIL"\) \{.*?\} else if \(action == "GITHUB"\)', 'if (action == "GITHUB")'),
      (r' *private const val ERROR_EMAIL_ADDRESS[^\n]*\n', ""),
      (r"https://github.com/TeamNewPipe/NewPipe/issues", "https://github.com/SudoAptTeamPurple/SymbioteOS/issues"))
edit(f"{T}/app/src/main/AndroidManifest.xml", ('allowBackup="true"', 'allowBackup="false"'))
edit(f"{JAVA}/MainActivity.java", ("            showKeepAndroidDialog();\n", ""), ('''        drawerLayoutBinding.navigation.getMenu()
                .add(R.id.menu_options_about_group, ITEM_ID_DONATION, ORDER,
                        R.string.donation_title)
                .setIcon(R.drawable.volunteer_activism_ic);
''', ""))

# --- Colors: Void backgrounds and the Symbiote OS purple, the same for every site
edit(f"{RES}/values/settings_keys.xml",
     ('"default_theme_value">@string/auto_device_theme_key', '"default_theme_value">@string/dark_theme_key'))
edit(f"{SHARED}/kotlin/net/newpipe/app/preferences/AppearancePreference.kt",
     ("DEFAULT_THEME = THEME_AUTO_DEVICE", "DEFAULT_THEME = THEME_DARK"))
resub(f"{RES}/values/colors_services.xml",
      (r'(name="light_\w+_primary_color">)#\w+', r"\g<1>#7A3FE0"), (r'(name="dark_\w+_primary_color">)#\w+', r"\g<1>#5B2BA3"),
      (r'(name="dark_\w+_accent_color">)#\w+', r"\g<1>#CDAEFF"))
colors = {
    "ic_launcher_background": "070709", "light_background_color": "F6F2FB", "light_dialog_background_color": "FFFFFF",
    "light_settings_accent_color": "7A3FE0", "light_card_item_background_color": "FFFFFF",
    "dark_background_color": "070709", "dark_dialog_background_color": "1A1A21", "dark_settings_accent_color": "CDAEFF",
    "dark_card_item_background_color": "101014", "dark_card_item_contrast_color": "1A1A21",
    "dark_license_background_color": "1A1A21", "video_left_to_load_color": "9D5CFF", "video_already_load_color": "5B2BA3",
}
resub(f"{RES}/values/colors.xml", *((rf'(name="{k}">)[^<]+', rf"\g<1>#{v}") for k, v in colors.items()))
edit(f"{RES}/mipmap-anydpi-v26/ic_launcher.xml",
     ('<monochrome android:drawable="@mipmap/ic_launcher_foreground"', '<monochrome android:drawable="@mipmap/ic_mono"'))
PLAY = ("M20,18H80A10,10 0 0 1 90,28V60A10,10 0 0 1 80,70H20A10,10 0 0 1 10,60V28A10,10 0 0 1 20,18Z"
        "M42,31V57L64,44ZM18,78H82V85H18Z")
resub(f"{RES}/drawable/splash_foreground.xml",
      (r'android:pathData="[^"]*"', f'android:pathData="{PLAY}"\n        android:fillType="evenOdd"'))
resub(f"{SHARED}/composeResources/drawable/ic_foreground.xml",
      (r'(viewport\w+=)"\d+"', r'\1"150"'), (r"<path.*?/>", f'''<group android:translateX="25" android:translateY="23">
        <path android:pathData="{PLAY}" android:fillColor="#ffffff" android:fillType="evenOdd"/>
    </group>'''))
for path in glob.glob(f"{RES}/drawable*/splash_background.xml"):
    resub(path, (r"@color/\w+", "@color/ic_launcher_background"))
resub(f"{SHARED}/kotlin/net/newpipe/app/theme/ServiceTheme.kt",
      (r"(LightScheme = lightColorScheme\(\n    primaryContainer = Color\()\w+", r"\g<1>0xFF7A3FE0"),
      (r"(DarkScheme = darkColorScheme\(\n    primaryContainer = Color\()\w+", r"\g<1>0xFF5B2BA3"))
dark = {"primaryDark": "CDAEFF", "primaryContainerDark": "5B2BA3", "backgroundDark": "070709", "surfaceDark": "070709",
        "surfaceDimDark": "070709", "surfaceContainerLowestDark": "070709", "surfaceContainerLowDark": "101014",
        "surfaceContainerDark": "14141A", "surfaceContainerHighDark": "1A1A21", "surfaceContainerHighestDark": "2A2A33",
        "onSurfaceDark": "F3EFF8", "onBackgroundDark": "F3EFF8", "onSurfaceVariantDark": "A9A3B5"}


def purple(m):  # NewPipe's red family, turned to purple at the same lightness
    name, value = m[1], m[2]
    if "rror" in name:
        return m[0]
    if name == "logoBackground":
        value = "5B2BA3"
    elif name in dark:
        value = dark[name]
    else:
        h, l, s = colorsys.rgb_to_hls(*(int(value[i:i + 2], 16) / 255 for i in (0, 2, 4)))
        value = "".join(f"{round(c * 255):02X}" for c in colorsys.hls_to_rgb(265 / 360, l, s))
    return f"val {name} = Color(0xFF{value})"


resub(f"{SHARED}/kotlin/net/newpipe/app/theme/Color.kt", (r"val (\w+) = Color\(0xFF(\w{6})\)", purple))

# --- Fonts: Inter for text, Syne for titles
edit(f"{RES}/values/styles.xml", ('''    <style name="Base.V21" parent="Theme.AppCompat.DayNight.NoActionBar">
''', '''    <style name="SymbioteTitle" parent="TextAppearance.Widget.AppCompat.Toolbar.Title">
        <item name="android:fontFamily">@font/syne</item>
        <item name="fontFamily">@font/syne</item>
        <item name="android:textStyle">bold</item>
    </style>
    <style name="Base.V21" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="android:fontFamily">@font/inter</item>
        <item name="fontFamily">@font/inter</item>
'''))
# Questions and lists in the dark themes: our dark surface, and marks light enough to see on it.
edit(f"{RES}/values/styles.xml",
     ('    <style name="Base.V21.DarkTheme" parent="Base">\n', '''    <style name="Base.V21.DarkTheme" parent="Base">
        <item name="colorBackgroundFloating">@color/dark_dialog_background_color</item>
        <item name="colorControlActivated">?attr/colorAccent</item>
'''))
edit(f"{RES}/layout/toolbar_layout.xml",
     ('android:theme="@style/ToolbarTheme">', 'android:theme="@style/ToolbarTheme"\n        app:titleTextAppearance="@style/SymbioteTitle">'))
edit(f"{RES}/layout/drawer_header.xml",
     ('android:text="@string/app_name"', 'android:fontFamily="@font/syne"\n                android:text="@string/app_name"'))
edit(f"{SHARED}/kotlin/net/newpipe/app/theme/Theme.kt",
     ("import androidx.compose.material3.ColorScheme\n", "import androidx.compose.material3.ColorScheme\nimport androidx.compose.material3.Typography\n"),
     ("import androidx.compose.ui.platform.LocalInspectionMode\n", '''import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.text.font.FontFamily
import newpipe.shared.generated.resources.Res
import newpipe.shared.generated.resources.inter
import newpipe.shared.generated.resources.syne
import org.jetbrains.compose.resources.Font
'''),
     ("    MaterialExpressiveTheme(\n        colorScheme = colorScheme,\n", '''    val text = FontFamily(Font(Res.font.inter))
    val title = FontFamily(Font(Res.font.syne))
    val base = Typography()
    MaterialExpressiveTheme(
        colorScheme = colorScheme,
        typography = Typography(
            headlineLarge = base.headlineLarge.copy(fontFamily = title),
            headlineMedium = base.headlineMedium.copy(fontFamily = title),
            headlineSmall = base.headlineSmall.copy(fontFamily = title),
            titleLarge = base.titleLarge.copy(fontFamily = title),
            titleMedium = base.titleMedium.copy(fontFamily = text),
            titleSmall = base.titleSmall.copy(fontFamily = text),
            bodyLarge = base.bodyLarge.copy(fontFamily = text),
            bodyMedium = base.bodyMedium.copy(fontFamily = text),
            bodySmall = base.bodySmall.copy(fontFamily = text),
            labelLarge = base.labelLarge.copy(fontFamily = text),
            labelMedium = base.labelMedium.copy(fontFamily = text),
            labelSmall = base.labelSmall.copy(fontFamily = text)
        ),
'''))
# --- Sending downloads to Jellyfin: our code is in overlay/, these are the places that call it
GIGA = f"{T}/app/src/main/java/us/shandian/giga"
edit(f"{T}/app/src/main/AndroidManifest.xml",
     ('        android:label="@string/app_name"\n        android:logo=',
      '        android:label="@string/app_name"\n        android:networkSecurityConfig="@xml/network_security_config"\n        android:logo='))
edit(f"{RES}/menu/mission.xml",
     ('    <item\n        android:id="@+id/menu_item_share"',
      '    <item\n        android:id="@+id/send_to_jellyfin"\n        android:title="@string/jellyfin_send" />\n\n'
      '    <item\n        android:id="@+id/menu_item_share"'))
edit(f"{RES}/menu/download_menu.xml",
     ("</menu>", '\n    <item\n        android:id="@+id/jellyfin_settings"\n        android:title="@string/jellyfin"\n'
                 '        app:showAsAction="never" />\n</menu>'))
edit(f"{GIGA}/ui/adapter/MissionAdapter.java",
     ("        if (id == R.id.menu_item_share) {\n",
      "        if (id == R.id.send_to_jellyfin) {\n            SendToJellyfin.send(mContext, h.item.mission);\n"
      "            return true;\n        } else if (id == R.id.menu_item_share) {\n"),
     ("        MenuItem open;\n", "        MenuItem open;\n        MenuItem jellyfin;\n"),
     ("            open = menu.findItem(R.id.menu_item_share);\n",
      "            open = menu.findItem(R.id.menu_item_share);\n            jellyfin = menu.findItem(R.id.send_to_jellyfin);\n"),
     ("            open.setVisible(false);\n", "            open.setVisible(false);\n            jellyfin.setVisible(false);\n"),
     ("                open.setVisible(true);\n", "                open.setVisible(true);\n                jellyfin.setVisible(true);\n"),
     ("import us.shandian.giga.get.DownloadMission;\n",
      "import os.symbiote.stream.SendToJellyfin;\nimport us.shandian.giga.get.DownloadMission;\n"))
edit(f"{GIGA}/ui/fragment/MissionsFragment.java",
     ("        } else if (itemId == R.id.start_downloads) {\n",
      "        } else if (itemId == R.id.jellyfin_settings) {\n            os.symbiote.stream.SendToJellyfin.settings(mContext);\n"
      "            return true;\n        } else if (itemId == R.id.start_downloads) {\n"))
edit(f"{GIGA}/service/DownloadManagerService.java",
     ("                mManager.setFinished(mission);\n",
      "                mManager.setFinished(mission);\n                os.symbiote.stream.SendToJellyfin.finished(this, mission);\n"))
print(f"{NAME} {VERSION} ({CODE}) ready in {T}")
