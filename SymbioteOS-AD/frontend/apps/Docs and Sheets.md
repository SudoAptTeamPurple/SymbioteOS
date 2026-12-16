---
type: reference
created: 2026-12-16
updated: 2026-12-16
status: inside-symbiote-notes
tags: [apps, symbioteos-ad, proton]
---

# Docs and Sheets

A Markdown document editor and a spreadsheet editor with Claude, saving to Proton Drive. Runs as the
**Docs & Sheets** tab inside [[Symbiote Notes]] (Apps). Part of [[Apps Index]].

## What it does
- **Docs**: Markdown with live preview (Split / Write / Read), formatting bar, word count, autosave.
- **Sheets**: `.xlsx` (several sheets, formulas kept) and `.csv`, with its own formula engine (SUM, IF, VLOOKUP and others),
  keyboard editing, copy/paste with other spreadsheets, undo/redo, sort.
- **Claude**: draft, improve, shorten, summarize; for sheets explain, build a table, write a formula, check for problems.
  Nothing changes until you press Insert, Replace, Put or Paste.
- **Proton Drive**: save uploads a new revision through the [[Symbiote Drive|Drive]] tab's `proton-drive` tool; browse and open
  `.md`, `.txt`, `.csv`, `.xlsx` from Drive. Native Proton Docs and Sheets open in the browser.

## Why it works this way
Proton has no public API for Proton Docs or Sheets, and its Drive tool skips them on download; Proton Docs and Sheets
do import and export Markdown, CSV and `.xlsx`.

## Change log
- **2026-12-16**: Built as a Notes tab; tested in preview and against a fake desktop and fake `proton-drive`.

## Known limits
- The browser link format for native Proton Docs and Sheets is a best guess; "Open Proton Drive" is the fallback.
