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
| **Desktop package: Genome (code), Hypha (notes), Synapse (mail) and Circadian (calendar)** | `desktop/` | Linux apps (Electron), RPM for RHEL 10 | `npm ci && npm run rpm` | `sudo dnf install ./symbiote-apps-*.rpm` |
| Symbiote Mycelium | `symbiote-mycelium/` | Desktop app (Electron, RPM for RHEL 10) and Android app: notes, boards, daily brief, calendar, scheduler, to-do, reminders | `npm ci && npm run rpm`; APK: `bash android/build.sh` (see its README) | `sudo dnf install ./symbiote-mycelium-*.rpm`; sideload the APK |
| Symbiote Hypha | `symbiote-notes/` | in the desktop package; also a Claude desktop app (HTML) | no build step; `apps/*.html` are copies of the built tabs below | Desktop package, or publish the folder as a Claude artifact, then **Install as app** |
| Symbiote Hypha (Writing) | `symbiote-notes-writing/` | Claude desktop app (HTML) | `python3 writing-apps/build.py` writes `apps/*.html` | as above |
| Vault apps (Journal, Protocol Runner, Network Phases, Clipper, Mail Routing, Project Tracker, Workspace) | `vault-apps/` | HTML tabs | `python3 build.py` (sources in `src/`) | Tabs in Hypha's Apps panel |
| Symbiote Synapse & Circadian | `content-calendar-mail/` | in the desktop package; also a Claude desktop app + `bridge_helper.py` | none | desktop package, or as Hypha; needs Proton Mail Bridge (see its README) |
| Symbiote Genome | `symbiote-code/` | in the desktop package; also an HTML tab | `bash build/build.sh` rebuilds the Monaco and xterm bundles (needs Node + esbuild) | Desktop package, or the Genome tab in Hypha |
| Symbiote Drive | `proton-drive/` | HTML tab | `python3 src/build.py` → `drive.html` | Drive tab in Hypha; needs the `proton-drive` CLI |
| Docs & Sheets | `docs-sheets/` | HTML tab | `python3 src/build.py` → `docs.html` | Docs tab in Hypha |
| Symbiote Reader | `ebook-reader/` | HTML tab | `python3 src/build.py` → `src/out/` | Reader tab in Hypha; Piper voices download on first use |
| Symbiote Stylet | `symbiote-stylet/` | YouTube without an account, desktop app (Electron) | `npm ci && npm run rpm` | `sudo dnf install` the RPM |
| Symbiote StoryDeck | `symbiote-storydeck/` | Desktop app (Electron, RPM for RHEL 10): story card spreads, a chat with Claude about them, kept as notes in a folder you pick | `npm ci && npm run rpm` | `sudo dnf install` the RPM, then pick a folder in the app |
| Symbiote Synapse for Android | `symbiote-mail/` | Android app (native), one app with two tabs | `npm ci && SYMBIOTE_KS_PASS=… KS=… ./build.sh` | Sideload the APK; Proton mail needs Bridge on the computer and Tailscale (see its README) |
| Symbiote Rhizome | `symbiote-files/` | Desktop app (GNOME Files with our changes, GPL-3.0) + Android app (native) | `cd desktop && bash build.sh` on RHEL 10; then `cd android && SYMBIOTE_KS_PASS=… KS=… bash build.sh` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Lamprey | `symbiote-stream/` | Android app (NewPipe's source with our changes), GPL-3.0-or-later, and a Python receiver for Jellyfin | `bash get-source.sh`, then `cd build-tree && KS=… SYMBIOTE_KS_PASS=… sh gradlew :app:assembleRelease -x lintVitalRelease` | Sideload the APK; `python3 receiver/symbiote-lamprey-receiver.py install` on the computer |
| Symbiote Siphon | `symbiote-siphon/` | Jellyfin app for desktop and Android (Fladder's source with our changes), GPL-3.0 | `bash get-source.sh`; RPM: `bash desktop/build.sh` on RHEL 10; APK: `KS=… SYMBIOTE_KS_PASS=… bash build-android.sh` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Ocelli | `symbiote-ocelli/` | Photos for your own Immich server: desktop app (Electron) + Android app with backup, both Immich's own with our changes, AGPL-3.0 | `bash get-source.sh`, then `cd desktop && npm ci && npm run pages && npm run rpm`; then `KS=… SYMBIOTE_KS_PASS=… bash android/build.sh` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Cuttlefish | `symbiote-theme/` | Look for the whole GNOME desktop (RHEL 10, GNOME 49) | `bash build.sh` | `sudo dnf install` the RPM, then `symbiote-cuttlefish apply` |
| Symbiote Cuttlefish Orange | `symbiote-theme-orange/` | The same look in the Work/Personal orange, for a second account | `bash build.sh <purple .rpm>` | `sudo dnf install` the RPM, then `symbiote-cuttlefish-orange apply` in that account |
| Symbiote Leafcutter | `symbiote-sorter/` | Desktop app (Electron) + Android app (native) | `cd desktop && npm ci && npm run rpm`; then `cd android && SYMBIOTE_KS_PASS=… KS=… bash build.sh` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Folium | `symbiote-office/` | Desktop app (Electron) + Android app | `npm ci && npm run rpm`; then `SYMBIOTE_KS_PASS=… KS=… npm run apk` | `sudo dnf install` the RPM; sideload the APK |
| Symbiote Cicada (clock), Helix (calculator), Cochlea (recorder), Retina (camera), Palps (keyboard) | `symbiote-phone/` | Android apps (native) | `SYMBIOTE_KS=… SYMBIOTE_KS_PASS=… bash build.sh clock`, or `calculator`, `recorder`, `camera`, `keyboard` | Sideload the APKs |
| Remora Launcher | `symbiote-launcher/` | Android home screen app (native) | `SYMBIOTE_KS_PASS=… bash build.sh` | Sideload the APK, then pick Remora as the home app |
| Toxin Notes | `toxin-notes/` | Claude app + Android APKs | APKs: `cd android && TOXIN_KS_PASS=… bash build-all.sh <code> <name>`; icon pack: `iconpack/build.sh` | Sideload the APKs on the phone |
| Symbiote Orbweaver | `symbiote-browser/` | Firefox ESR profile + launcher | `python3 notes-tab/build.py` for the Notes tab | `bash install.sh --full` |
| Symbiote Orbweaver for Android | `symbiote-browser-android/` | Android app (native, on Firefox's engine GeckoView) | `KS=… SYMBIOTE_KS_PASS=… gradle assembleRelease` | Sideload the APK |
| Media server | `media-server/` | Jellyfin + Immich (Podman on RHEL, Docker on Debian) | none | `bash setup.sh` |
| Orchid Hyprland rice | `hyprland-rice/` | Hyprland, Waybar, fuzzel, kitty, GTK | none (wallpapers ship in the release) | `bash install.sh --deps` |
| App icons | `icons/` | PNG | none | used by the desktop entries |

### Names

The apps got names from biology on 2026-12-24. Folders, app ids, commands and settings keep the first names, so installed apps update in place and keep their data.

| First name | Name | Why |
|---|---|---|
| Files | Symbiote Rhizome | Underground stem that branches everywhere |
| Sorter | Symbiote Leafcutter | Ants that carry each piece to its place |
| Office | Symbiote Folium | Latin for leaf, like a page |
| Stream | Symbiote Lamprey | A parasite that lives in streams |
| Mail; on the phone, Mail and Calendar | Symbiote Synapse | Passes messages between nerve cells |
| Calendar (desktop) | Symbiote Circadian | The body's daily rhythm |
| Code | Symbiote Genome | The code of life |
| Notes in the desktop package | Symbiote Hypha | One thread of a mycelium |
| Keyboard | Symbiote Palps | The feelers near an insect's mouth |
| Clock | Symbiote Cicada | Emerges right on schedule |
| Calculator | Symbiote Helix | The spiral shape of DNA |
| Recorder | Symbiote Cochlea | The part of the ear that hears |
| Camera | Symbiote Retina | Where the eye forms its picture |
| Theme | Symbiote Cuttlefish | Changes its skin to match |
| Browser | Symbiote Orbweaver | A spider that builds round webs |
| Tube | Symbiote Stylet | The thin feeding tube of some insects and parasites |

Symbiote Stylet also has a new folder, package and command. Its RPM replaces `symbiote-tube`, and the app moves the old data over.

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
- 2026-12-24: Symbiote Sorter 1.0.0 added (`symbiote-sorter/`): sorts files by rules, one vault at a time, on RHEL and Android. Not yet run on a phone or on the computer.
- 2026-12-24: `desktop/` added: one RPM with Code, Notes, Mail and Calendar for the app menu. Code and Notes gained RHEL AI and GitHub, Code opens Notes beside the editor, the calendar holds one SymbioteOS calendar with .ics import, and all four follow the brand kit.
- 2026-12-24: `symbiote-mycelium/` added: Symbiote Mycelium, a standalone notes app (first called Symbiote Notes) for RHEL and Android with a daily brief, calendar, scheduler, to-do and reminders.
- 2026-12-24: Symbiote Files 1.0.0 added (`symbiote-files/`): a file manager for RHEL and Android that asks before anything crosses between vaults. Not yet run on a phone or on the computer.
- 2026-12-24: Symbiote Tube 1.0.0 added: YouTube on the desktop without a Google account. Not yet run on the computer.
- 2026-12-24: Symbiote Mail and Calendar for Android 1.0.0 added (`symbiote-mail/`): one phone app for mail (Proton through Bridge over Tailscale, or any IMAP account) and a calendar with reminders and .ics files. Not yet run on a real phone or with a real account.
- 2026-12-24: Symbiote Files 2.0.0: the desktop app is now built from the source of GNOME Files, with the vaults added, and the phone app makes and opens archives. Not yet run on a phone or on the computer.
- 2026-12-24: Symbiote Office 1.0.0 added (`symbiote-office/`): one suite for .docx, Markdown, text, HTML, .xlsx, .csv and PDF on RHEL and Android. Meant to replace `docs-sheets/`. Not yet run on a phone or on the computer.
- 2026-12-24: Symbiote Stream 2.0.0 added (`symbiote-stream/`): NewPipe's own app with our name and look, for YouTube, PeerTube, SoundCloud, Bandcamp and media.ccc.de without an account. It can send downloads to Jellyfin over Tailscale. Not yet run on a phone.
- 2026-12-24: fourteen apps renamed after biology (see **Names**). New versions with only the names changed: Rhizome 2.0.1, Leafcutter 1.0.1, Folium 1.0.1, Lamprey 2.0.1, Synapse for Android 1.0.1, Cuttlefish 1.0.1, the desktop package 1.0.1, Palps 0.3.1, Cicada, Helix, Cochlea and Retina 0.2.1.
- 2026-12-24: Symbiote Tube renamed to Symbiote Stylet, 1.1.0 (`symbiote-stylet/`).
- 2026-12-24: Symbiote Orbweaver for Android 1.0.1 added (`symbiote-browser-android/`): the two phone vaults with separate sign-ins, and private tabs, on Firefox's engine. It needs a new build for each Firefox release. Not yet run on a phone.
- 2026-12-24: Symbiote Browser is now called **Symbiote Orbweaver**, on the desktop (1.2.1) and on Android. The folders, the `symbiote-browser` command, the Android app id and the browsing profile keep their names, so an update keeps bookmarks, sign-ins and settings.
- 2026-12-24: Symbiote Cuttlefish Orange 1.0.0 added (`symbiote-theme-orange/`): the GNOME look in orange, so two accounts on one computer can each have their own color. Not yet run on the computer.
- 2026-12-25: Symbiote Siphon 1.0.0 added (`symbiote-siphon/`): a Jellyfin app for RHEL and Android in the Colony look, built from Fladder's source. Named after the siphonophore, a colony of small animals that lives as one. Not yet run on a phone or on the computer.
- 2026-12-25: Symbiote Ocelli 4.0.1 added (`symbiote-ocelli/`): Immich's own phone and web apps with our name and look, for RHEL and Android, with one fix in the phone backup. Not yet run on a real phone or on the computer.
- 2026-12-24: Symbiote StoryDeck 1.0.0 for the desktop added (`symbiote-storydeck/`): the deck, spreads and notes of the phone app, saved in one folder per account. Not yet run on the computer.
- 2026-12-25: Symbiote StoryDeck 1.1.0 for the desktop: a chat with Claude about the cards on the table, with your own API key locked in the keyring. Not yet run on the computer.
- 2026-12-25: Symbiote Mycelium 1.2.0 (`symbiote-mycelium/`): boards and cards for `.base` files, page icons and covers. Not yet run on a phone or on the computer.
