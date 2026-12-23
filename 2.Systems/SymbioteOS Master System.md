---
type: system
status: canonical-master
created: 2026-11-29
updated: 2026-11-30
tags: [system, symbioteos, hybridcloudconsole, master, privacy]
---

# 🦠 SymbioteOS — Master System Document

> **This is the single canonical document for the whole project.** It supersedes
> and replaces the nine separate prior documents, which are retired to
> `7.Archive/prior-generation/` for history. Live checklist: [[Network Phase Tracker]].

## 1. What SymbioteOS is

A **documentation-first, privacy-oriented personal computing system** — not an
operating system install, and no service is "deployed" merely because it is listed
here. One project, evolved through two names:

**SymbioteOS → HybridCloudConsole**

Born from learning Red Hat by building a *symbiotic* CloudOS: server,
computer, and phone operating as one organism — each benefiting the others,
bound by a private network, separated identities, and human-approved automation.

**Decision 2026-12-22:** The Hive is the 3-vault model: Symbiote OS, Symbiote Colony and Work/Personal (private, never in this repo). Component names are Hostcore (computer), Remora (phone), Tendrils (Tailscale), Membrane (guardrails), Spore (recovery flash drive) and Symbiote Nucleus (orchestrator). See [[Hive System]] and [[Legacy Glossary]]. Older notes, including this one, still use the earlier names in places.

## 2. Goals

- Keep server administration separate from everyday/personal accounts
- Keep private services reachable **only** through approved networks
- Tested, application-aware backups — restore proven **before** trusting
- Isolate personal, mobile, and administrative identities
- Obsidian-centered documentation and dashboard workflow (this vault)
- Local AI and coding agents with explicit approval and audit controls
- Strict split between experimentation (GhostOS) and recovery (rescue media)

## 3. Architecture

```text
Administration desktop
  ├── Obsidian knowledge vault (this Second Brain)
  ├── Thunderbird + Proton Mail Bridge (desktop only)
  └── VS Code / OpenCode coding agents
       |
       | private network / SSH (Tailscale managed mesh;
       v                       standalone WireGuard = separate recovery tunnel)
HybridCloud server (Account One)
  ├── Immich — private photos
  ├── Jellyfin — private media
  ├── Ollama + Open WebUI — local AI
  ├── isolated research workspace
  ├── optional private CalDAV/CardDAV
  └── encrypted backup storage
       |
       | private network
       v
Approved mobile client — Toxin

External services: Proton Mail, optional Proton Drive copies (never sole copy)
Experimental: GhostOS live OS — separate identity, minimal persistence, NOT recovery
Recovery: independent, tested installer/rescue USB
```

### Core components

| Component | Purpose |
|---|---|
| Administrative desktop | Maintenance, documentation, email, development |
| HybridCloud server | Durable private app hosting + backups |
| Obsidian | Local docs + dashboard (this vault) |
| Immich | Private photo library, mobile upload |
| Jellyfin | Private media library |
| Ollama / Open WebUI | Optional local AI runtime + chat |
| Coding agent (OpenCode) | Repo work with human-approved actions |
| Proton services | Mail; optional encrypted cloud — never sole copy |
| Tailscale + WireGuard | Managed mesh + separately routed direct/recovery tunnel |
| GhostOS | Experimentation sandbox only |
| Recovery media | Independent system recovery |

## 4. Identity model (five tiers)

1. **Root** — install/emergency only
2. **Account One (Account-One-Operator)** — server services & operational storage
3. **Admin desktop (Admin-Desktop-ID)** — privileged maintenance/development
4. **Account Two (Personal-Mobile-ID)** — personal identity (Toxin + approved flows)
5. **GhostOS / Recovery** — experimental & independent environments

## 5. Trust & account boundaries

- Separate server-administration account and admin desktop; disable direct root SSH and password SSH after key access is verified.
- Application passwords, API keys, private keys, recovery codes: **outside source control** (password manager / secret store).
- Mobile and personal accounts reach only explicitly approved services; Toxin never reaches admin interfaces.
- Photo originals, media config, databases, backups kept in separate storage classes.
- Never rely on Proton Drive or any single cloud account as the sole copy of critical data; do not assume Proton Calendar offers CalDAV; Nextcloud stays an optional future service. **Decision 2026-11-30: Nextcloud is dropped from the baseline** — files via Proton Drive CLI (official Linux CLI, June 2026), images via Immich, videos via Jellyfin. See [[Services Stack]].

