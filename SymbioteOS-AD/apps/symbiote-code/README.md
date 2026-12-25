# Symbiote Genome

Called Symbiote Code until 2026-12-24. The folder, the app id and the settings keep the old name, so an installed app updates in place.

A SymbioteOS code editor for the desktop, built with VSCodium as a reference only (not a fork). Follows the brand kit: dark, purple, gold only at a confirm step.

- Live app: (private link removed) . The artifact is the live copy; this folder is its source as of 16 Dec 2026.
- Capabilities: desktop (full-access: files, terminal, running Copilot and git), sample (Claude chat).

## Where it runs on the desktop
Standalone install cancels on the desktop (like the vault apps), so since 16 Dec 2026 it runs as the **Code** tab in Symbiote Hypha's Apps panel (Notes artifact files apps/code/*). Notes exposes window.__sosDk and window.__sosSample (Notes now declares sample too). When changing Code, republish both the standalone artifact and Notes' apps/code/ copy.

The desktop package (`../desktop`) installs it as its own app on RHEL.

## What it has
- Monaco editor (the editor core of VS Code/VSCodium, MIT) with syntax highlighting for ~80 languages, minimap, sticky scroll, multi-cursor, find/replace, F1 editor commands.
- Explorer (new file/folder, rename, move to Trash, open in terminal), tabs with unsaved markers, Ctrl+P go to file, Ctrl+Shift+P commands, Ctrl+Shift+F search (grep), reloads files changed by other programs, warns before overwriting a file changed on disk.
- Source control: branch, changes, stage/unstage, diff against HEAD, commit, pull, push, AI-written commit messages. GitHub: sign in with `gh`, clone, push after a confirm step, merge, open a pull request.
- Terminal (xterm.js on a real shell), with one-click launchers for Claude Code and GitHub Copilot CLI.
- **GitHub Copilot**: inline ghost-text suggestions via GitHub's official `@github/copilot-language-server` (LSP over stdio), run as `npx -y @github/copilot-language-server@latest --stdio` through `bash -lic` (both changeable in Settings). Sign in with GitHub device code from the Copilot view. Needs Node.js 20.8+.
- **Notes** (desktop package): Symbiote Hypha opens beside the editor with Ctrl+Shift+N; answers and selections can be saved as notes.
- **RHEL AI** (desktop package): the chat panel, Ctrl+I edits and commit messages can use Red Hat's `goose`. It sees only what is sent with the question and cannot run anything. Asks before the first question.
- **Claude** (in the Claude app): chat panel that sees the open file and selection and can list/read/search files in the open folder; code blocks get Copy, Insert and Apply (always a diff first). Ctrl+I edits the selection or file from an instruction and shows a diff to accept. Quick actions: Explain, Find bugs, Improve, Write tests, Add comments.
- Default folder: your home folder; vault folders are quick picks in Open folder. Browser preview runs on sample files.

## Files
index.html, app.js, app.css, icons.js (shared orchid icons + new `code` icon), monaco.js/.css + editor.worker.js (Monaco 0.58.0 bundle), xterm.js/.css (xterm 6.0.0). build/ has the esbuild entries and build.sh.

## Tested
16 Dec 2026 in headless Chromium: preview, quick open, search; with a mocked desktop API: real Copilot language server 1.580.3 started, initialize/checkStatus worked, sign-in reached GitHub (blocked by the test sandbox network, so not completed), git status/changes worked. Not yet tried on the desktop.

## Build notes

- `cd build && bash build.sh` reinstalls Monaco 0.58.0 and xterm 6.0.0 from npm and rebuilds `monaco.js`, `editor.worker.js`, `xterm.js` and `xterm.css` with esbuild (needs Node 18+).
- `index.html`, `app.js`, `app.css` and `icons.js` need no build. The same files run as the Code tab in Symbiote Hypha.
