---
type: system
created: 2026-11-28
status: documentation-first
tags: [system, symbioteos, hybridos, privacy]
---

# 🦠 SymbioteOS (HybridOS)

Documentation-first, privacy-oriented personal computing project.
Full README: [[SymbioteOS README]] · Repo docs live in `3.Protocols/SymbioteOS/`.

## Components
Admin desktop (Thunderbird+Bridge, Obsidian, VS Code/OpenCode) → VPN/SSH →
HybridOS server **Account One** (Immich, Jellyfin, Ollama/Open WebUI, Open Notebook **Account Two**, CalDAV/CardDAV, backups) → VPN → **Toxin** Android.
Side rails: **GhostOS** (experimental live OS), **Recovery USB** (independent, tested).

## Identity Model (five tiers)
1. Root — install/emergency only
2. Account One(Account-One-Operator) — server services & operational storage
3. Admin desktop (Admin-Desktop-ID)— privileged maintenance/development
4. Account Two (Personal-Mobile-ID)— personal identity (Toxin + approved desktop flows)
5. GhostOS / Recovery — experimental & independent environments

## Operating Principles (condensed)
- Inventory & backups **before** adding apps
- Server admin ≠ personal access; Toxin connected but isolated
- No single-copy dependence on Proton; don't assume Proton Calendar CalDAV
- Obsidian stays local + separately backed up ([[Vault Conventions]])
- Human approval for destructive/credential OpenCode actions
- Test recovery & device revocation before trusting

## Status / Next Stage
**Next:** hardware & storage inventory → server base → tested backup procedure.

## Linked Vault Documents
- [[SymbioteOS README]] — source README (copied into vault)
- Repo docs to import: Architecture Blueprint, Implementation Guide, Account One Setup, Account Two Setup, Toxin Setup, Resources index
