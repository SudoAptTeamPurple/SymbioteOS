---
type: protocol
created: 2026-12-23
tags: [protocol, inbox]
---

# Inbox Processing Protocol

## Purpose
Capture fast, then route safely into the correct Hive vault.

## Steps
1. Capture the item in `0.Inbox/Inbox.md` (no secrets, no private Work/Personal details in public repo).
2. Assign fields: `vault`, `area` (if Work/Personal), `urgency`, `energy`, `due`, `status`.
3. Route:
   - **Symbiote OS**: code/docs/build/tooling.
   - **Symbiote Colony**: server/network/services/backups/Colony.
   - **Work/Personal**: human planning/tasks (keep real content in private vault).
4. If sensitive/private, move to the private Work/Personal vault instead of committing.
5. Review weekly; close or archive stale items.

## Nucleus assist
Nucleus may summarize/prioritize, but humans approve destructive/credential-bearing actions.
