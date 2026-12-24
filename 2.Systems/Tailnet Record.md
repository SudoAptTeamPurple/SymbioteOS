---
type: record
project: "[[SymbioteOS Master System]]"
created: 2026-11-30
tags: [record, network, tailscale, phase-3]
---

# Tailnet Record

> **2026-12-24:** the machine was reinstalled with RHEL 10.3. Everything below was recorded on Debian and has not been checked since.

Single-node tailnet state, recorded per [[Network Phase Tracker]] Phase 3.
Companion deferred plan: [[WireGuard-Standalone-Setup]].

## Node
- **Machine**: laptop (Surface-class), server + Admin desktop on one box
- **Interface**: Wi-Fi `wlp2s0`, SSID [ssid-redacted] (shared household router, no admin access)
- Powersave off persistently (`wifi.powersave 2`), plugged in, lid/suspend to be disabled before headless conversion
- **Tailscale IP**: `[tailnet-ip-redacted]` · **Node name**: `[node-redacted]` (linux; recorded 2026-11-30 via `tailscale status`)
- No exit node advertised; split-routing default; device approval **ON** (2026-12-01)
- **DNS**: `accept-dns=false` since 2026-12-01 → MagicDNS names don't resolve locally; `/etc/resolv.conf` follows NetworkManager (Proton `10.2.0.1` when the VPN is up, router otherwise)
- Public SSH/application ports: closed (verify from outside network)

## Principals (single machine, two accounts)
| Account | Role | Sudo | Notes |
|---|---|---|---|
| Account One | headless server (DE removed after setup complete) | scoped — list TBD, record in `/etc/sudoers.d/` | runs services; SSH target for future devices |
| Account Two | Admin desktop (GUI, Obsidian, VS Code) | full | maintenance; not an SSH target |

Enforcement notes:
- SSH: keys issued for Account One only; root login off; password auth off
- DE removal sequenced AFTER browser-dependent setup (e.g. `proton-drive auth login`) is done
- Secrets/keys live in the password manager, never in the vault/Git (Rule 1) — choose the manager consciously (Nov 2026: 1Password disclosed a breach; Proton Pass is the Proton-aligned option) and confirm its security posture before trusting it with WG keys and Drive/CLI credentials

## Access policy (admin console → Access controls)
Applied + verified 2026-12-01 (`sudo tailscale debug netmap` → PacketFilterRules SrcIPs = this node's own IPs only):
```hujson
{
  "grants": [
    { "src": ["autogroup:member"], "dst": ["autogroup:self"], "ip": ["*"] },
  ],
}
```
Each user's devices reach only that user's own devices; shared-in nodes get nothing. Narrow with tags when the phone joins (below).

## Future devices (Phase 9 — Android/Toxin)
- Enrollment behind console device-approval (**ON** since 2026-12-01)
- ACL to scope phone → services only (Immich/Jellyfin ports, not SSH-admin)
- SSH target: Account One only

## Reserved ranges (non-overlapping)
- Tailscale: 100.x CGNAT (this node's IP above)
- Standalone WireGuard (deferred): `10.100.0.0/24` — server `10.100.0.1`, desktop `10.100.0.2`

Related: [[Services Stack]] · [[Network Phase Tracker]] · [[WireGuard-Standalone-Setup]]
