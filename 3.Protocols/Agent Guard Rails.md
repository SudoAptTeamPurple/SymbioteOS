---
type: protocol
status: active
created: 2026-12-16
updated: 2026-12-22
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
