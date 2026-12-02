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
- [x] Enroll only approved devices in Tailscale; least-privilege access rules (2026-12-01)
  - [x] Device approval ON (admin console, confirmed by user 2026-12-01)
  - [x] Policy `autogroup:member → autogroup:self` saved + verified 2026-12-01 (`sudo tailscale debug netmap`: SrcIPs = own tailnet IPs only, not `*`)
- [x] Record non-overlapping Tailscale address range/routes/DNS/firewall rules → [[Tailnet Record]]
- [x] Split routing by default; no exit node unless explicitly required — verified 2026-12-01: no exit node in use, `RouteAll false`, no advertised routes
- [ ] SSH/services unreachable from public Internet (verify from an outside network) — locally clean 2026-12-01 (no TCP listeners except tailnet IPs + 127.0.0.1); outside-network test still to do
- [x] Tailscale as sole admin path — verified 2026-12-01 after `ssh` was disabled (WG deferred, see below)
- [ ] Approved desktop can administer server; unapproved device cannot reach private services — needs a second tailnet device

**Listening-port audit 2026-12-01** (`ss -tulpn`, read-only)
- [x] **SSH** `openssh-server` (installed 2026-11-29, enabled) on `0.0.0.0:22` + `[::]:22`, Debian defaults = **password login allowed**, no `authorized_keys`. Breaks "tailnet + 127.0.0.1 only" and "no password SSH". **Fixed 2026-12-01:** `systemctl disable --now ssh` (inactive + disabled). Re-enable only bound to the tailnet IP, keys only (Account One)
- [x] **Apache** `apache2` (installed 2026-11-09, default page) on `*:80`, not in the plan. **Fixed 2026-12-01:** disabled + stopped
- [x] **UDP 51820** was taken by Proton profile `wg-US-GA-431` (reserved for standalone WG). Fixed 2026-12-01: `wireguard.listen-port 0` (random port); 51820 free, Proton + DNS + Tailscale re-verified
- [x] Tailscale `serve` config for host `[node-redacted]` → `127.0.0.1:11000` (tailnet only, backend not running): not recognised by the user 2026-12-01; likely leftover Nextcloud AIO (port 11000) from the old node name. **Fixed 2026-12-01:** `tailscale serve reset` → "No serve config"
- OK: Proton Bridge, CUPS, VS Code and Claude on `127.0.0.1`; Tailscale on tailnet IPs; mDNS `5353` (LAN)
- No host firewall front-end installed (exposure to the LAN, and to IPv6 if the router lets inbound v6 through, is unfiltered)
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

Sources: [[How to manually configure WireGuard on Linux]] · [[How to install Proton VPN on Debian and Ubuntu]]

**Test 2026-12-01: Proton Free (CA) as a manual NetworkManager WireGuard profile, together with Tailscale**
- [x] IPv4 egress leaves through Proton (public IPv4 = Proton server, not ISP)
- [x] Tailscale unaffected: its policy rule (table 52) and fwmark bypass sit ahead of the Proton table; direct UDP works; `[node-redacted]` resolves via MagicDNS
- [x] **IPv6 leak fixed 2026-12-01:** the first profile (`wg-CA-FREE-2`) had IPv6 disabled, so IPv6 left via the ISP. Replaced with a fresh IPv6-capable config (`wg-CA-FREE-14`); public IPv6 is now Proton's
- [x] **DNS leak fixed 2026-12-01:** was Tailscale `100.100.100.100` → system default (ISP). Fix: `sudo tailscale set --accept-dns=false` + Proton profile `ipv4/ipv6.dns-priority -1500`. Now `/etc/resolv.conf` = Proton `10.2.0.1` / `2a07:b944::2:1`, routed via the tunnel. Undo: `sudo tailscale set --accept-dns=true`
- [ ] Profile dropped once silently mid-test (traffic fell back to ISP); watch for it until a kill switch exists
- [x] Autoconnect off on `wg-CA-FREE-14` (2026-12-01); current profile `Sudo-US-GA-435` (US) also autoconnect off, IPv4+IPv6 via Proton, Tailscale OK
- [x] **Final 2026-12-01:** kept manual profile `wg-US-GA-431` (autoconnect off, DNS priority `-1500`): IPv4+IPv6+DNS via Proton, Tailscale OK. Re-importing a file creates a new profile without these fixes, so don't
- [?] Kill switch: **deferred** (manual profile can't have one; revisit with the official app)

## After the network is solid
- [ ] Phase 4 — storage layout: `/srv/hybridcloud/*` classes, mount points recorded
- [ ] Hardened server base, backups **with a tested restore** before Immich/Jellyfin

## Parallel comfort tasks (anytime)
- [ ] Firefox hardening (beyond DoH)
- [ ] Thunderbird composition/signature polish
