---
type: reference
created: 2026-12-24
tags: [apps, android, desktop, office]
---

# Symbiote Folium (desktop and Android)

Called Symbiote Office until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

One office suite for every kind of document, sorted by vault. Version 1.0.1, 2026-12-24. The desktop app is an RPM for RHEL 10; the phone app is an APK for Android 11 or later (package `os.symbiote.office`). Both run the same interface and the same file code.

Not yet run on a real phone or on the computer itself. See **Tests**.

## Files it opens

| Kind | Types | What you can do |
|---|---|---|
| Documents | `.docx` | Read and edit: styles, fonts, colors, lists, tables, pictures, links, page breaks, find and replace |
| Text | `.md`, `.txt`, `.html` | Markdown with a Write and a Read view; HTML opens as a readable page; plain text |
| Spreadsheets | `.xlsx`, `.csv`, `.tsv` | Read and edit: 168 formula functions, number formats, sort, filter, merge, freeze, several sheets |
| PDF | `.pdf` | Read, search, fill in forms, add text, highlight, draw |

New files are saved as `.docx`, `.xlsx` or `.md`. Documents, text and spreadsheets can be printed or exported as PDF.

The library lists each vault's folder, recent files and favorites, with search, filters and sorting.

## Rules it keeps

- **Nothing is lost without a word.** What the app can't show (headers, comments, charts, macros and so on) stays in the file when you save, and a line at the top says so.
- **Saving is whole or not at all**, and if another program changed the file, the app asks before it replaces anything. Work that wasn't saved is offered again after a crash.
- Saving a file from one vault into another crosses the **Membrane** and needs your approval every time.
- Remora, the phone, carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.
- No internet: the phone app has no permissions at all, and the desktop app blocks all host names. On the phone it reaches only the folders and files you pick.
- Pages are dark by default (**Dark page** and **Dark sheet** in the menu). Printing is always on white.

## What it can't do yet

- Presentations (`.pptx`), OpenDocument (`.odt`, `.ods`) and the old `.doc` and `.xls`.
- Show or make charts; show headers, footers, comments or conditional colors in the editor. They are kept.
- Tracked changes: changing a paragraph accepts the text that was added to it.
- Ten or so rarer functions (such as `OFFSET`, `INDIRECT` and `YEARFRAC`) keep their last saved result and don't recalculate.
- Open files that need a password, except PDF.

## Install

Computer: `sudo dnf install ./symbiote-folium-1.0.1-1.x86_64.rpm`, then open **Symbiote Folium** from the app menu.

Phone: open the APK, allow the install, then choose a folder for each vault.

Settings, favorites and unsaved work are in `~/.local/share/symbiote-office` on the computer.

## Build

```sh
npm ci
npm run rpm                                            # release/*.rpm; needs rpm-build
SYMBIOTE_KS_PASS=… KS=/path/to/your.keystore npm run apk   # out/symbiote-folium.apk
```

The Android build needs the Debian/Ubuntu tools named at the top of `android/build.sh`. Updates only install over an app signed with the **same key**, which is the key Symbiote Leafcutter and Symbiote Rhizome use. The key and its password are never committed.

| Folder | Holds |
|---|---|
| `core/` | File formats and formulas, no interface |
| `ui/` | The interface: library and the three editors |
| `desktop/` | Electron window and file access |
| `android/` | Android window and file access |

## Tests

- `npm test`: formats, editors, library, file access, and the phone's page by touch. Needs Playwright. The desktop window tests need a display, for example `xvfb-run -a npm test`. Don't build at the same time: both write to `out/`.
- `OFFICE_APP=release/symbiote-office-linux-x64/symbiote-office node --test test/desktop.test.js`: the same window tests on the packaged app.
- `(cd android/test && gradle test)`: the phone's file access in Robolectric (a simulated Android 14).

Checked on 2026-12-24: all of these, and the RPM in an AlmaLinux 10 container (installed, and it opened a document). About 200 formulas were compared with LibreOffice, and saved files were opened again with LibreOffice, openpyxl and python-docx. Not checked: a real phone, SELinux, Microsoft Office, and the computer itself.

## Credit

Our own code. [Fossify Documents](https://www.fossify.org/apps/documents/) (GPL-3.0) gave the idea of one app for every kind of document; its source was not read and none of it is included. The libraries inside are ProseMirror, marked, DOMPurify, pdf.js and Electron; their licences and the fonts' licences ship in `LICENSES.txt`. This app replaces the older browser tab in `docs-sheets/`, which stays for now.
