---
type: system
created: 2026-11-28
updated: 2026-11-28
status: documentation-first
tags: [system, symbioteos, hybridcloudconsole, hybridos, privacy]
---

# 🦠 SymbioteOS (HybridCloudConsole)

Documentation-first, privacy-oriented personal computing system — one project, evolved through three names:
**SymbioteOS → HybridOS → HybridCloudConsole**. Born from learning Red Hat by building a symbiotic CloudOS:
desktop, server, and phone operating as one organism, each benefiting the others.

The canonical, current-generation blueprint is **[[HybridCloudConsole README]]**.
Earlier-generation docs (still valuable as history and expanded SOPs): `3.Protocols/SymbioteOS/`.

## Why the merge
The three docs sets described the same system at different maturity levels. HybridCloudConsole is the distilled,
most defensible statement of the architecture; the older HybridOS docs carry the detailed SOPs (Account One/Two,
Toxin) that HybridCloudConsole deliberately leaves to implementation. Together they are one blueprint.

## Origin story
Created while studying Red Hat — the goal was never a monolithic OS, but a **symbiotic**
environment: server hosts durable services, desktop administers and documents, mobile consumes and uploads,
all bound by private network, separated identities, and human-approved automation.

## Components (current generation)
Admin desktop (Obsidian vault, Thunderbird, VS Code/OpenCode) → private network/SSH →
HybridCloud server (Immich, Jellyfin, Ollama/Open WebUI, isolated research workspace, optional CalDAV/CardDAV,
encrypted backup storage) → private network → approved mobile client (Toxin).
Side rails: **GhostOS** (experimentation only, NOT recovery) · **Recovery media** (independent, tested).

## Identity Model (five tiers)
1. Root — install/emergency only
2. Account One (Account-One-Operator) — server services & operational storage
3. Admin desktop (Admin-Desktop-ID) — privileged maintenance/development
4. Account Two (Personal-Mobile-ID) — personal identity (Toxin + approved flows)
5. GhostOS / Recovery — experimental & independent environments

## Operating Principles (merged)
- Documentation first, before deployment
- Inventory & tested, application-aware backups **before** adding apps
- Server admin ≠ personal access; mobile connected but isolated
- No single-copy dependence on Proton; don't assume Proton Calendar CalDAV
- Secrets never in Git; Obsidian local + separately backed up ([[Vault Conventions]])
- Human approval for destructive/credential AI/coding-agent actions
- Experimentation (GhostOS) and recovery (USB) kept strictly separate
- Restore tested in isolation before trusted

## Status / Next Stage
**Current:** the desktop administration account and Account Two/Personal-Mobile-ID mail identity are established;
Proton Mail Bridge + Thunderbird mail configuration has been started or completed on the desktop.
The server, private network, and Toxin/phone phase remain gated.

**Next gate:** configure private networking before deploying services:

1. [ ] Confirm server, desktop, and Toxin identities plus the private address plan.
2. [ ] Install Tailscale and standalone WireGuard on the server and Admin desktop; use Tailscale as the initial managed administration path.
3. [ ] Plan distinct, non-overlapping addresses, routes, DNS, keys, and firewall rules for each VPN.
4. [ ] Configure the host firewall independently of both VPNs and deny public management ports; expose only a WireGuard UDP listener if direct remote access requires it.
5. [ ] Test each VPN separately, then test concurrent routes and disconnect/recovery behavior before relying on both.
6. [ ] Verify an approved desktop can reach private services while an unapproved client cannot.
7. [ ] Record the server inventory, operating-system base, disk layout, and recovery method.
8. [ ] Harden the server account and SSH, then create storage and test encrypted backup/restore.

Keep Proton VPN separate from the private WireGuard/Tailscale rail.
Keep Firefox, mail composition settings, and Toxin configuration outside the critical server path until private networking is proven.

## Linked Vault Documents
- [[HybridCloudConsole README]] — **canonical blueprint (current generation)**
- [[HybridCloudConsole Resources]] — resource index + workstation reference
- [[SymbioteOS README]], [[HybridOS Architecture]], [[Implementation Guide]], [[Account One Setup]], [[Account Two Setup]], [[Toxin Setup]], [[Resources]] — prior generation, expanded SOPs
