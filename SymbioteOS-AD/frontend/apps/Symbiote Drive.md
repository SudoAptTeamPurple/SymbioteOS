---
type: reference
created: 2026-12-16
updated: 2026-12-16
status: inside-symbiote-notes
tags: [apps, symbioteos-ad, proton]
---

# Symbiote Drive

A Proton Drive client. Runs as the **Drive** tab inside [[Symbiote Notes]] (Apps). Part of [[Apps Index]].

## What it does
- Wraps Proton's official `proton-drive` command-line tool (with `--json`): My files, Shared with me, Shared by me,
  Devices and Trash; browse, upload, download, rename, move, new folder, trash and restore.
- Finds the tool in `~/.local/bin`, `~/bin`, `/usr/local/bin`, `/usr/bin` or the login shell's PATH. The sign-in session
  stays in the system keyring.

## Guardrails
- Runs only `proton-drive` (plus one `chmod` when installing it), always with argument lists, never through a shell.
- No network calls of its own. Deleting for good and emptying Trash ask first.
- Downloads go to `~/Downloads/Proton Drive` and never overwrite a file.

## Change log
- **2026-12-16**: Built as a Notes tab (standalone installs cancel on the admin desktop).

## Known limits
- No sync or mount (the tool has none). No invitations, Photos or albums yet.
- Tested against a fake `proton-drive`; first real use not yet confirmed.
