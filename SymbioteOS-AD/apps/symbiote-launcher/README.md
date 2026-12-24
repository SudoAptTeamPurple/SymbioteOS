---
type: reference
created: 2026-12-18
tags: [apps, android, launcher]
---

# Remora Launcher (Android)

The home screen for Remora, the phone in The Hive. It carries only the **Symbiote Colony** and **Work/Personal** vaults; the Symbiote OS vault stays off the phone. Three slides, styled to the SymbioteOS brand kit (dark first, each vault on its own black variant, gold only for the membrane and warnings). Native Android (Java; the Nucleus slide is a local web view), minSdk 23, package `os.symbiote.launcher`, shown as **Remora**. Version 0.8, 2026-12-24.

## What it does

Swipe sideways between three slides, or tap the page dots.

1. **Home:** vault chips (Symbiote Colony in red, Work/Personal in orange; the one you're in shows its name), the VPN pill (gold when a VPN is up) and battery. A big clock (tap for alarms), the date in the phone's own order and a greeting in the vault's colour. A search bar that opens the app list with the keyboard up. Next alarm and free storage widgets. The apps pinned to the current vault on dark plates (an empty vault says how to fill it), and a dock: the Remora button (tap for the app list, long-press for settings) and your dock apps.
2. **Dashboard:** tailnet (tap opens Tailscale, or Android's VPN settings), battery and free storage with meters, next alarm, the current vault (tap to switch), quick capture (Note opens Nucleus on Capture, Photo, Voice, Alarm, Search) and a row of Remora apps.
3. **Nucleus:** Nucleus Pocket, the mobile side of the Nucleus workspace, bundled inside the APK. Tabs: Notes, Missions, Capture, Schedule and Settings, with approval cards for agent actions. It keeps its data on the phone only, imports Markdown notes picked from Syncthing or any folder (pick the files; there is no folder picker), and asks where to save each export. `soul.md` is imported and kept but hidden from the note list and links. Styled in the Work/Personal orange.

The app list opens over any slide from the Remora button or the search bar: search (Go opens the first match), a **Remora** section first (every Symbiote phone app, `os.symbiote.*`, plus the older `me.toxin.*` apps, Obsidian, Tailscale, Proton apps and Syncthing when installed), then all apps A to Z. Long-press any app to pin it to the current vault, move it to the other vault, add it to the dock, or open App info / Uninstall. Settings sits at the top.

Back closes the app list first, then returns to the home slide; Home always goes to the home slide. Each vault's black variant is the background, and the status bar matches it.

- **No server shortcuts:** the launcher does not link to server services or admin pages.
- **First run** puts the installed Remora apps in the Symbiote Colony vault and the phone, messages, browser and camera apps in the dock.
- **Symbiote apps place themselves once.** The first time one shows up it is pinned to its vault: Remora (Toxin) to Work/Personal, the others to Symbiote Colony. Unpin or move it and it stays that way. An app that isn't installed leaves no icon.
- **Settings:** "Show my phone wallpaper" (off by default), "Make Remora my home screen" and "Change wallpaper".

## New in 0.8

- Knows the Symbiote phone apps. Any app whose package starts with `os.symbiote.` joins the Remora section and the dashboard row, so an app added to the suite later needs no launcher update. Today that covers Browser, Calculator, Camera, Cleaner, Clock, Contacts, Files, Gallery, Keyboard, Mail & Calendar, Messages, Notes, Office, Phone, Player, Recorder, Remora (Toxin), Sorter and Stream.
- The clock, the alarm cards and the Photo and Voice buttons open Symbiote Clock, Camera and Recorder when they are installed. If you chose another default for alarms or photos, yours is used.
- The vault grid and the dashboard row leave out the word "Symbiote", which would have cut off the app's own name. Search still finds both.
- Dashboard labels sit centered under their icons.
- In Nucleus, a note's folder path sits on its own line under the name. The two used to run together.
- Updates 0.7 in place when signed with the same key, and keeps your pins.

## New in 0.7

- Renamed from ToxinOS to Remora, with the vaults and colours from the brand kit in `4.Knowledge/Brand/Brand-Kit.md`. The package name is the same, so it updates 0.6 in place and keeps your pinned apps: Mobile becomes Symbiote Colony, and Personal//Work becomes Work/Personal.
- Low battery and low storage now warn in gold, because red is a vault colour.

## New in 0.6

- The third slide is now Nucleus Pocket instead of Apps. The app list is an overlay again.
- The Nucleus web view loads only its own bundled pages: no network, no other files, no location.

## Fixed in 0.5

- The dashboard and the app drawer ran under the status bar, because only the first slide received the window insets. Insets now go on the root.
- The page dots were 7dp and hard to tap; each now has a 32dp tap target.
- An empty vault showed a blank screen; it now explains how to pin apps.
- The date always used the US order (weekday, month, day); it now follows the phone's language.
- Free storage under 10 GB showed as a whole number (for example "0 GB"); it now shows one decimal.

## Privacy and limits

- Permissions: `ACCESS_NETWORK_STATE` only, to show whether a VPN is up. No `INTERNET`: the launcher and Nucleus Pocket never go online themselves.
- It links only to the approved phone services. Nothing on it reaches admin interfaces (SSH, server consoles), per the Master doc.
- Not yet: notification badges, folders, drag and drop to arrange icons, tasks and calendar on the widgets (the phone apps would need to share their data with the launcher).

## Brand

Colours from the SymbioteOS brand system: Void `#070709`, Surface `#101014`, Raised `#1A1A21`, Line `#2A2A33`, Symbiote Colony `#E24A4A`, Work/Personal `#F08A24`, Hostcore `#F2C230`. Labels use the phone's monospace face and body text its sans face; the brand fonts (Syne, Inter, JetBrains Mono) are not bundled yet. The icon is the brand kit's three-lobe emblem with the two phone vaults lit and the Symbiote OS lobe in its dark variant.

## Build

```sh
sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
SYMBIOTE_KS_PASS=<password> bash build.sh
```

The APK lands in `out/symbiote-launcher.apk`. Keep the keystore (`symbiote-launcher.keystore`) private and out of Git: updates must be signed with the same key. The Java is `-source 8` with no lambdas, because dx can't read them.

## Install

Sideload `symbiote-launcher.apk`, open it, then press Home and choose **Remora** as the home app (or Settings, "Make Remora my home screen"). To go back, choose your old launcher the same way.
