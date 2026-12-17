# Symbiote Docs & Sheets

Built 16 Dec 2026. A Markdown document editor and a spreadsheet editor with Claude built in, saving to Proton Drive. It lives in **Symbiote Notes → Apps → Docs & Sheets** (Notes version 1797391199-3c2a), because standalone installs cancel on the desktop.

## Why it works this way
Proton has no public API for Proton Docs or Sheets, and Proton's `proton-drive` tool skips them on download. Proton Docs and Sheets do import and export Markdown, .docx, CSV and .xlsx, so this app edits those formats and keeps them in your Drive. Native Proton Docs and Sheets are listed in the Proton Drive view and open in your browser (link format `docs.proton.me/doc|sheet?mode=open&volumeId=…&linkId=…`, a best guess; "Open Proton Drive" is always there as a fallback).

## Features
- **Docs**: Markdown with a live preview (Split / Write / Read), formatting bar (bold, italic, headings, lists, checklists, quotes, links, tables), word count, autosave.
- **Sheets**: .xlsx (several sheets, formulas kept, cached values written so other apps show results) and .csv (one sheet). Formulas: SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, COUNTBLANK, MEDIAN, PRODUCT, ROUND/UP/DOWN, ABS, SQRT, POWER, MOD, INT, IF, IFERROR, AND, OR, NOT, CONCAT, TEXTJOIN, LEN, UPPER, LOWER, TRIM, LEFT, RIGHT, MID, SUMIF, COUNTIF, AVERAGEIF, VLOOKUP, TODAY, NOW, PI, RAND; refs like A1, $A$1, A1:B9, Sheet2!A1. Keyboard editing, drag/shift selection with sum/average, copy/paste with other spreadsheets, undo/redo, insert/delete rows and columns, sort, "Sum below".
- **Claude** (borrowed from Notes): Docs: draft from notes, improve selection, shorten, summarize, continue, fix spelling; Sheets: explain, make a table (paste or new sheet), write a formula (put in cell), check for problems, summarize numbers; plus free questions. Nothing changes until you press Insert / Replace / Put / Paste.
- **Proton Drive**: Save to Proton Drive uploads to the chosen folder (`--file-conflict-strategy create-new-revision`, so re-saving adds a new version). Browse My files and open .md/.txt/.csv/.xlsx: they download to a temp folder and a copy lands in the documents folder; saving uploads back to the folder it came from.

## Guardrails
1. Runs only `proton-drive` with argument lists (found where the Drive tab found it, or `~/.local/bin`, `~/bin`, `/usr/local/bin`, `/usr/bin`). Sign-in is handled by the Drive tab and kept in the keyring.
2. No network calls of its own; system fonts; marked + DOMPurify come from Notes.
3. Edits only files in its documents folder (default `~/Documents/Symbiote Docs`); imports and downloads are copies. Never deletes your files (only its own temp download folder).
4. Claude sees the document only when you ask.
5. Settings in localStorage `symbiote-docs.v1`.

## Files
- `src/`: app.js, calc.js (formula engine), office.js (zip/xlsx/csv), app.css, core.css, body.html, icons.js (Notes' icons.js with the `docs` icon). `python3 src/build.py` writes `src/out/docs.html`.
- `docs.html`: built file, same as Notes' `apps/docs.html`.
- `test/`: Playwright tests (preview, and a fake desktop + fake proton-drive that checks the CLI arguments).

Status: tested in browser preview and against a fake desktop API and fake proton-drive. Not yet confirmed on the desktop with the real tool.

## Build notes

- `python3 src/build.py` writes `src/out/docs.html`; copy it to `docs.html` and to `symbiote-notes/apps/docs.html`.
- Tests: `test/preview-test.js` and `test/fake-desktop-test.js` (Playwright).
