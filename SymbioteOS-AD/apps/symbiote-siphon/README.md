---
type: reference
created: 2026-12-25
tags: [apps, desktop, android, media]
---

# Symbiote Siphon (Jellyfin app)

Watch and listen to your own Jellyfin server from the RHEL desktop and the Android phone. Version 1.0.0, 2026-12-25. Named after the siphonophore, a colony of small animals that lives as one.

It is [Fladder](https://github.com/DonutWare/Fladder) 0.12.1 by DonutWare with our name, look and packaging, GPL-3.0. DonutWare and the Jellyfin project did not make it and do not support it. The server is not part of it: see `media-server/` or Symbiote Colony.

Not yet run on a real phone or on the computer. See **Tests**.

## What it does

- Movies, shows, music and books from your server, with subtitles, chapters, skip intro, playback speed and picture in picture.
- Downloads for watching and listening without a connection.
- Several people on one device, each with a PIN if you want, and Quick Connect.
- For administrators: libraries, users and server activity. Requests through Seerr, if you run it.

## Install and connect

- **Computer:** `sudo dnf install ./symbiote-siphon-1.0.0-1.x86_64.rpm`, then open **Symbiote Siphon** from the app menu.
- **Phone:** sideload `symbiote-siphon.apk` (Android 7 or later, 64-bit ARM).

Sign in with your Jellyfin user. On the computer that runs Jellyfin the address is `http://127.0.0.1:8096`. On the phone it is `http://<the computer's Tailscale address>:8096`, with Tailscale turned on.

## Differences from Fladder

This folder holds only the differences. `get-source.sh` fetches Fladder at a fixed commit, `overlay/` adds our icons and fonts, and `brand.py` changes the rest. Each change in `brand.py` stops with an error if Fladder's text has moved, so nothing is skipped silently.

- Name, icons, app id (`os.symbiote.siphon`), Syne for titles and Inter for text.
- The Colony red on Void, dark by default. Poster colors do not recolor the app until you turn that on.
- The update check is off, because it would offer Fladder's installers.
- The MDK player is removed because its library is closed source. Playback uses mpv, and Android can also use ExoPlayer.
- Android does not copy the app's data to a cloud backup.
- The desktop app starts without a Documents folder and shows its own name in the sound settings.
- Two bugs in the desktop video library are fixed (`desktop/fix-video-close.py`): starting music after a video ended the app, or left its window frozen.

To change the name, edit the constants at the top of `brand.py`, the desktop entry and the RPM spec. Keep the app id, or installed copies will not update.

## Privacy

- The app talks to the server you add. It has no analytics. Links on the About page open in your browser.
- The sign-in is kept in the app's own settings. On the computer that is a file in your home folder, readable by programs you run. Signing out in Settings removes it, and an administrator can revoke it in Jellyfin.
- Traffic to `http://` addresses is only protected by Tailscale. Do not open port 8096 to the internet.

## Build

```sh
bash get-source.sh                                          # makes build-tree/
bash desktop/build.sh                                       # the RPM, on RHEL 10 or AlmaLinux 10
KS=/path/to/key SYMBIOTE_KS_PASS=… bash build-android.sh    # the APK
```

Both need Flutter in the version named in `build-tree/.fvmrc`. The key is the one that signs the other Symbiote phone apps. It is never committed.

RHEL 10 has no mpv or FFmpeg package, so `desktop/build-player.sh` builds dav1d, FFmpeg, libplacebo, libass and mpv from their source at fixed versions and the RPM carries them. That takes a few minutes the first time. Packages for the desktop build, with the CRB repository on:

```sh
sudo dnf install git clang cmake ninja-build meson nasm jq gcc-c++ make unzip file rpm-build desktop-file-utils \
  python3-jinja2 gtk3-devel libepoxy-devel libva-devel libdrm-devel libdisplay-info-devel wayland-devel \
  mesa-libEGL-devel mesa-libgbm-devel alsa-lib-devel pulseaudio-libs-devel pipewire-devel openssl-devel zlib-devel \
  bzip2-devel xz-devel freetype-devel fribidi-devel harfbuzz-devel fontconfig-devel lcms2-devel libsecret-devel sqlite-devel
pip install --user patchelf
```

`node icons.js` redraws the icons from `mark.svg` (needs Playwright).

**To follow a new Fladder version:** raise the commit in `get-source.sh` and `VERSION` and `CODE` in `brand.py`, run `get-source.sh`, and fix the changes it stops at.

## Tests

Checked on 2026-12-25 against a real Jellyfin 12.4 with made-up media:

- **Desktop**, the RPM in a clean AlmaLinux 10 container, drawn in software, with a virtual sound device: installs without extra repositories, finds the server, signs in and stays signed in. H.264 and 10-bit HEVC video, subtitles, seeking, episodes with next-up, music with sound, a download played back, search. Movie to music to movie, three times each on Wayland and X11.
- **Android**: the x86 build on a simulated Android 11 phone without graphics hardware: opens, connects to the server, signs in with Quick Connect, plays a song (Android's own media controls show it), plays movies, plays a song after a movie, and keeps the sign-in after an update. The arm64 APK comes from the same build and was only checked for its signature. Downloads were not tried on Android.

**Not checked:** a real phone, the computer itself, SELinux, video decoding by the graphics chip, a real Tailscale link, HDR, Seerr, and a library with thousands of titles.

Known quirks, both from Fladder: Escape during next-up shows an empty player, and Escape again leaves it. A show without a year has a label that says "null".


## Credit and license

GPL-3.0, like Fladder (`LICENSE`). Fladder is by DonutWare and its contributors. The RPM carries mpv, FFmpeg, libplacebo, libass and dav1d with their licenses. Syne and Inter are under the SIL Open Font License. Jellyfin is a trademark of the Jellyfin project, named here only to say what the app connects to.
