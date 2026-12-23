---
type: reference
created: 2026-12-23
tags: [components, colony]
---

# Colony (Symbiote Colony) — Component Status

## Status
**Dev starter / not production-ready.** Verify before any deployment.

## What it is
Symbiote Colony is the cloud vault and dashboard domain (services on Hostcore, seen through one membrane-guarded interface). The current codebase reference is the Django "Haven" starter (`symbioteos-cloud`) in a separate repo.

## Current starter capabilities (from cloud repo README)
- Accounts, private file storage, revocable share links
- Personal calendar and contacts
- Group chat rooms for invited accounts
- Daily todo, journal, morning brief
- Proton Mail Bridge read-only inbox (local Bridge)
- Notes, Haven Office docs/sheets (basic), clipper, project/protocol tools

## Hardening required before network exposure
- Strong `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=0`, strict allowed hosts
- HTTPS/TLS, production DB/storage, backups, monitoring
- Upload scanning/rate limiting/auth hardening
- Keep Bridge credentials in env/secret store only
- Never expose dev server publicly

## Membrane rules
- Remora access only to approved services.
- No admin credentials on Remora.
- No public bind by default; prefer Tendrils/loopback.
