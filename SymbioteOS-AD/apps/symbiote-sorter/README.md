---
type: reference
created: 2026-12-24
tags: [apps, android, desktop, files]
---

# Symbiote Leafcutter (desktop and Android)

Called Symbiote Sorter until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

Sorts files by rules you write, one vault at a time. Version 1.0.1, 2026-12-24. The desktop app is an RPM for RHEL 10; the phone app is an APK for Android 11 or later (package `os.symbiote.sorter`). Both share one interface and pass the same list of sorting cases.

Not yet run on a real phone or on the computer itself. See **Tests**.

## What it does

1. Pick a vault, then choose its folder.
2. Make a rule: which folders to look in, which files (kind, extension, name, size, age), and what to do (move, copy or put in the bin). Files can go into folders by kind or by month.
3. Preview the rule. Running it does exactly what the preview listed.
4. **History** can undo a run. The bin and replaced files are kept for 30 days.

A rule can also run by itself on a schedule.

## The three vaults

- Every rule belongs to one vault: Symbiote OS, Symbiote Colony or Work/Personal.
- A rule that touches another vault's folder crosses the **Membrane**. It needs your approval on every run and can't have a schedule.
- A rule never walks into another vault's folder that sits inside the one it is sorting.
- Remora, the phone, carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.

## What it leaves alone

System folders, links, unfinished downloads and any folder under Git. Hidden files too, unless a rule includes them. Imported rules arrive with their schedules off. The apps make no internet connections: the phone app has no internet permission, and the desktop app blocks all host names.

## Install

Computer: `sudo dnf install ./symbiote-leafcutter-1.0.1-1.x86_64.rpm`, then open **Symbiote Leafcutter** from the app menu. Scheduled rules use a systemd user timer that is on only while a rule has a schedule, and only while you are signed in.

Phone: open the APK, allow the install, then turn on **All files access** when the app asks. Android picks the exact time of scheduled runs, usually within half an hour.

Rules and history are in `~/.local/share/symbiote-sorter` on the computer.

## Build

```sh
cd desktop && npm ci && npm run rpm          # release/*.rpm; needs rpm-build
cd ../android && SYMBIOTE_KS_PASS=… KS=/path/to/symbiote-sorter.keystore bash build.sh   # out/*.apk
```

The Android build needs the fonts that the desktop build copies, and the Debian/Ubuntu tools named at the top of `build.sh`. Updates only install over an app signed with the **same key**. The key and its password are never committed.

`node icons.js` redraws the PNG icons from `ui/icons/mark.svg`.

## Tests

- `cd desktop && npm test`: the sorting engine, and the real window when Playwright and a display are present.
- `bash android/test/run.sh`: the phone's engine on the same cases (`shared/cases.json`).

Checked on 2026-12-24: both of these, the RPM in an AlmaLinux 10 container, and the phone app in Robolectric (a simulated Android 14). Not checked: a real phone, SELinux, the timer in a real session, and the computer itself.

## Credit

The idea and some behaviour were studied from [FilePipe](https://github.com/bikram-agarwal/FilePipe) by Bikram Agarwal, an Android app under GPL-3.0. The code, name and artwork here were written for SymbioteOS; no FilePipe code, text or images are included. This app is not connected to or endorsed by FilePipe.