## 6. Storage classes

```text
/srv/hybridcloud/config
/srv/hybridcloud/databases
/srv/hybridcloud/documents
/srv/hybridcloud/photos
/srv/hybridcloud/media
/srv/hybridcloud/models
/srv/hybridcloud/backups
```

Application-native backup procedures; encrypted in transit and at rest; **restored at least once into an isolated test environment before trusted**.

## 7. Implementation order (11-step canonical)

1. Inventory hardware, storage, accounts, network, recovery needs
2. Prepare admin desktop + private network
3. Install and harden minimal server OS
4. Define storage and application accounts
5. Establish encrypted backups; **test restoration**
6. Configure mail and an authoritative calendar source
7. Deploy Immich and Jellyfin
8. Add optional local AI workloads
9. Configure approved mobile access (Toxin)
10. Build experimental live environment separate from recovery media
11. Perform revocation and recovery tests

**Current status:** Accounts One & Two defined; Proton Mail Bridge + Thunderbird
running on the desktop only. **Next gate: private networking** — Tailscale first,
standalone WireGuard second, private DNS naming (split DNS; Firefox DoH must not
leak private names). Proton VPN is a separate outbound rail, never the server peer
config. Live checkboxes: [[Network Phase Tracker]].
**Decision 2026-12-01:** Tailscale `accept-dns=false` on `[node-redacted]` so Proton VPN's DNS is used (no DNS leak via Tailscale → ISP). Trade-off: MagicDNS short names don't resolve on this node; reach tailnet nodes by `100.x` IP. Revisit when split DNS is designed.

## 8. AI / OpenCode controls

Human approval for destructive or credential-bearing actions; untrusted builds in isolated workspaces; review diffs + run tests before committing; env files and API keys outside repos; never unrestricted shell/server-admin access; pin providers and model versions for stable deployments.

## 9. GhostOS and recovery doctrine

GhostOS is for testing tools and privacy workflows only — **not** the primary recovery mechanism. Keep a separate, verified installer/rescue USB for server recovery. GhostOS uses a separate identity, minimal persistence, and holds no server or mail-bridge credentials.

## 10. Safety rules

- Never commit passwords, recovery codes, API tokens, private keys, or unredacted logs.
- Backups, databases, model files, personal media = private operational data.
- Review all infrastructure/automation changes before deployment.
- Keep Obsidian local and separately backed up ([[Vault Conventions]]).

## 11. Resource index (unified)

Official docs: Red Hat Hybrid Cloud Console · Obsidian · Proton guides · OpenCode · GitHub · WireGuard (install + quickstart) · Proton VPN WireGuard configs (outbound-only) · VS Code · Tailscale · Firefox DoH · Thunderbird source docs · MDN · AgentMail · Jellyfin · Immich · Open WebUI · Open Notebook · GNOME · Debian · Hermes Agent · Ollama.
*(Full URLs: [[Resources]].)*

**Workstation baseline:** Surface Pro 4 · 8 GiB · i5-6300U ×4 · Intel HD 520 · Debian 13 (trixie) · GNOME 48.7 · Wayland · linux-surface kernel `7.3.6-1-surface` (verified 2026-11-30; was 6.12.117+deb13-amd64).

## 12. Prior-generation documents

The retired originals live in `7.Archive/prior-generation/` (read-only history; this document wins where they disagree).
Until 2026-11-30 they were also copied in full here; that copy was removed as an exact duplicate.

| Document | Generation | Use it for |
|---|---|---|
| [[HybridCloudConsole README]] | HybridCloudConsole | Distilled architecture statement |
| [[HybridCloudConsole Resources]] | HybridCloudConsole | Resource index + workstation reference |
| [[SymbioteOS README]] | HybridCloudConsole | Original system overview |
| [[HybridCloudConsole Architecture]] | HybridCloudConsole | Detailed architecture, acceptance criteria |
| [[Implementation Guide]] | HybridCloudConsole | Step-by-step deployment SOP (phases 0–15) |
| [[Account One Setup]] | HybridCloudConsole | Server account SOP |
| [[Account Two Setup]] | HybridCloudConsole | Personal identity SOP (mentions Nextcloud, now dropped) |
| [[Toxin Setup]] | HybridCloudConsole | Android client SOP |
| [[SymbioteOS System]] | SymbioteOS | Pre-master summary note |
