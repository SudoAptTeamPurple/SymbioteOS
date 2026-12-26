---
type: reference
created: 2026-12-24
tags: [apps, notes, android, desktop]
---

# Symbiote Mycelium (desktop and Android)

Linked Markdown notes with a daily brief, a calendar, a scheduler, to-dos and reminders. Version 1.2.0, 2026-12-25. The desktop app is an RPM for RHEL 10; the phone app is an APK for Android 11 or later (package `os.symbiote.notes`). Both show the same window (`ui/`). There are no accounts and no sign-in.

The name comes from the threads of a fungus that link the plants around it, as links join notes. Version 1.0.0 was called Symbiote Notes. Updating keeps notes, reminders and settings: the Android package, the signing key, the settings folder `~/.config/symbiote-notes` and the menu entry's file name are still the old ones.

Not yet run on a real phone or on the computer itself. See **Tests**.

## What it does

- **Today** is the daily brief: events, to-dos, reminders that wait, the next days, and a count for each other vault.
- **Calendar** shows the month beside the hours of one day. Click an hour to add an event. Drag a to-do to an hour to give it a time; on the phone, press its calendar button.
- **To do** collects every `- [ ]` line of the vault by day and has a quick add.
- **Reminders** belong to a note and can repeat. On the phone they have **Done** and **In 1 hour** buttons, and can stay until they are done.
- **Notes**: live preview while you type, reading view, `[[links]]` with suggestions, backlinks, names that are not linked yet, tags, search, graph, daily notes, templates, pictures, tabs and pins. Renaming or moving a note updates the links to it.
- **Boards, cards and tables**: a `.base` file shows the notes of a folder, or with a tag, in several views. On a board, drag a card to another column, or press its arrow; that changes one property in that note and nothing else. **New** in a column makes a note that belongs there. Right-click a folder for **Show as a board**, or press **Board** on the Notes screen.
- **Page icon and cover**: under **More** in a note. The icon also shows in the lists and tabs. The reading view shows a note's other properties above its text.
- Desktop only: GitHub sync and RHEL AI, with the same short list of allowed commands as the desktop package.
- Phone only: a home screen widget, shortcuts on the app icon, saving text shared from other apps, and a bin.

## The three vaults

- Each vault is its own folder. Links, search, brief and calendar never cross from one vault into another.
- Moving a note to another vault crosses the **Membrane** and asks first.
- Work/Personal has no GitHub and no AI, and its reminders keep their words off a locked phone.
- Remora, the phone, carries Symbiote Colony and Work/Personal only. The Symbiote OS vault stays on the computer.
- If the vault is the home folder itself, only the numbered folders, `SymbioteOS-AD` and `brand` are read.

The app does not sync between the computer and the phone. Notes are plain folders, so any sync app can do that.

## What is in the files

Everything is plain text that also opens in Obsidian or any editor.

| What | How it is written |
|---|---|
| Reminder | properties `remind: 2026-12-25T09:00` and `repeat: weekly` (also `daily`, `weekdays`, `monthly`, `yearly`, `every 3 days`, `monthly on 31`) |
| Event | a line in the vault's `Calendar.md`: `- 2026-12-20 14:00-15:00 Dentist 🔁 yearly 🔔 30` (alert 30 minutes before) |
| To-do with a time | `- [ ] Send the form 📅 2026-12-20 14:00` in any note |
| Quick to-do | a line in `To Do.md` |
| Pinned note | property `pinned: true` |
| Icon | property `icon: 🌿`, an emoji or a symbol |
| Cover | property `cover: "[[Rose.png]]"`, a picture in the vault. Web addresses are not loaded |
| Board, cards, table | a `.base` file with views of the type `kanban`, `cards` or `table`, in the format of Obsidian's Bases. A board needs `groupBy`; `groupOrder` names its columns; `image: note.cover` puts the cover on the cards |

If a note changed in another app while it is open here, the app asks which version to keep. A newer file is never written over.

