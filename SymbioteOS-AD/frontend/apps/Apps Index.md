---
type: index
created: 2026-12-15
updated: 2026-12-15
tags: [index, apps, symbioteos-ad]
---

# Apps Index

Desktop apps built for the admin desktop with Claude. Each one is a Claude artifact installed with
**Install as app**; the artifact is the live source and these notes are its documentation (README + change log).
Source files are not mirrored in Git.

| App | What it is | Status (2026-12-15) |
|---|---|---|
| [[Symbiote Notes]] | Obsidian-style Markdown editor for this vault, with an **Apps** panel | Installed on the admin desktop |
| [[Vault Apps]] | Six small tools (Journal, Protocol Runner, Network Phases, Clipper, Mail Routing, Project Tracker), run inside Symbiote Notes | Inside Notes; standalone installs fail |
| [[Content Calendar and Mail]] | Three calendars plus a Proton inbox through Proton Mail Bridge on `127.0.0.1` | Installed; first real Bridge connection not yet confirmed |

## Rules every app follows
- **No outside network calls**: bundled libraries, system fonts, no analytics (one known gap, see [[Content Calendar and Mail]]).
- **Never delete or rewrite notes.** Apps create notes, append, or tick one `- [ ]` line after re-reading it.
- **No secrets in the apps or in Git.** Passwords stay in the system keyring.

## Updating these notes
When an app changes, add a dated line to its **Change log** and update its **Status**. The catalogue in the root
`README.md` refreshes on its own (see `SymbioteOS-AD/README.md`, Docs automation).
