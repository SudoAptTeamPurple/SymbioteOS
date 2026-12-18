---
type: protocol
created: 2026-12-17
updated: 2026-12-18
status: prepared, not applied
tags: [protocol, security, agents]
---

# Agent Guard Rails

Rules that keep AI agents away from secrets, private writing and risky commands, set up per Linux account.
Full rule list, skills split and apply steps: `SymbioteOS-AD/guardrails/README.md`.

## Accounts

- **Account One (`symbioteos`)**: vault, server, admin. Strict deny list, ask-first on `sudo`, `apt`, `systemctl`, `git push`, `docker`, firewall, backups.
- **Account Two (`creative`)**: writing, newsletter, brand, mail. No `sudo`, ask-first on anything that publishes, sends, shares or uploads, and folder fences that keep brands apart and keep the private folder out of posts.

## Rules that hold on both

1. The sandbox and Read deny rules are the wall; Bash rules and the hook are a second fence.
2. Agents can't edit their own settings or hooks.
3. No `git add -f`, no `git push --force`, no reading the keyring from the shell.
4. The vault's pre-commit check refuses files outside the `.gitignore` allow-list, secret-type files and key-shaped strings.
5. These rules cover Claude Code only. Separate accounts with home folders at mode 700 cover every agent.

## Status

- 2026-12-17: prepared on branch `claude/agent-guardrails`; git history checked on all branches, nothing to rotate. Not yet applied on any machine.
- 2026-12-18: checked against the vault's new folder layout (Archive/ in place of 7.Archive/, new Mail/ Contacts/ Calendar/ folders). Added an Edit block on Archive/, a check that stops contact and import/export files, and a fix for file names with characters like an em dash.

Related: [[SymbioteOS Master System]] · [[Protocols Index]]
