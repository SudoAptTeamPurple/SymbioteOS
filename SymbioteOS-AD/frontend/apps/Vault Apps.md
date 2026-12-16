---
type: reference
created: 2026-12-15
updated: 2026-12-16
status: inside-symbiote-notes
tags: [apps, symbioteos-ad, vault]
---

# Vault Apps

Seven small desktop tools that work on the SymbioteOS vault. Built 2026-12-15. They run as tabs inside
[[Symbiote Notes]] (sidebar **Apps**). Part of [[Apps Index]].

| App | What it touches in the vault |
|---|---|
| **Workspace** (project notebooks) | One folder per project under `Workspace/<name>/` (Overview, Tasks, Log, Sources, Notes, Chats). Chat and briefings use only the ticked sources; results are saved as new notes |
| **Journal** (daily check-in) | Creates `5.Journal/Daily/YYYY-MM-DD.md` from the Daily Template, fills empty Top 3 slots, appends `## ⚡ Check-in HH:MM` blocks (Mood n/5, Energy n/5), ticks Top 3 lines |
| **Protocol Runner** | Reads `3.Protocols/` and `2.Systems/` checklists; writes new run logs to `3.Protocols/Runs/` |
| **Network Phases** | Reads [[Network Phase Tracker]]; ticks single lines |
| **Clipper & inbox** | New notes in `0.Inbox/` or Clippings; audio plus a paired note in Audio Notes; moves notes between folders (never over an existing file) |
| **Mail Routing** | Ticks lines in the Proton Mail routing checklist in `2.Systems/`; creates and ticks a filter-status note; reads inbox senders read-only through the [[Content Calendar and Mail]] helper |
| **Project Tracker** | Read-only: [[Projects]], its mirror notes, and the SymbioteOS calendar export (`.ics`). Skips sections under an "archive" heading |

## Rules they all follow
- No outside network calls (system fonts, no libraries).
- Nothing deleted, no note rewritten. A tick re-reads the note first and changes only that line, and only if it is unchanged.
- Moves refuse to overwrite an existing file.

## How they're built
- Shared core: `core.js` (vault wrapper, boot, install banner, sample preview vault) and `core.css`.
- Per app: `src/<app>/` with `body.html`, `app.js`, `app.css`, `meta.json`, `sample.json`.
- `build.py` bundles each app into one `index.html`. Each app is also a standalone Claude artifact (desktop capability only).
- Inside Notes they load from Notes' `apps/*.html` in a frame and use Notes' file access; `core.js` detects this and hides its own install banner.
- **When an app changes, rebuild it and republish both its standalone artifact and the copy in Symbiote Notes.**

## Change log
- **2026-12-15**: Built in order: Journal, Protocol Runner, Network Phases, Clipper, Mail Routing, Project Tracker. Browser previews tested on a sample vault.
- **2026-12-15**: Standalone installs answered "Install cancelled" on the admin desktop, even with the same capabilities as the Mail app.
- **2026-12-15**: Moved inside [[Symbiote Notes]] as an Apps panel; tested saving a journal check-in through Notes' file access on a copy of the vault. Standalone versions kept in case installing starts working.
- **2026-12-16**: Orchid restyle and new icons for all six.
- **2026-12-16**: Added **Workspace**, a native project workspace (an outside tool, Open Notebook, was looked at and dropped because it can't be reached from the app). It is the first Apps tab and has its own sidebar button.
