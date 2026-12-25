---
type: reference
created: 2026-12-24
updated: 2026-12-24
tags: [apps, android, desktop, files]
---

# Symbiote Rhizome (desktop and Android)

Called Symbiote Files until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

A file manager that knows the three vaults. Version 2.0.1, 2026-12-24.

- **Desktop**: GNOME Files (Nautilus 47.6, with Red Hat's patches for RHEL 10), plus the vaults and the Symbiote look. An RPM for RHEL 10.
- **Phone**: our own app, now with archives. An APK for Android 11 or later (package `os.symbiote.files`).

Not yet run on a real phone or on the computer itself. See **Tests**.

## The three vaults

- Choose a folder for each vault: Symbiote OS, Symbiote Colony and Work/Personal. On the computer they are at the top of the sidebar: click one to choose its folder, right-click to change or forget it. The first start takes over the folders of version 1 or of Symbiote Leafcutter.
- Bringing something from one vault into another crosses the **Membrane**: copy, move, drag, extract and compress. It needs your approval every time.
- A vault folder can't be moved, renamed or binned by accident. A search stays in the vault where it started.
- Remora, the phone, carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.

## Desktop

Everything GNOME Files does: grid and list, tabs, drag and drop, archives, drives and eject, network shares, Trash, starred files. It installs beside GNOME Files in `/opt/symbiote-files` and doesn't replace it.

Changed from version 1: **Tidy** is gone (Symbiote Leafcutter does that), and the **History** of 200 jobs is now GNOME's undo and redo of the last action.

It is a copy of the source, so fixes that GNOME or Red Hat make to their Files do **not** arrive here by themselves. To take a newer one, change the two commits at the top of `desktop/build.sh` and make `symbiote.patch` fit.

| File in `desktop/` | What it is |
|---|---|
| `rename.sh` | Gives the copy its own name, app id and settings, and takes out GNOME's app artwork |
| `symbiote.patch` | Our changes: the vaults, the Membrane check, the colors |
| `symbiote-rhizome.spec`, `build.sh` | The RPM and its source package |

## Phone

- Browse, search, sort, look at pictures and text, copy, move, rename, share.
- **Bin** of its own, emptied after 30 days. **Tidy** sorts loose files into folders. **History** can undo the last 200 jobs.
- **Archives**: tap one to look inside like a folder, open one file, or extract all or some of it.

| | Kinds |
|---|---|
| Make | ZIP, 7Z, TAR.GZ, TAR.XZ. ZIP and 7Z can have a password (AES-256). File names stay readable. |
| Open | The same, and TAR, GZ, BZ2, XZ, LZMA, ZST, LZ4, RAR (4 and 5), ISO, CAB, LHA, CPIO, and archives in parts |
| Change | ZIP: add and remove files. The old one goes to the bin, so it can be undone. |

An archive can't harm the rest of the phone:

- Files whose names point outside the folder are left out, and so are links. You are told.
- Everything is unpacked under a hidden name first. A stop, a fault or a full drive leaves nothing behind.
- It stops before the drive is full, and asks first when an archive grows more than 200 times past 1 GB.
- Passwords are never written down, also not in the history.

It can't open a RAR with a password, make an archive in parts, or open an archive sent from another app.

The phone app has no internet permission. Install APKs from Android's own Files app.

## Install

Computer: `sudo dnf install ./symbiote-rhizome-2.0.1-1.x86_64.rpm`, also over version 1. Then open **Symbiote Rhizome** from the app menu.

Phone: open the APK, allow the install, then turn on **All files access** when the app asks. It updates version 1.

## Build

```sh
cd desktop && bash build.sh      # release/*.rpm, on RHEL 10 or a rebuild; what it needs is at its top
cd ../android && SYMBIOTE_KS_PASS=… KS=/path/to/your.keystore bash build.sh   # out/*.apk, on Debian or Ubuntu
```

Updates only install over an app signed with the **same key**, which is the key Symbiote Leafcutter uses. The key and its password are never committed. `node icons.js` redraws the phone's icons from `ui/icons/mark.svg`.

## Tests

- `python3 desktop/test/window.py`: works the installed desktop app in a private session: vaults, crossing, undo, bin, search.
- `bash android/test/run.sh`: the phone's engine, and archives of every kind, harmful ones too.
- `node android/test/page.test.mjs`: the phone's screens on the phone's engine, in a phone-sized browser.

Checked on 2026-12-24: all of these; the RPM in an AlmaLinux 10 container, also as an update of 1.0.0; and the phone app in Robolectric (a simulated Android 14). RAR and the other libarchive kinds were tested with about 170 sample files, most from libarchive's own tests and many damaged on purpose, on a computer build of the library.

Not checked: a real phone or SD card, the Android build of libarchive on a phone, the question when *extracting or compressing* between vaults on the desktop (it uses the same check as copy), SELinux, a real GNOME desktop, and the computer itself.

## Credit and license

The desktop app is a changed copy of [GNOME Files](https://gitlab.gnome.org/GNOME/nautilus), by its authors, under the GNU GPL version 3 or later (`desktop/LICENSE`). Our changes to it are under the same license. It is not made or endorsed by GNOME or Red Hat.

The phone app is our own code. [ZArchiver](https://play.google.com/store/apps/details?id=ru.zdevs.zarchiver) was the model for what its archives should do; it is closed source, and only its public description was read. [FilePipe](https://github.com/bikram-agarwal/FilePipe) (GPL-3.0) was studied as a reference. Nothing of either is included. The archive libraries (zip4j, Apache Commons Compress, XZ for Java, libarchive) and their licenses are in `android/NOTICE.txt`.
