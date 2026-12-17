# Symbiote Drive (Proton Drive client)

Built 16 Dec 2026. A Proton Drive file manager for SymbioteOS, in the orchid style. It lives in **Symbiote Notes → Apps → Drive** (Notes version 1797382272-7111), because standalone installs cancel on the desktop.

## How it works
It drives Proton's official command-line tool, `proton-drive` (released June 2026, source: github.com/ProtonDriveApps/sdk, `cli/`), with `--json` output. The app never talks to the network itself.

- Finds the tool at the saved path, `~/.local/bin`, `~/bin`, `/usr/local/bin`, `/usr/bin`, or via `bash -lc 'command -v proton-drive'`.
- If it's missing: download the linux/x64 build from proton.me/download/drive/cli (x64-baseline if "Illegal instruction"), then **Install from Downloads** copies it to `~/.local/bin/proton-drive` and runs `chmod 755`.
- Sign-in: `proton-drive auth login` (browser sign-in). Proton stores the session in the system keyring (libsecret, service `ch.proton.drive/drive-sdk-cli`).

## Features
My files, Shared with me, Shared by me, Computers (devices), Trash. Browse folders, filter, upload (picker or drag and drop, staged in `~/.cache/symbiote-drive/staging`, removed after; or "Upload from a path" for big files and folders), download to `~/Downloads/Proton Drive` (never overwrites, never opens), rename, move (within My files), move to trash with Undo, restore, delete for good, empty trash, public links (create, change role/expiry/password, turn off), details.

Node paths use node ids (`/my-files/<uid>`), which the CLI accepts, so names with odd characters are safe.

## Guardrails
1. Runs only `proton-drive` (plus one `chmod` when installing it), with argument lists, never a shell command line.
2. No outside network calls from the app; system fonts only.
3. Sign-in is held in the keyring by Proton's tool, never in a plain file.
4. Delete for good and Empty trash need a button press in a warning dialog. Trash has Undo.
5. Downloads go to a folder and are never opened; name clashes get a new name.
6. Upload name clashes follow an explicit rule you pick (default: keep both).

Not in v1: inviting people to shares, accepting invitations, Photos and albums, sync/mount (the CLI has none).

## Files
- `src/` app.js, app.css, body.html, build.py , core.css, icons.js (run `python3 build.py`; output in out/index.html)
- `drive.html`: built single file, same as Notes' `apps/drive.html`
- `test/`: fake CLI + Playwright test used to check every command's arguments

Status: tested against a fake CLI and in browser preview. Not yet confirmed on the desktop with the real CLI.

## Build notes

- `python3 src/build.py` writes `src/out/index.html`; copy it to `drive.html` and to `symbiote-notes/apps/drive.html`.
- Needs Proton's official `proton-drive` CLI on the desktop. Test: `test/test.js` with `test/fake-proton-drive` on PATH.
