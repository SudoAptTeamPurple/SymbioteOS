---
type: protocol
project: "[[SymbioteOS Master System]]"
created: 2026-11-30
status: DEFERRED — blocked on router admin access
tags: [protocol, network, vpn, wireguard, phase-3]
---

# WireGuard Standalone Setup (Recovery Path)

Purpose: independent, separately-routed recovery tunnel to the server, per
SymbioteOS-AD README rule 4 and [[Network Phase Tracker]] Phase 3.
Tailscale remains the primary managed admin path until WG is validated.

## Environment (recorded 2026-11-30)
- Server = laptop on Wi-Fi, interface `wlp2s0`, SSID `[ssid-redacted]` (shared, no admin access)
- Wi-Fi powersave disabled persistently: `wifi.powersave 2` on connection UUID `f5a40c6b-c98e-478b-8ecc-e24e8b2ea244`
- Laptop to remain plugged in; lid/suspend policies disabled; battery charge limit (~80%) recommended
- Router blockers (need owner cooperation): DHCP reservation (laptop MAC→IP), 51820/UDP port-forward, DDNS hostname
- **No workarounds** (UPnP scripts, relay tunnels) on shared equipment — per blueprint rules
- Address plan (non-overlapping with Tailscale 100.x): WG range `10.100.0.0/24`
  - Server: `10.100.0.1` · Admin desktop: `10.100.0.2`
  - ListenPort `51820/UDP` (only public exposure)
  - Desktop peer needs `PersistentKeepalive = 25` (server behind NAT)

## Staged configs (activate only after router access)

Server `/etc/wireguard/wg0.conf`:

```ini
[Interface]
Address = 10.100.0.1/24
ListenPort = 51820
PrivateKey = <server.key — keep in password manager, never Git/notes>

[Peer]
# admin-desktop
PublicKey = <desktop.pub>
AllowedIPs = 10.100.0.2/32
```

Admin desktop `/etc/wireguard/wg0.conf`:

```ini
[Interface]
Address = 10.100.0.2/24
PrivateKey = <desktop.key — keep in password manager, never Git/notes>

[Peer]
# server
PublicKey = <server.pub>
Endpoint = <DDNS-hostname>:51820
AllowedIPs = 10.100.0.0/24
PersistentKeepalive = 25
```

## When router access is granted (execution checklist)
1. Router: reserve laptop MAC→IP; forward 51820/UDP to it; enable DDNS hostname
2. `sudo apt install wireguard` on both machines
3. Keys (`umask 077`; private keys in password manager only):
   `wg genkey | tee server.key | wg pubkey > server.pub` (and desktop equivalents)
4. Write `/etc/wireguard/wg0.conf` on both per plan above
5. `sudo systemctl enable --now wg-quick@wg0` on both
6. Verify: `sudo wg show` handshake; `ping 10.100.0.1`; SSH over `10.100.0.1`
7. **Tailscale-down test from outside LAN** (phone hotspot) — WG must work standalone
8. Bring both up; confirm no route/DNS conflicts
9. Firewall: allow 51820/udp on public interface; wg0/tailscale0 unrestricted; SSH closed on public interface
10. Update [[Network Phase Tracker]] and this note's status

Related: [[Network Phase Tracker]] · [[Implementation Guide|Implementation Guide]]
