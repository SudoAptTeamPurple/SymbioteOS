# Small Business Vault Notes (account 2, Writing vault)

A separate copy of Symbiote Hypha, renamed Small Business Vault Notes on 16 Dec 2026, for the account 2 Writing vault.

- Live app: (private link removed) . Capability: desktop. Built 16 Dec 2026 from Symbiote Hypha version 1797410307-89a7.
- One vault: **Writing** = `/home/user/Writing` (path changeable on the welcome screen).
- Differences from the SymbioteOS copy: only the Writing vault, its own browser storage keys (`snw.`, `gun.vault`), writing-themed sample notes in the browser preview. Capabilities: desktop + sample.
- Apps panel (16 Dec 2026): Manuscript, Story bible, Sprints, StoryDeck (Story decks tab removed on request; apps/decks.html kept, unlisted), Workspace, Docs & Sheets, Reader, Drive, Journal, Clipper. Removed on request as not needed for writing: Code, Network, Mail routing, Protocols, Projects, Media. Sidebar buttons: Manuscript, Sprints, Apps. pdf.js for Reader was copied server-side from the Symbiote Hypha artifact and isn't in `apps/reader/` here.

## The four writing apps (source: `writing-apps/`, build with `python3 build.py manuscript bible sprints decks`, output in `writing-apps/out/`, then copy into `apps/`)
- **Manuscript**: pick the chapters folder; reorder (drag or arrows); words, status (`status:` front matter), POV, target; order saved in `<folder>/Manuscript.md` (app-owned); Compile creates `<folder>/Exports/<book> draft YYYY-MM-DD.md`.
- **Story bible**: pick a story folder; entries are notes whose `type:`, tags or folder name say character / place / lore / group / object; details, connected entries, notes that link to them; circular relationship map; Add entry creates a note in the matching folder.
- **Sprints**: timer 10–60 min, optional note to count words in; logs `## ✍️ Sprint HH:MM` blocks to the daily note (`5.Journal/Daily` if present, else `Daily/`); daily goal, streak, 30-day bars.
- **Story decks**: pick a deck folder (each note a card, subfolders are piles); shuffle and deal, pin to lanes; board saved in `<deck>/Board.md` (app-owned); New card creates a note.
- Rules: nothing deleted; notes are only created or appended to; the two app-owned files are rewritten only if unchanged since loaded. `writing-apps/core.js` is the vault-apps core pointed at /home/user/Writing (storage key `gun.vault`) plus writing helpers.

## Calendar & Mail and Photos & Video (added 2026-12-16)
- **Calendar & Mail** (`apps/calmail/`): copy of the Content Calendar & Mail app showing only the Small Business Vault content calendar (Sunday letter, Threads, Pinterest, Metrics) plus Mail. Kept apart from the SymbioteOS copy: calendar items and saved mail filters live in `~/.config/gun-mail/data.json` (the browser preview uses localStorage `gun.calmail`), Bridge config in `~/.config/gun-mail/config.json`, keyring service `gun-mail`, helper copied to `~/.local/share/gun-mail/bridge_helper.py`. The six mail guardrails are unchanged. Export .ics writes `~/Downloads/content-calendar.ics`. "Load the Dec–Feb plan" seeds the calendar the first time.
- **Photos & Video** (`apps/media.html`): the SymbioteOS media client (Immich :2283, Jellyfin :8096 over the tailnet) with its own storage key `gun.media`.

## StoryDeck (added 2026-12-16, source `writing-apps/src/storydeck/`, build `python3 build.py storydeck`, copy to `apps/storydeck.html`)
- The StoryDeck product as an app: Draw (8 spreads incl. Masquerade, reversals 30%, 3D flip, notes per card), Card library (search, suit filters, card detail), My readings.
- Reads the deck from `WritingProjects/StoryDeck Printables/App/storydeck-cards.json` in the vault; falls back to the built-in copy (sample.json) if missing. Fixes the "The the" typo on display only.
- Save reading creates a new note `WritingProjects/StoryDeck Readings/<project>/<YYYY-MM-DD> <spread>.md` (front matter `type: storydeck-reading`, project, spread, date, cards). Never overwrites; "Add note" appends. Readings folder changeable on the My readings tab (localStorage `gun.storydeck.readings`).

## Build notes

- `python3 writing-apps/build.py bible decks manuscript publish sprints storydeck` writes `writing-apps/src/<app>/out/index.html`; copy each to `apps/<app>.html`.
- Other tabs (`calmail/`, `docs.html`, `drive.html`, `reader/`, `journal.html`, `clipper.html`, `workspace.html`) are copies of the matching apps in this folder.
- Install like Symbiote Hypha, then set the vault path (default `/home/user/Writing`).
