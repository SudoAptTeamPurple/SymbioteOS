---
type: reference
created: 2026-12-24
tags: [apps, android, streaming]
---

# Symbiote Stream (Android)

Watch YouTube, PeerTube, SoundCloud, Bandcamp and media.ccc.de on the phone, with no account, no ads added and no Google Play services. Version 1.0.0, 2026-12-24, for Android 11 or later (package `os.symbiote.stream`).

Not yet run on a real phone. See **Tests**.

## What it does

- **Following**: new videos from the channels you follow. The list stays on the phone.
- **Browse**: each site's own front lists, such as Live and Gaming.
- **Search** one site at a time, or paste a link. Links shared from other apps open here too.
- **Player**: automatic or fixed quality, speed, captions, chapters, sound only, full screen. Double-tap a side to jump ten seconds.
- **Leaving the app** keeps the video in a small window, keeps only the sound, or pauses. You choose in Settings.
- **Library**: history with the point where you stopped, Watch later and your own lists. History can be turned off.
- **Bring channels in** from YouTube's `subscriptions.csv`, NewPipe or FreeTube, and save them to a file that NewPipe and FreeTube can read.

## Privacy

- History, lists and channels are in the app's private folder and are left out of Android backups.
- The app has no cookie storage, no tracking and no crash reports.
- It talks to the sites directly, so a site sees the phone's internet address and what is played. A VPN hides the address.
- The app belongs to no vault and reads no vault files. It wears Symbiote OS purple because apps are part of that vault.

## What it can't do yet

Downloads, comments, live chat, casting, signing in, age-limited videos. YouTube sometimes turns away an address it takes for a bot, mostly VPN and data center ones; the app says so when it happens.

## When a site stops working

The sites change without warning. NewPipe usually has a fix within days. To take it over, set `EXTRACTOR` in `get-extractor.sh` to the newest [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor) commit, raise `versionCode`, and build again.

## Install

Copy the APK to the phone, open it and allow the install. Optional: **Settings > Open links in this app**.

## Build

Needs JDK 21 and the Android SDK with `platforms;android-37.2` and `build-tools;36.0.0` (path in `ANDROID_HOME`, or as `sdk.dir` in `local.properties`).

```sh
bash get-extractor.sh          # fetches the pinned library sources into extern/
KS=/path/to/your.keystore SYMBIOTE_KS_PASS=… sh gradlew :app:assembleRelease
```

The APK lands in `app/build/outputs/apk/release/`. Updates only install over an app signed with the **same key**, which is the key Symbiote Sorter and Symbiote Files use. The key and its password are never committed. `node icons.js` redraws the icon from `mark.svg`.

## Tests

- `sh gradlew :app:testDebugUnitTest`: the manifest writer, import and export, the database.
- `sh gradlew :app:connectedDebugAndroidTest`: on a connected phone or emulator. Plays an open film, changes quality, jumps, plays sound only and in the background, and checks that history off keeps nothing. It clears the app's history first, so don't run it on a phone where you use the app.

Checked on 2026-12-24: all of these, on an Android 12 emulator; the signed APK opens there. The library reads YouTube's search, channels, new videos and video links. In the signed APK, YouTube search with pictures works and a PeerTube video plays with its page and related videos. Its first start failed in the emulator's sound decoder and **Try again** played it. Not checked: playing a YouTube video (its video servers were blocked during the test), SoundCloud, Bandcamp and media.ccc.de, a real phone, the small window, headset buttons and lock screen, and Android versions other than 12.

## License and credit

Symbiote Stream is free software under the **GPL-3.0-or-later** (see `LICENSE`), because it contains [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor), which has that license. Anyone who gets the APK may have this source too.

[NewPipe](https://github.com/TeamNewPipe/NewPipe) by Team NewPipe was the reference. The app itself (screens, player, database, icon) is our own code; the part that reads the sites is NewPipe Extractor, unchanged. Symbiote Stream is not made or endorsed by Team NewPipe or any of the sites. The other libraries and their licenses are listed in the app under **About**.
