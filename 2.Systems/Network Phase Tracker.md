---
type: tracker
project: "[[SymbioteOS Master System]]"
created: 2026-11-29
tags: [tracker, network, vpn, phase-3]
---

# Network Phase Tracker

Live checklist for Phase 3 ("Configure Tailscale and WireGuard") and adjacent
network tasks, extracted from [[Implementation Guide|Implementation Guide]].
Canonical blueprint: [[HybridCloudConsole README|HybridCloudConsole README]].

## Where I am
- ✅ Services stack decided: Immich/Jellyfin/Open WebUI in Docker; Nextcloud dropped for Proton Drive CLI ([[Services Stack]])
- ✅ Accounts One & Two defined ([[Account One Setup|Account One]], [[Account Two Setup|Account Two]])
- ✅ Proton Mail Bridge on Admin desktop only (Phase 6 exit condition)
- ⏸️ Phone / [[Toxin Setup|Toxin]] deliberately last (Phase 9)

## Phase 3 — Tailscale & WireGuard (critical path)

### Tailscale (primary admin path) — IN PROGRESS
- [x] Install Tailscale on **server** (laptop, Wi-Fi, `wlp2s0`) and Admin desktop
- [x] Device enrolled; server reachable at configured Tailscale address
- [ ] Enroll only approved devices in Tailscale; least-privilege access rules
- [x] Record non-overlapping Tailscale address range/routes/DNS/firewall rules → [[Tailnet Record]]
- [ ] Split routing by default; no exit node unless explicitly required
- [ ] SSH/services unreachable from public Internet (verify from an outside network)
- [ ] Tailscale as sole admin path — currently true (WG deferred, see below)
- [ ] Approved desktop can administer server; unapproved device cannot reach private services
- [x] Out-of-band (local console) recovery — laptop server physically at home

### Standalone WireGuard (independent/recovery path) — DEFERRED 2026-11-30
> **Blocker: no admin access to shared router ([ssid-redacted]).** Needs
> owner cooperation for DHCP reservation, 51820/UDP forward, DDNS hostname.
> Full staged plan: [[WireGuard-Standalone-Setup]]. No workarounds on shared equipment.
- [ ] Router: DHCP reservation (laptop MAC→IP) + 51820/UDP forward + DDNS *(blocked)*
- [ ] Install standalone WireGuard on server and Admin desktop
- [ ] Separate WireGuard keys per peer — private keys off Git, notes, shared storage
- [ ] Activate staged configs: server `10.100.0.1`, desktop `10.100.0.2`, range `10.100.0.0/24`
- [ ] Record distinct, non-overlapping address ranges, routes, DNS, firewall rules for **both** VPNs
- [ ] If standalone WG accepts Internet: expose only its UDP listener (`51820/udp`)
- [ ] Host firewall rules independent for each VPN + public interface
- [ ] Test WireGuard separately (Tailscale down, from outside LAN) before running both
- [ ] If both active: verify routes, DNS, access control, recovery on disconnect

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
