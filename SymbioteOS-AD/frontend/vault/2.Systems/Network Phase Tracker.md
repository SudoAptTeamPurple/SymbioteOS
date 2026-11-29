---
type: tracker
project: "[[SymbioteOS System]]"
created: 2026-11-29
tags: [tracker, network, vpn, phase-3]
---

# Network Phase Tracker

Live checklist for Phase 3 ("Configure Tailscale and WireGuard") and adjacent
network tasks, extracted from [[3.Protocols/HybridCloudConsole/SymbioteOS/Implementation Guide|Implementation Guide]].
Canonical blueprint: [[3.Protocols/HybridCloudConsole/README|HybridCloudConsole README]].

## Where I am
- ✅ Accounts One & Two defined ([[3.Protocols/HybridCloudConsole/SymbioteOS/Account One Setup|Account One]], [[3.Protocols/HybridCloudConsole/SymbioteOS/Account Two Setup|Account Two]])
- ✅ Proton Mail Bridge on Admin desktop only (Phase 6 exit condition)
- ⏸️ Phone / [[3.Protocols/HybridCloudConsole/SymbioteOS/Toxin Setup|Toxin]] deliberately last (Phase 9)

## Phase 3 — Tailscale & WireGuard (critical path)
- [ ] Install Tailscale + standalone WireGuard on **server** and Admin desktop
- [ ] Enroll only approved devices in Tailscale; least-privilege access rules
- [ ] Separate WireGuard keys per peer — private keys off Git, notes, shared storage
- [ ] Record distinct, non-overlapping address ranges, routes, DNS, firewall rules for **both** VPNs
- [ ] Split routing by default; no exit node unless explicitly required
- [ ] SSH/services unreachable from public Internet
- [ ] If standalone WG accepts Internet: expose only its UDP listener
- [ ] Host firewall rules independent for each VPN + public interface
- [ ] Tailscale as sole admin path first; test WireGuard separately before running both
- [ ] If both active: verify routes, DNS, access control, recovery on disconnect
- [ ] Approved desktop can administer server; unapproved device cannot reach private services
- [ ] Out-of-band (local console) recovery available while changing VPN/firewall

## Private DNS naming (same session as Phase 3)
- [ ] Choose private DNS suffix + names (`immich.internal`, `media.internal`, `vault.internal`, …)
- [ ] Split DNS for private names; public DNS behavior explicit
- [ ] **Firefox Secure DNS/DoH** must respect private DNS policy — private names must not leak to a public DoH provider
- [ ] Test resolution (OS + browser) under Tailscale-only, WireGuard-only, both
- [ ] Private names fail to resolve from unapproved networks/devices

## Proton VPN — separate rail (parallel, not blocking)
- [ ] Treat as outbound/public-internet privacy — never as server WG peer config
- [ ] Keep downloaded configs private; prefer the official app
- [ ] Test Tailscale alone, Proton alone, both together (egress, private access, DNS)
- [ ] Verify kill-switch/DNS settings don't block Tailscale or private names
- [ ] No Tailscale exit node while Proton is default route unless deliberately configured + tested

## After the network is solid
- [ ] Phase 4 — storage layout: `/srv/hybridcloud/*` classes, mount points recorded
- [ ] Hardened server base, backups **with a tested restore** before Immich/Jellyfin

## Parallel comfort tasks (anytime)
- [ ] Firefox hardening (beyond DoH)
- [ ] Thunderbird composition/signature polish
