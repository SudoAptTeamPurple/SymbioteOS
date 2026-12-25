# SymbioteOS vault apps

Six small desktop apps for the SymbioteOS vault (`/home/user/SymioteOSSystem` on the desktop). Each one is a Claude artifact you install with Install as app. Built 15 Dec 2026.

| App | Artifact | What it touches in the vault |
|---|---|---|
| Journal (daily check-in) | (private link removed) | Creates `5.Journal/Daily/YYYY-MM-DD.md` from the Daily Template, fills empty Top 3 slots, appends `## ⚡ Check-in` blocks, ticks Top 3 lines |
| Protocol Runner | (private link removed) | Reads 3.Protocols and 2.Systems; writes new run logs to `3.Protocols/Runs/` |
| Network Phases | (private link removed) | Reads `2.Systems/Network Phase Tracker.md`; ticks single lines |
| Clipper & inbox | (private link removed) | New notes in `0.Inbox` / `Clippings`; audio + paired note in `Audio Notes`; moves notes between folders (never over an existing file) |
| Mail Routing | (private link removed) | Ticks lines in `2.Systems/Proton Mail Routing Checklist.md`; creates and ticks `Proton Mail Routing — Filter Status.md`; reads inbox senders read-only via the Mail app's helper |
| Project Tracker | (private link removed) | Read-only: `1.Home/Projects.md`, mirror notes, `~/Downloads/symbioteos-projects.ics` |

Rules all six follow: no outside network calls (system fonts, no libraries), nothing deleted, no note rewritten. A tick re-reads the note first and changes only that line, and only if it's unchanged.

Source: `core.js` + `core.css` (shared), `src/<app>/` (per app), `build.py` builds each into one index.html (`*.html` here are the built copies).

## Inside Symbiote Hypha (15 Dec 2026)
New artifacts kept failing to install on the desktop ("Install cancelled"), so all six were also added to Symbiote Hypha (version 1797378014-eb52) as an **Apps** button in its sidebar. They load from `apps/*.html` in the Notes artifact in a frame and use Notes' file access (`window.__sosDk`). core.js detects this (EMB) and skips its own icon and install banner.

## Orchid restyle (16 Dec 2026)
All eight apps (these six, Symbiote Hypha, Content Calendar & Mail) use the orchid palette from the wallpaper: berry #85004F, wine #5E0035, plum #3A0033, indigo #1F1330, orchid violet, red accent. Icons are drawn by `icons.js` (shared; PNG copies in `apps/icons/`). Content Calendar & Mail now shows only the SymbioteOS calendar plus Mail; the Small Business Vault and LifeOS data is still stored, just hidden. It also no longer loads Google Fonts.

## Workspace (16 Dec 2026)
A seventh vault app, **Workspace**, built natively (no Open Notebook): project notebooks stored as plain Markdown in `Workspace/<project>/` (Overview, Tasks, Log, Sources/, Notes/, Chats/). Sources are pointers to vault notes (read live) or pasted text; Chat and Studio (briefing, FAQ, timeline, study guide, next steps, gaps) use Claude through Notes' sample capability, only over the ticked sources, and results are saved as new notes. Never deletes or rewrites: files are created, Log/Tasks appended, a task tick or status change edits one unchanged line. Source: `src/workspace/`; build with `python3 build.py src/workspace`. It is the first tab in Notes' Apps panel and has a Workspace button in Notes' sidebar (Notes version 1797393606-be4f).

## Build notes

- `python3 build.py src/journal src/protocols src/network src/clipper src/mailroute src/projects src/workspace` writes `src/<app>/out/index.html` from `core.css`, `icons.js`, `core.js` and each app's `meta.json`, `body.html`, `app.js`, `sample.json`.
- The top-level `*.html` files are the built copies; Notes uses the same files under `symbiote-notes/apps/`.
