---
type: index
created: 2026-12-15
updated: 2026-12-16
tags: [index, apps, symbioteos-ad]
---

# Apps Index

Desktop apps built for the admin desktop with Claude. Each one is a Claude artifact installed with
**Install as app**; the artifact is the live source and these notes are its documentation (README + change log).
Source files are not mirrored in Git.

| App | What it is | Status (2026-12-16) |
|---|---|---|
| [[Symbiote Notes]] | Obsidian-style Markdown editor for this vault, with an **Apps** panel | Installed on the admin desktop |
| [[Vault Apps]] | Seven small tools (Workspace, Journal, Protocol Runner, Network Phases, Clipper, Mail Routing, Project Tracker), run inside Symbiote Notes | Inside Notes; standalone installs fail |
| [[Symbiote Code]] | Code editor with GitHub Copilot and Claude, inside Symbiote Notes | Inside Notes; Copilot sign-in not yet confirmed |
| [[Symbiote Drive]] | Proton Drive client over Proton's `proton-drive` tool, inside Symbiote Notes | Inside Notes; first real use not yet confirmed |
| [[Docs and Sheets]] | Markdown docs and spreadsheets with Claude, saved to Proton Drive, inside Symbiote Notes | Inside Notes; not yet confirmed on the admin desktop |
| [[Symbiote Reader]] | Ebook reader that reads aloud with on-device Piper voices, inside Symbiote Notes | Inside Notes; first voice played on the admin desktop failed (voice made for newer Piper), others not yet confirmed |
| [[Symbiote Browser]] | Firefox ESR based browser tuned for Tailscale, WireGuard and Proton VPN | Removed on request 2026-12-16 |
| [[Content Calendar and Mail]] | Three calendars plus a Proton inbox through Proton Mail Bridge on `127.0.0.1` | Installed; first real Bridge connection not yet confirmed |

## Rules every app follows
- **No outside network calls**: bundled libraries, system fonts, no analytics (one known gap, see [[Content Calendar and Mail]]).
- **Never delete or rewrite notes.** Apps create notes, append, or tick one `- [ ]` line after re-reading it.
- **No secrets in the apps or in Git.** Passwords stay in the system keyring.

## Look
Since 2026-12-16 every app uses the orchid palette from the SymbioteOS wallpaper (plum `#3a0033`, indigo `#1f1330`,
berry `#c41f80` / `#85004f`, violet) and shares one icon set drawn in code (a plum tile with mycelium strands, a glowing
node and one glyph per app).

## Updating these notes
When an app changes, add a dated line to its **Change log** and update its **Status**. The catalogue in the root
`README.md` refreshes on its own (see `SymbioteOS-AD/README.md`, Docs automation).
