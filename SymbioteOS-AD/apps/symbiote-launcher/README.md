---
type: reference
created: 2026-12-18
tags: [apps, android, launcher]
---

# ToxinOS Launcher (Android)

The home screen for Toxin, the phone. Toxin is the portable side of the Personal//Work account, so the launcher carries only the **Mobile** and **Personal//Work** vaults; the Symbiote (server) vault stays off the phone. It follows the ToxinOS concept: a home page and, one swipe left, a dashboard. SymbioteOS brand look in dark mode. Native Android (Java, no WebView), minSdk 23, package `os.symbiote.launcher`, shown as **ToxinOS**. Version 0.4, 2026-12-19.

## What it does

- **Home page:** vault chips (Mobile in green, Personal//Work in pink; the one you're in shows its name), a gold VPN pill and battery at the top. A big clock (tap for alarms), the date and a greeting in the vault's colour. A search bar that opens the app drawer. Two widgets: next alarm and free storage. Then the apps pinned to the current vault, on dark plates, and a dock: the ToxinOS button (tap for all apps, long-press for settings) followed by your dock apps.
- **Dashboard (swipe left):** Tailnet card (gold when a VPN is up; tap opens Tailscale, or Android's VPN settings), battery and free storage with meters, next alarm, the current vault (tap to switch), quick capture (Note opens the Toxin app, Photo, Voice, Alarm, Search) and a row of Toxin apps. Swipe right, press Back or Home to return.
- **App drawer:** search box (Enter opens the first match), a **Toxin** section first (Toxin apps `me.toxin.*`, Obsidian, Tailscale, Proton apps and Syncthing when installed), then all apps A to Z. Long-press any app to pin it to the current vault, move it to the other vault, add it to the dock, or open App info / Uninstall.
- **No server shortcuts:** server services and admin pages belong to the Symbiote vault and are not on the phone.
- **First run** puts the installed Toxin apps in the Mobile vault and the phone, messages, browser and camera apps in the dock.
- **Settings:** "Show my phone wallpaper" (off by default: a dark Void background with a faint glow in the vault's colour), "Make ToxinOS my home screen" and "Change wallpaper".

## Privacy and limits

- Permissions: `ACCESS_NETWORK_STATE` only, to show whether a VPN is up. No `INTERNET`: the launcher never goes online itself.
- It links only to the approved phone services. Nothing on it reaches admin interfaces (SSH, server consoles), per the Master doc.
- Not yet: notification badges, folders, drag and drop to arrange icons, Toxin tasks and calendar on the widgets (they would need Toxin to share its data with the launcher).

## Brand

Colours from the SymbioteOS brand system: Void `#070709`, Surface `#101014`, Raised `#1A1A21`, Line `#2A2A33`, Symbiote `#9D5CFF`, Personal//Work `#FF4FA0`, Mobile `#5FE36B`, Hostcore `#F2C230`. Labels use the phone's monospace face and body text its sans face; the brand fonts (Syne, Inter, JetBrains Mono) are not bundled yet. The icon is the three-vault mark with the Symbiote lobe left empty (it isn't on the phone) and a gold Hostcore with a T.

## Build

```sh
sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
SYMBIOTE_KS_PASS=<password> bash build.sh
```

The APK lands in `out/symbiote-launcher.apk`. Keep the keystore (`symbiote-launcher.keystore`) private and out of Git: updates must be signed with the same key. The Java is `-source 8` with no lambdas, because dx can't read them.

## Install

Sideload `symbiote-launcher.apk`, open it, then press Home and choose **ToxinOS** as the home app (or Settings, "Make ToxinOS my home screen"). To go back, choose your old launcher the same way.
