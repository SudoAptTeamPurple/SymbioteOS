# Symbiote Hypha

Called Symbiote Notes until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

An original, Obsidian-style notes app for the desktop: a folder of plain Markdown files on your computer, with links between notes.

- Live app: (private link removed) . The artifact is the live copy; this folder is its source as of 15 Dec 2026.
- Capabilities: desktop (full-access, to read and write the notes folder), ui.

## What it does
- One vault: **SymbioteOS** = `/home/user/SymioteOSSystem` (path changeable under Folders; any other folder can still be opened). Small Business Vault and LifeOS were removed on 15 Dec 2026 on request. Opens `1.Home/Home.md` first, templates come from `6.Templates/`, Today (Ctrl+D) writes `5.Journal/Daily/YYYY-MM-DD.md` from `Daily Template`. `{{content}}` in a template is left blank. The browser preview mirrors the folder's layout and small index notes; big notes are stubs there.
- Notes are `.md` files in a folder you choose (default `~/Notes`). Folders, file tree, drag a note onto a folder to move it, right-click for rename / show in file manager / move to Trash.
- `[[Wiki links]]`, `[[Folder/Note|alias]]`, `[[Note#Heading]]`, image embeds `![[pic.png]]`. Typing `[[` suggests notes. Clicking a link to a note that doesn't exist creates it.
- Renaming a note (edit its title) renames the file and updates every link to it.
- Right panel: outline, backlinks ("Linked here") and unlinked mentions (Shift-click to turn one into a link).
- #tags (and `tags:` in front matter), full-text search, tag list.
- Daily notes in `5.Journal/Daily/` when that folder exists, else `Daily/`, (Ctrl+D), quick open/create (Ctrl+O), new note (Ctrl+N), edit/read toggle (Ctrl+E), search (Ctrl+Shift+F), graph (Ctrl+G).
- Edit, Split and Read modes; tick task boxes in Read mode. Autosaves as you type.
- Picks up changes made outside the app (another editor, sync) when the window gets focus and every 8 seconds.
- Ignores dot-folders (`.git`, `.obsidian`, `.trash`), so an existing Obsidian vault folder opens as is.
- **Ask RHEL AI** (desktop package): asks Red Hat's `goose` about the open note, after a confirm step. Answers can be added to the note or kept as a new one.
- **GitHub tab** (desktop package): commit chosen notes, get changes, send. Hidden files are left out.
- No network calls by the app itself: Markdown (marked 15.0.12) and HTML cleaning (DOMPurify 3.5.0) are bundled, fonts are system fonts, or the brand fonts in the desktop package. Deleting moves to the system Trash.

## Obsidian compatibility
- Callouts (`> [!tip] Title`, foldable `[!tip]-`), escaped `\|` links in tables, front matter shown as properties.
- Note embeds `![[Note]]` / `![[Note#Heading]]` and `.base` views `![[X.base#View]]` (bases.js: filters, formulas, sort, groupBy, limit; table, cards and list views; file.inFolder/hasTag/hasLink, today(), date(), duration math like `today() + "7d"`).
- Templates: notes in a `Templates` folder, inserted with the Template button or Ctrl+T; `{{title}}`, `{{date}}`, `{{time}}`, `{{date:FORMAT}}`.

## Install on the desktop

On RHEL, use the package in `../desktop`. As a Claude app instead:

1. In the Claude desktop app, open the artifact link, then Install as app.
2. Open Symbiote Hypha from your apps, press Open next to a vault (change its path first if you like) and allow file access when asked. After that it reopens the last vault you used.

In a browser it runs on a sample copy of the SymbioteOS vault kept only in that browser.

## Build notes

- No build step. `index.html`, `app.js`, `bases.js`, `icons.js` and the bundled `marked.min.js` / `purify.min.js` are the app.
- `apps/*.html` are built copies of the tabs: vault apps (`../vault-apps`), Drive (`../proton-drive`), Docs (`../docs-sheets`), Reader (`../ebook-reader`), Browser (`../symbiote-browser/notes-tab`). Rebuild the tab there, then copy its output here.
- Install: publish this folder as a multi-file Claude artifact (capabilities: desktop full-access, ui), then **Install as app** in the Claude desktop app. Set the vault path on the welcome screen.
