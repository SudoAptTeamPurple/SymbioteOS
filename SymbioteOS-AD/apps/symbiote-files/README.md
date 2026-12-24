---
type: reference
created: 2026-12-24
tags: [apps, android, desktop, files]
---

# Symbiote Files (desktop and Android)

A file manager that knows the three vaults. Version 1.0.0, 2026-12-24. The desktop app is an RPM for RHEL 10; the phone app is an APK for Android 11 or later (package `os.symbiote.files`). Both share one interface and pass the same list of cases.

Not yet run on a real phone or on the computer itself. See **Tests**.

## What it does

- Browse folders and drives, sort, search, and look inside pictures and text files.
- Copy, move, rename, make folders and files. When a name is taken, you choose what happens.
- **Bin**: the desktop uses the normal Trash, so other file managers see the same items. The phone keeps its own bin and empties items after 30 days.
- **Tidy** moves the loose files of a folder into folders by kind or by month. It shows the list first, then does exactly that list.
- **History** lists the last 200 jobs and can undo a whole job or one file.
- A stopped or interrupted copy never leaves a half file under the real name. Leftovers are cleaned up at the next start.

## The three vaults

- Choose a folder for each vault: Symbiote OS, Symbiote Colony and Work/Personal. If Symbiote Sorter already has its folders on the computer, the first start takes them over.
- Copying or moving something from one vault to another crosses the **Membrane**. It needs your approval every time.
- A search stays in the vault where it started.
- Remora, the phone, carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.

## What it can't do yet

Make or open zip files, drag and drop, eject drives, or read network shares. On the phone, install an APK from Android's own Files app. Tidy refuses system folders and Git projects.

The apps make no internet connections: the phone app has no internet permission, and the desktop app blocks all host names.

## Install

Computer: `sudo dnf install ./symbiote-files-1.0.0-1.x86_64.rpm`, then open **Symbiote Files** from the app menu. It does not replace the current file manager unless you choose it for folders.

Phone: open the APK, allow the install, then turn on **All files access** when the app asks.

Vault folders and history are in `~/.local/share/symbiote-files` on the computer.

## Build

```sh
cd desktop && npm ci && npm run rpm          # release/*.rpm; needs rpm-build
cd ../android && SYMBIOTE_KS_PASS=… KS=/path/to/your.keystore bash build.sh   # out/*.apk
```

The Android build needs the fonts that the desktop build copies, and the Debian/Ubuntu tools named at the top of `build.sh`. Updates only install over an app signed with the **same key**, which is the key Symbiote Sorter uses. The key and its password are never committed.

`node icons.js` redraws the PNG icons from `ui/icons/mark.svg`.

## Tests

- `cd desktop && npm test`: the file engine, and the real window when Playwright and a display are present.
- `bash android/test/run.sh`: the phone's engine on the same cases (`shared/cases.json`).
- `node android/test/page.test.mjs`: the phone's screens on the phone's engine, in a phone-sized browser.

Checked on 2026-12-24: all of these, the RPM in an AlmaLinux 10 container (installed and opened), and the phone app in Robolectric (a simulated Android 14). Not checked: a real phone, a real SD card, SELinux, and the computer itself.

## Credit

Our own code. [FilePipe](https://github.com/bikram-agarwal/FilePipe) (GPL-3.0) was studied as a reference; none of its code, artwork or text is included. A few path helpers and the build scripts come from Symbiote Sorter.
