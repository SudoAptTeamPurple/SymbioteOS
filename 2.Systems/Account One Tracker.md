---
type: tracker
project: "[[SymbioteOS Master System]]"
created: 2026-11-29
tags: [tracker, account-one, server]
---

# Account One Tracker

Working checklist for Account One (server services & operational storage).
Source: [[Account One Setup]] (archived in `7.Archive/prior-generation/`).

## Current status
- [x] Account One concept defined (separate from root, admin desktop, Account Two, Toxin, GhostOS)
- [ ] Hardware/server inventory recorded
- [ ] Server OS installed & hardened
- [ ] Private network up
- [ ] Email / aliases designed
- [ ] Core services deployed

## Gate 1 — Private network FIRST (before anything server-side)
Order per blueprint: **Tailscale first**, standalone WireGuard second. Rationale below.

- [ ] Install Tailscale on server + enroll Admin desktop (managed admin path)
- [ ] Plan distinct, non-overlapping address ranges for Tailscale vs WireGuard
- [ ] Install standalone WireGuard as separate direct/recovery tunnel (own keys, own subnet)
- [ ] Firewall: rules independent for Tailscale / WireGuard / public iface; deny all inbound by default; no public SSH
- [ ] If standalone WG faces Internet: expose only its UDP listener
- [ ] Private DNS names for Account One services (split DNS; Firefox DoH must not leak private names)
- [ ] Verify: approved desktop administers server; unapproved device cannot reach private services
- [ ] Keep out-of-band (local console) access while touching VPN/firewall

Private name convention (from blueprint):
```
symbiote-server.internal
nextcloud.account-one.internal
jellyfin.account-one.internal
immich.account-one.internal
open-webui.account-one.internal
ollama.account-one.internal
```

## Gate 2 — Email for Account One
Design decision recorded: Account One needs its own mail identity, distinct from Account Two.
Plan: Proton aliases/simplelogin-style aliases per service (one alias per service = revocable), Bridge stays desktop-only.

- [ ] Decide alias scheme: one alias per service (e.g. immich@, jellyfin@...) vs domain catch-all
- [ ] Create Account One aliases (NOT reusing Account Two addresses)
- [ ] Record alias→service mapping (in password manager, not in vault)
- [ ] Test send/receive via desktop Bridge client
- [ ] Confirm phone/Toxin has NO Account One mail access

## Gate 3 — Server base (after network proven)
> [!note] 2026-11-30: Nextcloud dropped from the baseline (files via Proton Drive CLI). See [[Services Stack]].

- [ ] Minimal OS, full-disk encryption, auto security updates, NTP
- [ ] Non-root account, key-only SSH, sudo restricted
- [ ] Storage classes /srv/hybridcloud/*
- [ ] Encrypted backups with tested restore BEFORE apps
- [ ] Then: Nextcloud/CalDAV, Immich, Jellyfin, Ollama/Open WebUI

## Order summary (this week)
1. Tailscale on server + desktop → verify admin path
2. Standalone WireGuard + address plan + firewall
3. Private DNS names
4. Then alias design + server hardening
