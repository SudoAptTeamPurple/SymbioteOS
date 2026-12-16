---
type: reference
created: 2026-12-15
updated: 2026-12-16
status: installed
tags: [apps, symbioteos-ad, notes]
---

# Symbiote Notes

An original, Obsidian-style notes app for the admin desktop: the vault is a folder of plain Markdown files, with links
between notes. Part of [[Apps Index]].

## What it does
- **One vault: SymbioteOS** (the vault folder on the admin desktop; the path can be changed under Folders, and any other folder can still be opened).
  Opens `1.Home/Home.md` first. Templates come from `6.Templates/`. **Today** (Ctrl+D) writes
  `5.Journal/Daily/YYYY-MM-DD.md` from the Daily Template; `{{content}}` is left blank.
- Folders and file tree; drag a note onto a folder to move it; right-click to rename, show in file manager, or move to Trash.
- `[[Wiki links]]`, `[[Folder/Note|alias]]`, `[[Note#Heading]]`, image embeds. Typing `[[` suggests notes; clicking a link to a missing note creates it.
- Renaming a note (edit its title) renames the file and updates every link to it.
- Right panel: outline, backlinks ("Linked here") and unlinked mentions (Shift-click to link one).
- `#tags` and `tags:` frontmatter, full-text search, tag list.
- Shortcuts: quick open (Ctrl+O), new note (Ctrl+N), edit/read (Ctrl+E), search (Ctrl+Shift+F), graph (Ctrl+G), template (Ctrl+T).
- Edit, Split and Read modes; tick task boxes in Read mode; autosaves as you type.
- Picks up outside changes (another editor, Git, sync) on focus and every 8 seconds.
- Ignores dot-folders (`.git`, `.obsidian`, `.trash`), so the existing Obsidian vault opens as is.
- **Apps** button in the sidebar (above Graph and Quick open) opens the apps as tabs; Esc goes back to notes. Tabs: Workspace, Code, Docs & Sheets, Reader, Drive and the [[Vault Apps]]. **Workspace** and **Code** also have their own sidebar buttons.
- Notes shares its file access and its Claude access with the apps in the panel ([[Symbiote Code]], [[Docs and Sheets]], Workspace).

## Obsidian compatibility
- Callouts (`> [!tip] Title`, foldable `[!tip]-`), escaped `\|` links in tables, frontmatter shown as properties.
- Note embeds (`![[Note]]`, `![[Note#Heading]]`) and `.base` views: filters, formulas, sort, groupBy, limit; table, cards and list views.
- Templates with `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}`.

## Privacy
No network calls. Markdown rendering (marked 15.0.12) and HTML cleaning (DOMPurify 3.5.0) are bundled; fonts are system fonts.
Deleting moves a note to the system Trash. File access is the desktop permission granted on first open.

## Install on the admin desktop
1. In the Claude desktop app, open the Symbiote Notes artifact and choose **Install as app**.
2. Open Symbiote Notes, press **Open** next to the vault, and allow file access. It reopens the last vault after that.

In a browser it runs on a sample copy of the vault kept only in that browser.

## Source layout (in the artifact)
`index.html` · `app.js` (editor, vault, links) · `bases.js` (`.base` views) · `marked.min.js` · `purify.min.js` ·
`apps/*.html` (built [[Vault Apps]], [[Symbiote Drive]], [[Docs and Sheets]]), `apps/code/` ([[Symbiote Code]]), `apps/reader/` ([[Symbiote Reader]]). `app.js` exposes the desktop file API and Claude to the embedded apps.

## Change log
- **2026-12-15**: Created on request ("an Obsidian client or my own"): original design, not Obsidian's look.
- **2026-12-15**: Limited to the SymbioteOS vault only; the other two vaults were removed on request.
- **2026-12-15**: Install kept cancelling. Removed an unused `ui` capability (now desktop only) and made the Install button show its result. Install then succeeded on the admin desktop.
- **2026-12-15**: Added the **Apps** panel hosting the six [[Vault Apps]], because they would not install on their own.

- **2026-12-16**: Orchid restyle and new app icons (see [[Apps Index]]).
- **2026-12-16**: Added Code, Drive, Docs & Sheets, Workspace and Reader to the Apps panel. Notes now also declares Claude access for them.
- **2026-12-16**: A Browser tab was added and then removed on request (see [[Symbiote Browser]]).

## Known limits
- Backlinks panel is hidden on windows narrower than 1100 px.
- Fallback if the app misbehaves: open the same folder in Obsidian.
