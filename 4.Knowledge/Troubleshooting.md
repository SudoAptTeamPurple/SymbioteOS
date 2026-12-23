---
type: reference
created: 2026-12-23
tags: [troubleshooting]
---

# Troubleshooting

## Rule
Do not guess. Verify on host, record actual output/state, and keep secrets out of notes.

## Common checks
- **Repo drift:** `git status`, `git remote -v`, compare README/install/manifest.
- **Installer:** `bash symbiote-install.sh list` / `--help` / `--dry-run` (when supported).
- **Nucleus app:** `npm run check` in `symbiote-nucleus`; confirm Node/npm versions.
- **Cloud app (dev):** `python manage.py check`, migrations applied, `.env` not committed, DB/uploads ignored.
- **Tailscale/Tendrils:** verify tailnet status and service bind addresses (tailnet/loopback only).
- **Docs safety:** scan for tokens/keys/passwords/logs/chats/ics/state files before commit.

## Escalate/stop when
- secrets may be exposed
- command is destructive/irreversible
- network exposure is unclear
- backup/restore has not been tested
