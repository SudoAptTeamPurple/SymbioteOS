---
type: reference
created: 2026-12-17
tags: [apps, build, release]
---

# SymbioteOS apps

Source for the SymbioteOS desktop apps, the Toxin phone apps and the install scripts. Personal details are removed from this copy: home folders read `/home/user`, the admin desktop is "the desktop", and the content calendar is called **Small Business Vault**. Change paths in each app's settings after you install it.

## Downloads

**No release is published yet** (checked 2026-12-23), so install from a clone, for example `bash symbiote-browser/install.sh --full`. Once files are on the [Releases page](https://github.com/SudoAptTeamPurple/SymbioteOS/releases), this installs one part (RHEL, Debian or Ubuntu; the Hyprland rice needs Debian 13):

```sh
curl -fLO https://github.com/SudoAptTeamPurple/SymbioteOS/releases/latest/download/symbiote-install.sh
bash symbiote-install.sh browser          # or: media-server, rice, apps, wallpapers, toxin, list
bash symbiote-install.sh rice -- --deps   # first rice install: also installs Hyprland and its tools
```

The script checks every download against `SHA256SUMS` before it runs anything.

## Apps and build notes

| App | Folder | Kind | Build | Install |
|---|---|---|---|---|
| **Desktop package: Code, Notes, Mail and Calendar** | `desktop/` | Linux apps (Electron), RPM for RHEL 10 | `npm ci && npm run rpm` | `sudo dnf install ./symbiote-apps-*.rpm` |
| Symbiote Notes | `symbiote-notes/` | in the desktop package; also a Claude desktop app (HTML) | no build step; `apps/*.html` are copies of the built tabs below | Desktop package, or publish the folder as a Claude artifact, then **Install as app** |
| Symbiote Notes (Writing) | `symbiote-notes-writing/` | Claude desktop app (HTML) | `python3 writing-apps/build.py` writes `apps/*.html` | as above |
| Vault apps (Journal, Protocol Runner, Network Phases, Clipper, Mail Routing, Project Tracker, Workspace) | `vault-apps/` | HTML tabs | `python3 build.py` (sources in `src/`) | Tabs in Notes' Apps panel |
| Symbiote Mail & Calendar | `content-calendar-mail/` | in the desktop package; also a Claude desktop app + `bridge_helper.py` | none | desktop package, or as Notes; needs Proton Mail Bridge (see its README) |
| Symbiote Code | `symbiote-code/` | in the desktop package; also an HTML tab | `bash build/build.sh` rebuilds the Monaco and xterm bundles (needs Node + esbuild) | Desktop package, or the Code tab in Notes |
| Symbiote Drive | `proton-drive/` | HTML tab | `python3 src/build.py` → `drive.html` | Drive tab in Notes; needs the `proton-drive` CLI |
| Docs & Sheets | `docs-sheets/` | HTML tab | `python3 src/build.py` → `docs.html` | Docs tab in Notes |
| Symbiote Reader | `ebook-reader/` | HTML tab | `python3 src/build.py` → `src/out/` | Reader tab in Notes; Piper voices download on first use |
| Symbiote Tube | `symbiote-tube/` | YouTube without an account, desktop app (Electron) | `npm ci && npm run rpm` | `sudo dnf install` the RPM |
| Symbiote Files | `symbiote-files/` | Desktop app (GNOME Files with our changes, GPL-3.0) + Android app (native) | `cd desktop && bash build.sh` on RHEL 10; then `cd android && SYMBIOTE_KS_PASS=… KS=… bash build.sh` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Theme | `symbiote-theme/` | Look for the whole GNOME desktop (RHEL 10, GNOME 49) | `bash build.sh` | `sudo dnf install` the RPM, then `symbiote-theme apply` |
| Remora Launcher | `symbiote-launcher/` | Android home screen app (native) | `SYMBIOTE_KS_PASS=… bash build.sh` | Sideload the APK, then pick Remora as the home app |
| Toxin Notes | `toxin-notes/` | Claude app + Android APKs | APKs: `cd android && TOXIN_KS_PASS=… bash build-all.sh <code> <name>`; icon pack: `iconpack/build.sh` | Sideload the APKs on the phone |
| Symbiote Orbweaver | `symbiote-browser/` | Firefox ESR profile + launcher | `python3 notes-tab/build.py` for the Notes tab | `bash install.sh --full` |
| Symbiote Orbweaver for Android | `symbiote-browser-android/` | Android app (native, on Firefox's engine GeckoView) | `KS=… SYMBIOTE_KS_PASS=… gradle assembleRelease` | Sideload the APK |
| Media server | `media-server/` | Jellyfin + Immich (Podman on RHEL, Docker on Debian) | none | `bash setup.sh` |
| Orchid Hyprland rice | `hyprland-rice/` | Hyprland, Waybar, fuzzel, kitty, GTK | none (wallpapers ship in the release) | `bash install.sh --deps` |
| App icons | `icons/` | PNG | none | used by the desktop entries |

### Tests

Each app's `test/` folder holds its checks. Shell tests run as is (`bash media-server/test/run-test.sh`, `bash symbiote-browser/test/run-test.sh`). The browser-based tests use Playwright: serve the app folder on a local port and run `node test/<name>.js`.

### Android signing

The Toxin build scripts read the keystore password from `TOXIN_KS_PASS`. The keystore itself (`toxin.keystore`) is never committed. If none exists, the script makes a new one, and APKs signed with a new key can't update ones signed with the old key.

## Making a release

```sh
tools/make-release.sh dist --wallpapers ~/Pictures/SymbioteOS --apks toxin-notes/android/out/apks
```

That writes one `.tar.gz` per app, `symbiote-hyprland.tar.gz`, `symbioteos-wallpapers.zip`, `toxin-apks.zip`, `symbiote-install.sh` and `SHA256SUMS` into `dist/` (ignored by Git). Upload them to a new GitHub release.

## Change log

- 2026-12-17: app source, build notes, install script and first release (`apps-2026.12.17`) added. Personal names, paths, links and the brand name scrubbed; content calendar renamed Small Business Vault. Toxin APKs rebuilt as 2.3.1 from the scrubbed source with the same signing key.
- 2026-12-18: SymbioteOS Launcher 0.1 added (`symbiote-launcher/`): a Linux-desktop style Android home screen in the Orchid look. Prototype, not yet run on a phone.
- 2026-12-24: `desktop/` added: one RPM with Code, Notes, Mail and Calendar for the app menu. Code and Notes gained RHEL AI and GitHub, Code opens Notes beside the editor, the calendar holds one SymbioteOS calendar with .ics import, and all four follow the brand kit.
- 2026-12-24: Symbiote Files 1.0.0 added (`symbiote-files/`): a file manager for RHEL and Android that asks before anything crosses between vaults. Not yet run on a phone or on the computer.
- 2026-12-24: Symbiote Tube 1.0.0 added (`symbiote-tube/`): YouTube on the desktop without a Google account. Not yet run on the computer.
- 2026-12-24: Symbiote Files 2.0.0: the desktop app is now built from the source of GNOME Files, with the vaults added, and the phone app makes and opens archives. Not yet run on a phone or on the computer.
- 2026-12-24: Symbiote Orbweaver for Android 1.0.1 added (`symbiote-browser-android/`): the two phone vaults with separate sign-ins, and private tabs, on Firefox's engine. It needs a new build for each Firefox release. Not yet run on a phone.
- 2026-12-24: Symbiote Browser is now called **Symbiote Orbweaver**, on the desktop (1.2.1) and on Android. The folders, the `symbiote-browser` command, the Android app id and the browsing profile keep their names, so an update keeps bookmarks, sign-ins and settings.
