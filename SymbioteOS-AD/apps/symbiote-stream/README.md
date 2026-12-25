---
type: reference
created: 2026-12-24
tags: [apps, android, streaming]
---

# Symbiote Lamprey (Android)

Called Symbiote Stream until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

[NewPipe](https://github.com/TeamNewPipe/NewPipe) 0.29.3 with our name and look: YouTube, PeerTube, SoundCloud, Bandcamp and media.ccc.de on the phone, with no account and no Google Play services. Version 2.0.0, 2026-12-24, for Android 8 or later (package `os.symbiote.stream`).

Version 1.0 was our own app around NewPipe's site-reading library. Since 2.0 the whole app is NewPipe's source, because the person asked for it.

Not yet run on a real phone. See **Tests**.

## What it does

Everything NewPipe does: search, channels and a feed without an account, playlists, history, comments, downloads of video and sound, background sound, a pop-up player, a queue, captions, and import and export of subscriptions.

## Sending downloads to Jellyfin

Jellyfin has no upload of its own: it reads folders. So a small receiver runs beside it on the computer and saves what the phone sends into Jellyfin's media folder.

**On the computer that runs Jellyfin**, once, as your normal user:

```sh
python3 receiver/symbiote-lamprey-receiver.py install
```

It finds the media folder of our Jellyfin setups by itself (otherwise add `--media FOLDER`), starts with the computer, and prints the address for the phone and the one firewall command to run. `status` and `remove` do what they say. It needs nothing but the Python that RHEL has.

**On the phone**, with Tailscale on: open **Downloads**, tap the three dots on a finished download, then **Send to Jellyfin**. The first time it asks for the computer's Tailscale address and your Jellyfin user and password. Then pick a folder. In the menu of the Downloads screen, **Jellyfin** sets the usual folders and **Send every finished download**, which waits for Wi-Fi.

What keeps it safe:

- The receiver listens on `127.0.0.1` and the Tailscale address only, port 8097. The phone refuses any address outside Tailscale.
- Every request carries the Jellyfin sign-in, which the receiver checks with Jellyfin. Only administrators may send, unless you install with `--any-user`.
- It can only add video, sound and subtitle files, in the folders that are already there. It never replaces, reads out or deletes one, and leaves 1 GB of the disk free.
- The phone keeps Jellyfin's sign-in token, not the password, apart from the settings that can be exported. **Sign out** ends it.

A transfer that is cut off starts again from the beginning. The download stays on the phone until you delete it. Jellyfin usually lists a new file about a minute later.

## What differs from NewPipe

This folder holds only the differences. `get-source.sh` fetches NewPipe at a fixed commit, and `brand.py` and `overlay/` change it:

- **Name, icon, colors, fonts**: Symbiote OS purple on Void for every site, dark by default, Syne titles, Inter text.
- **Newer site reader**: NewPipe Extractor from 2026-12-22 in place of v0.27.1.
- **Send to Jellyfin**, described above (`overlay/app/src/main/java/os/symbiote/stream/`).
- **Problem reports** open our GitHub page. The email button to NewPipe's team is gone, because they do not support this version.
- **No backup** of the app's data to a cloud account by Android.
- **No campaign dialog** at the start, and the donate link moved from the menu to **About**, where it still goes to NewPipe.
- **Libraries** that NewPipe takes ready-made from jitpack.io are compiled here from their own source, at fixed commits.
- NewPipe's desktop and iPhone parts are left out.

NewPipe's update check only runs in its own signed builds, so this app does not check for updates.

## Privacy

- History, lists, subscriptions and settings are in the app's private folder. There is no tracking and no server of ours. Jellyfin and the receiver are on your own computer.
- The app talks to the sites directly, so a site sees the phone's internet address and what is played. A VPN hides the address.
- A problem report is only opened when you tap it, on a public page. Nothing is sent by itself.
- The app belongs to no vault and reads no vault files. It wears Symbiote OS purple because apps are part of that vault.

## Coming from version 1.0

It installs over 1.0, but does not take over its list. In 1.0, save your channels to a file first. After the update, open **Subscriptions**, the menu, then **Import from** the previous export.

## When a site stops working

NewPipe usually has a fix within days. In `get-source.sh`, set `NEWPIPE` to the new release's commit and `EXTRACTOR` to the newest [NewPipe Extractor](https://github.com/TeamNewPipe/NewPipeExtractor) commit. In `brand.py`, raise `CODE` and `VERSION` and update NewPipe's own version numbers. Build again. `brand.py` stops with a message when a place it changes has moved.

## Build

Needs JDK 21, Python 3 and the Android SDK with `platforms;android-37.0` and `build-tools;36.0.0` (path in `ANDROID_HOME`).

```sh
bash get-source.sh     # fetches and changes the source, in build-tree/
cd build-tree
KS=/path/to/your.keystore SYMBIOTE_KS_PASS=… sh gradlew :app:assembleRelease -x lintVitalRelease
```

The APK lands in `build-tree/app/build/outputs/apk/release/`. Updates only install over an app signed with the **same key**, which is the key Symbiote Leafcutter and Symbiote Rhizome use. The key and its password are never committed. `node icons.js` redraws the icons from `mark.svg`.

## Tests

The receiver has its own tests: `cd receiver && python3 -B -m unittest test_receiver.py` (8 tests: who may send, file names, staying inside its folders, never replacing a file, cut-off transfers, addresses).

Checked on 2026-12-24 with the signed build in an Android 11 emulator:

- Opens in its colors and fonts. A YouTube search lists videos with pictures.
- A PeerTube video plays, with comments, and downloads to a folder picked on the phone.
- **Send to Jellyfin** against a real Jellyfin 12: refuses an address outside Tailscale, reports a wrong password, signs in, lists the folders, and sends the video. It arrived byte for byte, and Jellyfin listed it within about a minute. The first file in an empty library was listed at once.
- **Send every finished download** sent a new download by itself. With the receiver switched off, it tried again until the receiver was back.
- The receiver's `install`, `status` and `remove` in an AlmaLinux 10.3 container with systemd, listening on the local and the Tailscale address only.

Not checked: a real phone, a real YouTube video playing or downloading (YouTube's video servers are blocked where this was built), SoundCloud, Bandcamp and media.ccc.de in this version, sound sent to Music, a real Tailscale connection (the test used a direct link), SELinux, and the computer itself.

## License and credit

Symbiote Lamprey is NewPipe, by [Team NewPipe](https://newpipe.net) and its contributors, changed on 2026-12-24 as listed above. It is free software under the **GPL-3.0-or-later** (see `LICENSE`). Anyone who gets the APK may have this source too. "NewPipe" is a trademark of NewPipe e.V., so this app carries its own name and icon. It is not made, endorsed or supported by Team NewPipe or any of the sites, and it may not go into the Google Play Store.

The fonts are under the SIL Open Font License. The other libraries and their licenses are listed in the app under **About**.
