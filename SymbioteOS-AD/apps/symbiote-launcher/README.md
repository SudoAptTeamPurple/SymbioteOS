---
type: reference
created: 2026-12-18
tags: [apps, android, launcher]
---

# SymbioteOS Launcher (Android)

A home screen for the phone in the style of a Linux desktop, in the SymbioteOS Orchid look (same palette as the Hyprland rice). Native Android (Java, no WebView), minSdk 23, package `os.symbiote.launcher`. Version 0.1, 2026-12-18.

## What it does

- **Top bar** (like Waybar): desktops 1 2 3 on the left, day, date and time in the middle (tap opens the clock app), a **VPN on/off** pill and battery on the right. The pill turns violet when any VPN, such as Tailscale, is up; tapping it opens Tailscale, or Android's VPN settings if Tailscale isn't installed.
- **Desktop:** icons pinned to each of the three desktops, over the phone's own wallpaper. Tap to open, long-press for Open, Remove, Add to taskbar, Move to desktop N, App info and Uninstall.
- **Taskbar:** the Symbiote start button, then pinned apps (scrolls sideways). Long-press the start button for Settings.
- **Start menu:** search box (Enter opens the first match), a **Symbiote** section first, then all apps A to Z. Back or Home closes it.
- **Symbiote section:** the three server services (Photos = Immich, Media = Jellyfin, Local AI = Open WebUI), the Toxin apps (`me.toxin.*`), Obsidian, Tailscale, Proton apps and Syncthing when they're installed.
- **Services** open their own Android app when it's installed (Immich, Jellyfin). Otherwise they open the address set in Settings in the browser. Addresses are typed on the phone and stored only there (`allowBackup=false`); none are in this repo.
- **First run** puts the services and the installed SymbioteOS apps on desktop 1 and the phone, messages, browser and camera apps on the taskbar.
- **Settings:** the service addresses, "Make SymbioteOS my home screen" and "Change wallpaper" (use the Orchid wallpapers from the Toxin release).

## Privacy and limits

- Permissions: `ACCESS_NETWORK_STATE` only, to show whether a VPN is up. No `INTERNET`: the launcher never goes online itself.
- It links only to the approved phone services. Nothing on it reaches admin interfaces (SSH, server consoles), per the Master doc.
- Not yet: widgets, notification badges, folders, drag and drop to arrange icons, a recent-apps taskbar (needs usage access).

## Build

```sh
sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
SYMBIOTE_KS_PASS=<password> bash build.sh
```

The APK lands in `out/symbiote-launcher.apk`. Keep the keystore (`symbiote-launcher.keystore`) private and out of Git: updates must be signed with the same key. The Java is `-source 8` with no lambdas, because dx can't read them.

## Install

Sideload `symbiote-launcher.apk`, open it, then press Home and choose **SymbioteOS** as the home app (or Settings, "Make SymbioteOS my home screen"). To go back, choose your old launcher the same way.
