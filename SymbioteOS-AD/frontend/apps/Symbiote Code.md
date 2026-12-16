---
type: reference
created: 2026-12-16
updated: 2026-12-16
status: inside-symbiote-notes
tags: [apps, symbioteos-ad, code]
---

# Symbiote Code

A code editor in the spirit of VSCodium (used as a reference only; not a fork or build of it), with GitHub Copilot and
Claude. Runs as the **Code** tab inside [[Symbiote Notes]] (also a **Code** button in Notes' sidebar). Part of [[Apps Index]].

## What it does
- Monaco editor (0.58.0, trimmed bundle) with file tree, tabs, search, and a terminal (xterm 6.0.0).
- **GitHub Copilot**: runs GitHub's official `@github/copilot-language-server` over stdio and shows inline completions;
  device-code sign-in. Needs Node 20.8 or newer.
- **Claude**: chat with read-only tools (list, read and search files inside the open folder) and Ctrl+I edits shown as a diff
  to accept or reject. Terminal launchers for Claude Code (`claude`) and Copilot CLI (`copilot`).
- Default workspace is the home folder; settings stay in the app's local storage.

## Change log
- **2026-12-16**: Built as its own installable app. The standalone install answered "Install cancelled" on the admin desktop,
  so it moved into Symbiote Notes as the first Apps tab.

## Known limits
- Copilot sign-in and completions not yet confirmed on the admin desktop.
