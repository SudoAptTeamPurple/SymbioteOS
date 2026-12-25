---
type: reference
created: 2026-12-24
tags: [apps, writing, storydeck, desktop]
---

# Symbiote StoryDeck (desktop)

Draw spreads from the 102 story cards, write under each card, and keep the readings as plain notes in one folder. Version 1.0.0, 2026-12-24. An RPM for RHEL 10. The phone app writes exactly the same notes.

## What it does

- **Draw**: eight spreads. Press a card to turn it over; its meaning and prompt show beside the table, with room to write. The table is kept when you close the app.
- **Cards**: the whole deck, with search.
- **Readings**: every reading in the folder, wherever it was moved to, by project. **Open the note** uses the program your account opens notes with. **Add a line** writes at the end of the note.

## The folder

Each account picks its own folder, in the app or with the start command:

```sh
/opt/symbiote-storydeck/symbiote-storydeck --folder="/path/to/Your Story's Folder"
```

It is kept in `~/.config/symbiote-storydeck/settings.json`, which only that account can read. Never commit a real folder name here: this repository is public.

- New readings go to `StoryDeck/` in that folder, and to `StoryDeck/<project>/` when the project has another name than the folder. In a vault that has `2.Areas`, they go to `2.Areas/StoryDeck/`, where the phone keeps them.
- A note that is already there is never written over, renamed or deleted. Saving a reading again updates its note only while nobody changed that note elsewhere; otherwise a second one is made beside it.
- If the folder is missing or closed to the account, the app says so and saves nothing. It never makes the folder itself.
- Straight and curly apostrophes count as the same letter when only one folder fits.

The app doesn't use the internet. Symbiote Mycelium for the desktop can't open one given note yet, so StoryDeck only has a button that starts it.

## Build and test

```sh
npm ci
npm run start                               # run it
npm run rpm                                 # release/symbiote-storydeck-1.0.0-1.x86_64.rpm
npm test                                    # deck, notes and folder; xvfb-run -a npm test adds the window (needs Playwright)
APP=/opt/symbiote-storydeck/symbiote-storydeck xvfb-run -a node --test test/window.test.js    # the installed app
```

Install: `sudo dnf install ./symbiote-storydeck-1.0.0-1.x86_64.rpm`. Remove: `sudo dnf remove symbiote-storydeck`; notes and settings stay.

Checked on Ubuntu 24.04 on a simulated screen: all tests, and the RPM's app run by an ordinary account. The notes were compared with the phone app's own code on 320 readings. Not tested: RHEL 10 itself, SELinux, a real GNOME session, the system's folder window.

## Licenses

StoryDeck is GPL-3.0-or-later. It is built with Electron (MIT) and the fonts Syne, Inter and Noto Serif (OFL-1.1); their licenses are in `web/licenses` of the built app and in `/opt/symbiote-storydeck`.
