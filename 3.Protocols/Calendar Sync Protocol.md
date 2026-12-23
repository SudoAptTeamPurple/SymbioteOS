---
type: protocol
created: 2026-12-23
tags: [protocol, calendar]
---

# Calendar Sync Protocol (Template)

## Goal
Keep calendar signals useful without leaking private data.

## Rules
- Do not commit real `.ics` files, personal calendars, or account identifiers.
- Work/Personal calendar data stays in the private/local vault.
- Symbiote Colony calendar/service docs record only sanitized configuration patterns.

## Template
- Calendar source: `<private source>`
- Sync path: `<approved local path>`
- Visibility: private/local
- Review cadence: weekly
- Last verified: `YYYY-MM-DD` (only when actually verified)

## Nucleus
Nucleus may reference schedule state locally; public notes contain templates/placeholders only.
