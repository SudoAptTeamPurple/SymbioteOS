---
type: reference
created: 2026-12-25
tags: [apps, android, desktop, photos]
---

# Symbiote Ocelli (photos)

[Immich](https://github.com/immich-app/immich) 4.0.1 with our name and look, for the photos on your own Immich server. A phone app that backs up the camera, and a desktop app for RHEL 10. Version 4.0.1, 2026-12-25: the number is always that of the Immich it is built from. Ocelli are the small extra eyes of insects.

Not yet run on a real phone or on the computer. See **Tests**.

## What it does

- **Phone** (Android 8 or later): everything Immich's own app does, including automatic backup of photos and videos, albums, search, the map and downloads.
- **Computer**: Immich's web app in a window of its own: the timeline, search, albums, sharing, upload by button or by dropping files, downloads and the server's settings.

It needs a running Immich server. Ours is set up by `deploy/podman/media.sh` in the Symbiote Colony repo and listens on port 2283.

## Install

- **Computer:** `sudo dnf install ./symbiote-ocelli-4.0.1-1.x86_64.rpm`, then open **Symbiote Ocelli** from the app menu. Type `localhost` on the computer that runs Immich, or its Tailscale address or name from another one. The app starts again once, then asks for your Immich email and password.
- **Phone:** open the APK and allow the install. The server address is `http://` + the computer's Tailscale address + `:2283`. Sign in, tap the cloud at the top, choose the albums to back up (usually **Camera**) and turn on backup. When Android asks for access to photos, choose **Allow all**, otherwise only the photos you pick are backed up.

**If Immich's own app is on the phone too**, turn off backup in one of them. Both would upload the same photos. The server keeps one copy, but it costs time and battery.

## Backup, and what can delete photos

Finding, checking, uploading and deleting photos is Immich's own code, but for one line. `test/untouched.sh` proves it for each build.

That line fixes a bug in Immich 4.0.1. Coming back to the app cancels the running backup and starts another, and on a slow phone the cancelled one could stop the new one after three files. No photo was lost, but the rest waited until the app was opened again. `brand.py` holds the fix, and `overlay/mobile/test/services/backup_restart_test.dart` fails without it.

- Backup only copies. Nothing on the phone is deleted by it.
- The server knows each file by its checksum, so a photo is not stored twice, and a cut-off upload is sent again.
- Photos leave the phone only when you ask: with the delete buttons, or **Free up space** in the settings, which only takes photos that the server has.
- The phone is not a second copy of the server. Keep backups of the server's photo folder as well, and do not free up space before they work.

## What differs from Immich

This folder holds only the differences. `get-source.sh` fetches Immich at a fixed commit, and `brand.py` and `overlay/` change it:

- **Name, icon, colors, fonts**: Symbiote Colony red on Void, dark by default, Syne titles, Inter text. "Immich" stays where it means the server or the project.
- **Phone**: no Google Play services in the app. Links to my.immich.app open in the browser, because that site only trusts Immich's own app. Downloads go to `DCIM/Symbiote Ocelli`. Problem reports open our GitHub page.
- **Computer**: the window is ours (`desktop/`). The pages come from the package, and only photos and data come from the server. If the server is of another release line than 4.0, the window shows the server's own pages in our colors, so a server update does not break it.

**The name** is set in `app.env` and nowhere else. After changing it, run `python3 art/draw.py` and build again. The Android id `os.symbiote.photos` and the desktop's settings folder do not carry the name, so installed apps keep their sign-in.

## Privacy

- The desktop app only reaches your photo server, and `tiles.immich.cloud` and `static.immich.cloud` when you open the map. Every other address is blocked, and links open in the browser.
- It refuses `http://` addresses on the open internet. `http://` is accepted for this computer, the home network and Tailscale, which encrypts by itself.
- The phone app talks to your server, and to those two map hosts when you open a map.
- Your password is not stored, only the sign-in that the server gives. **Sign out** ends it.

## Limits

- Signing in with another account (OAuth) and with a passkey is not supported in the desktop app. Use the email and password.
- The phone app does not update itself. When the server moves to Immich 4.1 or later, the phone app warns that it is too old. Build a newer one then.
- One server at a time. **File > Change server** switches on the computer.

## Build

```sh
pip install fonttools brotli      # and Node 26, pnpm 12
bash get-source.sh                # Immich, with our changes, in build-tree/

cd desktop && npm ci && npm run pages && npm run rpm      # release/*.rpm

cd .. && KS=/path/to/key.keystore SYMBIOTE_KS_PASS=… bash android/build.sh        # android/out/*.apk
```

`android/build.sh` lists what the phone build needs. It takes about half an hour. The signing key and its password never go in the repo, and every update needs the same key.

**A newer Immich:** set `VERSION`, `IMMICH` and `VERSION_CODE` in `app.env`, remove `build-tree/`, and build again. `brand.py` stops when Immich has moved something that it changes.

## Tests

| Test | What it checks |
|---|---|
| `bash test/untouched.sh` | The phone app's code for photos is Immich's, but for the one line |
| `flutter test test/services/backup_restart_test.dart` in `build-tree/mobile` | A cancelled backup does not stop the next one |
| `node --test desktop/test/address.test.js` | Which server addresses are accepted |
| `node --test desktop/test/window.test.js` | The window against a real, empty Immich server (settings at the top of the file) |

Run on 2026-12-25 against a real Immich 4.0.1 server with made-up photos:

- **Computer:** the installed RPM on AlmaLinux 10.3, 11 of 11 window tests pass: sign-in, upload and download with equal checksums, an 87 MB video, all pages, blocked hosts, a server of another version, a server that goes away.
- **Phone backup**, on an Android 11 emulator, with 38 photos and videos, two of them the same photo. All 37 different files reached the server with equal checksums, none twice, and every file on the phone stayed as it was. This held with connections that were cut, a slow connection, the app killed during the 87 MB video, the server switched off and on, the app opened again and again, and a new photo while the app was in the background.
- **Immich's own phone tests** on our source: 371 pass and 6 fail. Five expect Immich's default theme and one the width of its logo.

Not tested: a real phone, the real computer, SELinux, a real Tailscale link, and video playback on the phone (the emulator cannot decode it).

## License

AGPL-3.0, like Immich (`LICENSE`). Anyone who gets the app can get this source too. Symbiote Ocelli is not made, checked or supported by the Immich project, and "Immich" is the project's name, not ours. The fonts are under the SIL Open Font License. The licenses of the libraries in the desktop pages are in `pages/licenses.txt` of the package, and those in the phone app under **About** in it.