## Install

Computer: `sudo dnf install ./symbiote-mycelium-1.2.0-1.x86_64.rpm`, then open **Symbiote Mycelium** from the app menu. It replaces the `symbiote-notes` package. It can sit beside the `symbiote-apps` package: its menu entry in `/usr/local/share` takes the place of the older Notes entry, and Symbiote Genome keeps its own notes pane. Remove it with `sudo dnf remove symbiote-mycelium` and the older entry is back.

Phone: open the APK, allow the install, then turn on **All files access** when the app asks. The notes are ordinary folders in the phone's storage, which is why it needs that.

## Limits

- The computer reminds you only while the app is open.
- The phone plans events and the morning brief 14 days ahead, each time the app is open. Note reminders are read from the files every few hours too, so a synced change can take that long to arrive.
- On a board, cards that are grouped by a formula, by a file fact such as the folder, or by a list cannot move. Moving or renaming a folder does not change the folder name inside a `.base` file. Obsidian shows boards from its version 1.14 and has no page icons or covers of its own; the properties stay in the note.
- The phone app has no internet permission. The desktop window blocks all host names; only Git and RHEL AI go out, as separate programs you start.

## Build

```sh
npm ci
npm run start                                   # run it
npm run rpm                                     # release/symbiote-mycelium-1.2.0-1.x86_64.rpm
sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23   # once, on Debian or Ubuntu
SYMBIOTE_KS_PASS=… KS=/path/to/symbiote-notes.keystore bash android/build.sh        # android/out/symbiote-mycelium.apk
```

The signing key is never committed. Updates only install over an APK signed with the same key.

| Folder | Holds |
|---|---|
| `ui/` | the window: `text.js` and `plan.js` (reading and changing notes), `model.js` (one vault), `boards.js` and `views.js` (`.base` files), `editor.js`, `app.js` |
| `desktop/` | Electron: vault folders, reminders, the allowed programs |
| `android/` | Java: vault folders, reminders and alarms, widget |
| `shared/cases.json` | reminder cases that the window and the phone must both pass |

## Tests

`npm test` checks the text and calendar functions, the vault folders and the phone window. `xvfb-run -a npm test` adds the real desktop window. `bash android/test/run.sh` checks the phone's Java files and reminders. The window tests need Playwright.

Version 1.1.0, checked on 2026-12-24: all of the above, the packaged desktop app, and the RPM installed beside `symbiote-apps` on AlmaLinux 10. Also the update from Symbiote Notes 1.0.0 to 1.1.0 there: the old package is replaced, and the chosen folders, settings and notes are kept. The phone window was tested at phone size in Chromium with a stand-in for the Java side.

Version 1.2.0, checked on 2026-12-25: the text, calendar, vault and board functions and the desktop window, also as the packaged app. The phone window was checked at phone size in Electron with the same stand-in, not in Chromium. The Java tests were not run again, because no Java file changed, and the RPM has not been installed on RHEL or a rebuild yet.

Not tested: a real phone (notifications, alarms, widget, sharing, file access), SELinux, a real GitHub push and RHEL AI from this app.

## References

All code here is our own; nothing was copied from these projects, and the app is not connected to or endorsed by them.

- **Obsidian**: 21 public repositories at [github.com/obsidianmd](https://github.com/obsidianmd) were reviewed on 2026-12-24. The app's own source is not among them: `obsidian-releases` holds installers and plugin lists. What helped was the public description of the file formats.
- **[Remember](https://github.com/bikram-agarwal/Remember)** (GPL-3.0): the idea of notes that remind you until they are done.
- **[Fossify Documents](https://www.fossify.org/apps/documents/)** (GPL-3.0): a phone app that works without internet access.

Built with CodeMirror, Marked and DOMPurify, the fonts Syne, Inter and JetBrains Mono, and Electron. Their licenses are in `web/licenses` of the built app.
