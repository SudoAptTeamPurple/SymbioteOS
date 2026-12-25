---
type: reference
created: 2026-12-24
tags: [apps, android, browser]
---

# Symbiote Orbweaver for Android

The phone counterpart of the desktop Symbiote Orbweaver. Version 1.0.1, 2026-12-24, for Android 11 or later on 64-bit ARM phones (package `os.symbiote.browser`).

It was called Symbiote Browser in 1.0.0. The folder, the app id and the signing key did not change, so 1.0.1 installs over it and keeps bookmarks, sign-ins and settings.

It runs on **Firefox's engine**, not Chrome's: Mozilla's [GeckoView](https://mozilla.github.io/geckoview/) is packed inside the app, and Android's own web view (Chromium) is not used.

Not yet run on a real phone. See **Tests**.

## Vaults

| | Tabs, bookmarks, history | Sign-ins and site data | Downloads |
|---|---|---|---|
| Symbiote Colony (red) | its own | its own | `Download/Symbiote Colony` |
| Work/Personal (orange) | its own | its own | `Download/Work-Personal` |
| Private (grey) | tabs only, never saved | gone when the private tabs close | `Download` |

- The engine keeps each vault's cookies and storage apart, so signing in to a site in one vault does not sign you in in the other.
- Opening a page in the other vault crosses the **Membrane**: a gold sheet asks every time, and only the address goes across.
- A link from another app asks which vault to use.
- Remora carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.

## Privacy and safety

- Tracker blocking uses Firefox's strict mode, and sites are sent Global Privacy Control. It blocks known trackers, which also removes many ads; it is not a full ad blocker like the uBlock Origin add-on.
- Public sites open over https. If a site has no https, the app asks before it opens it unencrypted. Your own devices (tailnet and home addresses) stay on http.
- A bad certificate is never passed over, not even on request.
- Location and notifications are always refused. The camera and microphone are asked for each time.
- Names are looked up with the phone's own DNS, so tailnet names work and a VPN's DNS is not walked around.
- Search is DuckDuckGo; other engines are in Settings. Suggestions come only from your own bookmarks and history.
- The start page shows whether a VPN is on. A warning at start can be turned on in Settings.
- Pages can't call the app, remote debugging is off, and Android's backup does not include browsing data.

## Keep the engine up to date

Mozilla ships a new Firefox every few weeks, with security fixes. Here the engine is part of the app, so **those fixes only arrive with a new build of this app**. The app says so on the start page when its engine is more than six weeks old. To update: raise `gecko`, `versionCode` and `versionName` in `build.gradle`, then build.

## What it can't do yet

Add-ons, saved passwords (Android's own password manager can fill forms), sync with the desktop browser, reader view, and printing.

## Build

Needs JDK 17 or later, Gradle 9.4.1 and the Android SDK (platform 37, build tools 37.0.0). Gradle fetches GeckoView from Mozilla's own Maven server.

```sh
KS=/path/to/your.keystore SYMBIOTE_KS_PASS=… gradle assembleRelease                 # phones
KS=/path/to/your.keystore SYMBIOTE_KS_PASS=… gradle assembleRelease -Pabi=x86_64    # the Android emulator
```

The APK is in `build/outputs/apk/release/`. Updates only install over an app signed with the **same key**, which is the key Symbiote Sorter and Symbiote Files use. The key and its password are never committed.

`node art/icons.js` redraws the icons from `art/mark.svg`; `bash tools/fonts.sh` makes the fonts from the desktop browser's.

## Tests

`bash test/run.sh` checks how typed text becomes an address or a search (75 cases).

Checked by hand on 2026-12-24 in the Android 16 emulator, against a small test site: cookies stay in their vault and survive a restart; private tabs forget theirs and can't be screenshotted; tabs come back after the app is killed; the Membrane question; links from other apps; downloads, including files a page makes itself; new windows, dropdowns, message boxes, full screen, find in page, history; a site without https, a site that does not exist and a self-signed certificate.

Not checked: a real phone (only the emulator build was run, not the ARM one), real websites (the emulator had no internet), video and sound, camera and microphone, uploading a file (the emulator had no file picker), a VPN, and Android versions other than 16.

## Credit

Our own code. [GeckoView](https://github.com/mozilla-firefox/firefox) is Mozilla's, under MPL-2.0; it is used unchanged and its source is at that link. Firefox was the model for behaviour; none of its app code or artwork is included. Fonts: Syne, Inter and JetBrains Mono (OFL, licences in `assets/fonts`).
