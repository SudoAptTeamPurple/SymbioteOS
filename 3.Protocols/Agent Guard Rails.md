---
type: protocol
status: prepared, not applied
created: 2026-12-17
updated: 2026-12-23
tags: [protocol, security, guardrails, agents, ai, nucleus]
---

# Agent Guard Rails

Applies to Nucleus, OpenCode, Claude, Proton Lumo, and any coding/research agent used with The Hive.

## Non-negotiable rules
- **No secrets in repo/vault**: no API keys, tokens, passwords, recovery codes, private keys, Bridge creds, `.env` values.
- **No private Work/Personal data in public repo**: no real tasks/journals/calendars/logs/chats/exports.
- **Human approval required** for destructive or credential-bearing actions (delete/overwrite, git push/reset, system config, network exposure, credential changes).
- **Membrane boundary**: do not leak data across Symbiote OS / Symbiote Colony / Work/Personal.
- **Verify before claiming**: mark unverified as `planned` or `verify on host`.

## Tool-specific
- **Claude/Lumo/cloud tools**: redact secrets and restricted Work/Personal or Cloud admin details.
- **OpenCode**: use least privilege; review diffs; small commits.
- **GitHub**: no secrets in issues/PRs/commits/releases; confirm remote/branch before push.

## Local-only files
`nucleus-state.json` (real), `brain-state.json`, chats/logs, real `.ics`, DB/uploads, key material.

## Per-account rules (Claude Code)
Full rule list, skills split and apply steps: `SymbioteOS-AD/guardrails/README.md`.

### Accounts

- **Account One (`symbioteos`)**: vault, server, admin. Strict deny list, ask-first on `sudo`, `apt`, `dnf`, `systemctl`, `git push`, `docker`, `podman`, firewall, backups.
- **Account Two (`creative`)**: writing, newsletter, brand, mail. No `sudo`, ask-first on anything that publishes, sends, shares or uploads, and folder fences that keep brands apart and keep the private folder out of posts.

### Rules that hold on both

1. The sandbox and Read deny rules are the wall; Bash rules and the hook are a second fence.
2. Agents can't edit their own settings or hooks.
3. No `git add -f`, no `git push --force`, no reading the keyring from the shell.
4. The vault's pre-commit check refuses files outside the `.gitignore` allow-list, secret-type files and key-shaped strings.
5. These rules cover Claude Code only. Separate accounts with home folders at mode 700 cover every agent.

### Status

- 2026-12-17: prepared on branch `claude/agent-guardrails`; git history checked on all branches, nothing to rotate. Not yet applied on any machine.
- 2026-12-18: checked against the vault's new folder layout (Archive/ in place of 7.Archive/, new Mail/ Contacts/ Calendar/ folders). Added an Edit block on Archive/, a check that stops contact and import/export files, and a fix for file names with characters like an em dash.

Related: [[SymbioteOS Master System]] · [[Protocols Index]]
