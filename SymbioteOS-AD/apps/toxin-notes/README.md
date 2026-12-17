# Toxin Notes

A notes app with its own home screen launcher, made for Toxin (the phone) and its `Vaults/Mobile` vault. Built 16 Dec 2026.

- Live app: (private link removed) . Capabilities: db, user, desktop. Multi-file: index.html, app.css, app.js, marked.min.js, purify.min.js.
- **Launcher:** clock and date, note search, an app grid (Notes, Today, Capture, Tasks, Pinned, Tags, Sync, Settings, plus shortcuts to Home, To Do, Shopping and Health Log when those notes exist), an Open tasks widget you can tick, a Recent widget, and a dock.
- **Notes:** PARA folder browser, read view (wiki links, #tags, task ticks, backlinks, front matter shown), edit view with autosave, rename by editing the path, Pin, and Archive (moves the note into 4.Archive, flat; nothing is ever deleted).
- **Today:** `5.Daily/YYYY-MM-DD.md` from `9.Templates/Daily Template`. **Capture:** a dated line in `0.Inbox/Inbox.md`, or a new note `0.Inbox/YYYY-MM-DD HHmm Topic.md` from the Capture template (matching the vault's AGENTS.md naming).
- **Phone-safe check:** warns when a note seems to hold an IP address, Tailscale/WireGuard details, a password/key line or a private key.
- **Storage:** notes are saved to the user's Claude account (db, private path data/users/<id>/), so the phone and desktop see the same notes. Falls back to the browser's localStorage if db isn't available.
- **Sync (desktop app only):** the Sync screen copies notes both ways between the app and the vault folder (default `/home/user/Downloads/Toxin/Vaults/Mobile`, changeable). Last-sync times per file are kept in that computer's localStorage (`toxin.sync`). If a note changed in both places, the vault keeps its text and the app's text is saved beside it as `<name> (Toxin conflict YYYY-MM-DD HHmm).md`. Renames made in the app move the vault file only if the vault copy didn't change. Skips dot folders (.git, .obsidian).
- Settings (daily folder, daily name, inbox, new-note folder, archive, templates) are saved in the db `settings` doc.
- Test: `test/fake-vault-test.js` (Playwright, 390×844, fake desktop fs seeded with the Mobile scaffold). Serve this folder on :8766 and run `node fake-vault-test.js <shots dir>`.

## Calendar and Mail (added 16 Dec 2026)
- **Calendar:** month grid with dots, a day agenda, and Add event (optional time). Events are lines in `2.Areas/Calendar.md` (changeable in Settings), like `- 2026-12-20 14:00 Dentist`, so they sync with the vault and read fine in Obsidian. Events can be ticked (`- [x] …`) or removed (this removes only that line). The agenda also shows open tasks from any note that have a date (`📅 2026-12-20`, `due: 2026-12-20` or a bare date), plus that day's daily note. The launcher has a "Coming up" widget and a Calendar badge for today's count.
- **Mail:** mail stays in Proton Mail (the Open Proton Mail and Proton Calendar buttons open them outside the app). The app keeps "Mail to answer": tasks tagged `#mail` from any note. Add puts `- [ ] <text> 📅 <date> #mail` into To Do. No mail server or account details are stored, which keeps it phone-safe.
- Test: `test/calendar-mail-test.js`.

## More apps (added 16 Dec 2026, version 1797428753-3552; files more.js, more2.js, parse.js, calc.js, storydeck.html, pdf.js)
- **Feeds:** feed addresses are any https:// links in `3.Resources/Feeds.md` (setting `feeds`). The desktop app on the desktop fetches them with `curl` (http/https only, 25 s timeout, 8 MB cap), either from Refresh or as part of Sync. It parses RSS and Atom, keeps 30 items per feed with text up to 6,000 characters, and saves them to db docs `f_<key>` so the phone reads them without contacting the feeds. The phone can't fetch feeds itself. Article view: plain text only (scripts dropped), Listen, Read later (adds `- [ ] [title](link) · feed` to `3.Resources/Watch & Read.md`), Save as note (`0.Inbox/YYYY-MM-DD HHmm Title.md`), and Open the full article (https links only). Read/unread state is per device (localStorage `toxin.read`).
- **Reader:** Symbiote Reader's parser (parse.js, with pdf.js loaded only when a PDF is opened). Import EPUB, PDF, TXT, MD or HTML. Books are kept in this device's IndexedDB `toxin-reader` and nothing is uploaded; position is saved in localStorage `toxin.pos`. You can also listen to notes and articles. Voice: the device's own local speechSynthesis voice first. If there isn't one (likely inside the Claude Android app), it offers a Claude voice (`tts` capability) and asks before using it. Player has back/forward paragraph, speed and text size.
- **Drive:** opens drive.proton.me. Nothing about Drive is stored. The full Drive client stays in Symbiote Notes on the desktop.
- **Small Business Vault calendar (user's choice: read-only on Toxin):** Sync on the desktop reads `~/.config/gun-mail/data.json` (setting `guFile`) and copies only date, time, title, channel and done (never the notes field) into db doc `gucal`. Calendar shows these in channel colours, read-only, with a Settings toggle `showGu`.
- **Journal:** mood (1–5), energy, grateful line and entry are added to today's daily note as a `## Journal HH:MM` block. Shows a 30-day mood bar chart and a list of past entries.
- **Docs & Sheets:** Docs are notes in `3.Resources/Docs` (+ opens the editor). Sheets are notes in `3.Resources/Sheets` holding a Markdown table (row 1 = A1), edited in a grid with the Docs & Sheets formula engine (calc.js plus a small Office.parseRef shim). Formulas are stored as written, so Obsidian shows `=SUM(...)` as text.
- **StoryDeck:** the Small Business Vault StoryDeck app (storydeck.html, unchanged) runs in a frame. Toxin provides `window.__sosDk`, a small file system mapping `/toxin/...` onto Toxin's notes: Markdown only, no deletes, renames go through moveNote. It sets localStorage `gun.vault=/toxin` and `gun.storydeck.readings` to `2.Areas/StoryDeck`. It uses the built-in deck, because the vault has no deck JSON. Readings save as `2.Areas/StoryDeck/<project>/<date> <spread>.md`.

## Docs & Sheets library (16 Dec 2026, user: "update doc and sheets app with fossify document source code")
more4.js follows the ideas of Fossify Documents (GPL-3.0, github.com/FossifyOrg/Documents) but is written from scratch, with no code copied:
- A **Library** tab (the default): Markdown docs and sheets, plus every PDF, DOCX, TXT, CSV/TSV and HTML file in the vault. It has search, type chips, sort (last changed, name, size, type), favourites (`toxin.docfav`), recently opened (`toxin.docrecent`), and "Open a file from this device".
- **Readers:** PDF (bundled pdf.js, pages drawn as they scroll into view, zoom), Word (its own reader for document.xml: headings, lists, bold/italic/underline, links, tables, pictures), CSV (table, edit, add a row or column, save, "Make a sheet"), text (edit and save), HTML (DOMPurify, no scripts or styles, http(s) links only).
- Saves are .csv and .txt in the vault only. Nothing is ever deleted.
- Test: test/docs-test.js with test/fx (fake Android bridge).

## Build notes

- Web app: no build step (`index.html`, `app.js`, `more*.js` and the bundled libraries).
- Android: `sudo apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23`, then `cd android && TOXIN_KS_PASS=<password> bash build-all.sh <versionCode> <versionName>`. APKs land in `android/out/apks/`. Keep `toxin.keystore` private and out of Git.
- Icon pack: `cd iconpack && node gen.js && TOXIN_KS_PASS=<password> KS=../android/toxin.keystore bash build.sh`.
