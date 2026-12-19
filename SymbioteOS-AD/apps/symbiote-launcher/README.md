---
type: reference
created: 2026-12-18
tags: [apps, android, launcher]
---

# ToxinOS Launcher (Android)

The home screen for Toxin, the phone. Toxin is the portable side of the Personal//Work account, so the launcher carries only the **Mobile** and **Personal//Work** vaults; the Symbiote (server) vault stays off the phone. Linux-desktop style, in the SymbioteOS brand look: dark mode, one colour per vault and gold for the Hostcore. Native Android (Java, no WebView), minSdk 23, package `os.symbiote.launcher`, shown as **ToxinOS**. Version 0.3, 2026-12-19.

## What it does

- **Top bar** (like Waybar): the two vaults on the left (Mobile in green, Personal//Work in pink; the one you're in shows its name), day, date and time in the middle (tap opens the clock app), a **VPN on/off** pill and battery on the right. The pill turns gold (the Hostcore membrane) when any VPN, such as Tailscale, is up; tapping it opens Tailscale, or Android's VPN settings if Tailscale isn't installed.
- **Desktop:** icons pinned to each vault, on a dark Void background with a faint glow in the vault's colour (or the phone's own wallpaper, if you turn that on in Settings). Tap to open, long-press for Open, Remove, Add to taskbar, Move to another vault, App info and Uninstall.
- **Taskbar:** the Symbiote start button, then pinned apps (scrolls sideways). Long-press the start button for Settings.
- **Start menu:** search box (Enter opens the first match), a **Toxin** section first, then all apps A to Z. Back or Home closes it.
- **Toxin section:** the Toxin apps (`me.toxin.*`), Obsidian, Tailscale, Proton apps and Syncthing when they're installed.
- **No server shortcuts:** the Photos, Media and Local AI shortcuts from 0.2 are gone, because they belong to the Symbiote vault. Their own apps, if installed, are still in the app list.
- **First run** puts the installed Toxin apps in the Mobile vault and the phone, messages, browser and camera apps on the taskbar.
- **Settings:** "Show my phone wallpaper" (off by default), "Make ToxinOS my home screen" and "Change wallpaper".

## Privacy and limits

- Permissions: `ACCESS_NETWORK_STATE` only, to show whether a VPN is up. No `INTERNET`: the launcher never goes online itself.
- Service addresses must be `https`, or plain `http` only inside the tailnet (`100.64.0.0/10` or a `*.ts.net` name), where the VPN already encrypts the traffic. Addresses with a user name or password in them are refused. Short MagicDNS names need the full `*.ts.net` form.
- It links only to the approved phone services. Nothing on it reaches admin interfaces (SSH, server consoles), per the Master doc.
- Not yet: widgets, notification badges, folders, drag and drop to arrange icons, a recent-apps taskbar (needs usage access).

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
