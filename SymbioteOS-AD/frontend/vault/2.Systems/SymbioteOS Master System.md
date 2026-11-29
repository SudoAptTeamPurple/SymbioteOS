---
type: system
status: canonical-master
created: 2026-11-29
updated: 2026-11-29
tags: [system, symbioteos, hybridcloudconsole, hybridos, master, privacy]
---

# 🦠 SymbioteOS — Master System Document

> **This is the single canonical document for the whole project.** It supersedes
> and replaces the nine separate prior documents, which are retired to
> `7.Archive/prior-generation/` for history. Live checklist: [[Network Phase Tracker]].

## 1. What SymbioteOS is

A **documentation-first, privacy-oriented personal computing system** — not an
operating system install, and no service is "deployed" merely because it is listed
here. One project, evolved through three names:

**SymbioteOS → HybridOS → HybridCloudConsole**

Born from learning Red Hat by building a *symbiotic* CloudOS: server,
computer, and phone operating as one organism — each benefiting the others,
bound by a private network, separated identities, and human-approved automation.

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
- Never rely on Proton Drive or any single cloud account as the sole copy of critical data; do not assume Proton Calendar offers CalDAV; Nextcloud stays an optional future service.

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
*(Full URLs preserved in the archived Resource Index below.)*

**Workstation baseline:** Surface Pro 4 · 8 GiB · i5-6300U ×4 · Intel HD 520 · Debian 13 (trixie) · GNOME 48 · Wayland · Linux 6.12.117+deb13-amd64.

## 12. Chapter archive (full text of retired documents)

The chapters below are the retired originals, preserved verbatim so nothing is lost:


## 12.1 Archived: README

> Retired 2026-11-29. Superseded by sections 1–11 above.

# HybridCloudConsole

HybridCloudConsole is a documentation-first project for a privacy-oriented hybrid cloud and personal computing environment.

The project brings together private application hosting, an administrative desktop, a mobile client, local AI tools, knowledge management, and separate recovery procedures. It is intended to make deployments understandable and recoverable rather than to create a monolithic operating system.

## Project goals

- keep server administration separate from everyday accounts;
- keep private services accessible only through approved networks;
- use tested, application-aware backups;
- isolate personal, mobile, and administrative identities;
- support an Obsidian-centered documentation and dashboard workflow;
- use local AI and coding tools with explicit approval and audit controls;
- preserve a clear split between experimentation and recovery.

## Initial architecture

```text
Administration desktop
  ├── Obsidian knowledge vault
  ├── Thunderbird desktop mail
  └── VS Code and coding agents
       |
       | private network / SSH
       v
HybridCloud server
  ├── Immich for photos
  ├── Jellyfin for media
  ├── Ollama and Open WebUI
  ├── isolated research workspace
  ├── optional private CalDAV/CardDAV
  └── encrypted backup storage
       |
       | private network
       v
Approved mobile client

External services
  ├── Proton Mail
  ├── optional Proton Drive backup copies
  └── selected provider integrations

Experimental live environment
  └── separate identity and minimal persistence

Recovery environment
  └── independent, tested installer/rescue media
```

## Core components

| Component | Purpose |
|---|---|
| Administrative desktop | Maintenance, documentation, email, and development |
| Hybrid cloud server | Durable private application hosting and backups |
| Obsidian | Local project documentation and dashboard |
| Immich | Private photo library and mobile upload |
| Jellyfin | Private media library |
| Ollama | Optional local model runtime |
| Open WebUI | Optional AI chat interface |
| Coding agent | Repository work with human-approved actions |
| Proton services | Optional mail and encrypted cloud integration |
| Tailscale + standalone WireGuard | Managed mesh and separately routed direct/recovery tunnel |
| Experimental live OS | Testing and temporary privacy-oriented workflows |
| Recovery media | Independent system recovery and restoration |

## Trust and account boundaries

- Use a separate server administration account and administration desktop.
- Disable direct root SSH login and password SSH authentication after key access is verified.
- Keep application passwords, API keys, private keys, and recovery codes outside source control.
- Give mobile and personal accounts access only to explicitly approved services.
- Keep photo originals, media configuration, databases, and backups separate.
- Never treat Proton Drive or a single cloud account as the sole copy of critical data.
- Do not assume Proton Calendar provides a CalDAV endpoint.
- Keep Nextcloud as an optional future file and DAV service unless its capabilities are required.

## Storage and backup principles

Use separate storage classes for configuration, databases, documents, photos, media, models, and backups:

```text
/srv/hybridcloud/config
/srv/hybridcloud/databases
/srv/hybridcloud/documents
/srv/hybridcloud/photos
/srv/hybridcloud/media
/srv/hybridcloud/models
/srv/hybridcloud/backups
```

Important data should follow application-native backup procedures, remain encrypted in transit and at rest, and be restored at least once into an isolated test environment before it is trusted.

## Implementation order

1. Inventory hardware, storage, accounts, network, and recovery needs.
2. Prepare the administrative desktop and private network.
3. Install and harden a minimal server operating system.
4. Define storage and application accounts.
5. Establish encrypted backups and test restoration.
6. Configure mail and an authoritative calendar source.
7. Deploy Immich and Jellyfin.
8. Add optional local AI workloads.
9. Configure approved mobile access.
10. Build an experimental live environment separately from recovery media.
11. Perform revocation and recovery tests.

## OpenCode and AI controls

Coding agents and AI interfaces should operate with narrow permissions:

- require human approval for destructive or credential-bearing actions;
- keep untrusted builds in isolated workspaces;
- review generated diffs and run tests before committing;
- keep environment files and API keys outside repositories;
- never provide unrestricted shell or server-administration access;
- pin providers and model versions when a deployment is expected to remain stable.

## GhostOS and recovery

An experimental live OS is useful for testing tools and privacy workflows, but it should not be the primary recovery mechanism. Keep a separate, verified installer or rescue USB for server recovery. GhostOS should use a separate identity, minimal persistence, and no server or mail-bridge credentials.

## Repository status

This repository currently documents a planning and implementation project. Candidate services and architectures require hardware inventory, upstream documentation review, security review, and restore testing before deployment.

## Safety

- Never commit passwords, recovery codes, API tokens, private keys, or unredacted logs.
- Keep secrets in a password manager or dedicated secret store.
- Treat backups, databases, model files, and personal media as private operational data.
- Review all infrastructure and automation changes before deployment.

## 12.2 Archived: Resources

> Retired 2026-11-29. Superseded by sections 1–11 above.

# HybridCloudConsole Resource Index

## Documentation resources

- [Red Hat Hybrid Cloud Console](https://docs.redhat.com/en/documentation/red_hat_hybrid_cloud_console/1-latest/get_started-get_started_intro)
- [Obsidian documentation](https://docs.obsidian.md/Home)
- [Proton guides](https://proton.me/blog/guides)
- [OpenCode documentation](https://opencode.ai/docs/)
- [GitHub documentation](https://docs.github.com/en)
- [WireGuard installation](https://www.wireguard.com/install/)
- [WireGuard quick start](https://www.wireguard.com/quickstart/)
- [Proton VPN WireGuard configuration files](https://protonvpn.com/support/wireguard-configurations) — outbound Proton VPN profiles, not the private server tunnel.
- [VS Code documentation](https://code.visualstudio.com/Docs)
- [Tailscale documentation](https://tailscale.com/docs)
- [Firefox DNS-over-HTTPS settings](https://support.mozilla.org/en-US/kb/firefox-dns-over-https)
- [Thunderbird source documentation](https://source-docs.thunderbird.net/en/latest/)
- [Mozilla Firefox and MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox)
- [AgentMail knowledge base](https://docs.agentmail.to/knowledge-base)
- [Jellyfin documentation](https://jellyfin.org/docs/)
- [Immich documentation](https://docs.immich.app/overview/quick-start/)
- [Open WebUI documentation](https://docs.openwebui.com/)
- [Open Notebook](https://www.open-notebook.ai/get-started)
- [GNOME developer documentation](https://developer.gnome.org/documentation/)
- [Debian documentation](https://www.debian.org/doc/)
- [Hermes Agent documentation](https://hermes-agent.nousresearch.com/docs)
- [Ollama documentation](https://docs.ollama.com/index)

## Workstation reference

- Microsoft Surface Pro 4
- 8.0 GiB memory
- Intel Core i5-6300U x 4
- Intel HD Graphics 520
- Debian GNU/Linux 13 (trixie)
- GNOME 48
- Wayland
- Linux 6.12.117+deb13-amd64

## Review rules

- Verify upstream support and software versions before deployment.
- Record whether a resource applies to the desktop, server, or mobile client.
- Separate live documentation URLs from the project decisions derived from them.
- Keep credentials and private account details outside this file.

## 12.3 Archived: SymbioteOS README

> Retired 2026-11-29. Superseded by sections 1–11 above.

# SymbioteOS

HybridOS is a documentation-first, privacy-oriented personal computing project. It combines a private server, a separate administration desktop, an Android client called Toxin, selected Proton services, local AI tools, an Obsidian knowledge layer, GhostOS, and an independent recovery process.

It is not an operating system installation or a claim that services are deployed.

## System at a Glance

```text
Admin desktop
  ├─ Thunderbird / Proton Bridge
  ├─ Obsidian dashboard
  └─ VS Code / OpenCode
       |
       | private VPN / SSH
       v
HybridOS server — Account One
  ├─ Immich
  ├─ Jellyfin
  ├─ Ollama / Open WebUI
  ├─ Open Notebook — Account Two
  ├─ optional private CalDAV/CardDAV
  └─ encrypted backups
       |
       | private VPN
       v
Toxin Android — Account Two client

GhostOS ------- experimental removable live OS
Recovery USB -- independent tested recovery media
```

## Identity model

- **Root:** installation and emergency use only.
- **Account One:** server-side services and operational storage.
- **Admin desktop:** privileged maintenance and development client.
- **Account Two:** non-admin personal identity used by Toxin and approved desktop workflows.
- **Toxin:** mobile client, not a server account or privileged account.
- **GhostOS:** experimental live environment with separate identity and minimal persistence.
- **Recovery media:** trusted, independent recovery environment.

Toxin and Admin are symbiotic in purpose but separate in access: Toxin is a personal client, while the desktop is the privileged maintenance workstation.

## Candidate services

- Immich for photos.
- Jellyfin for media.
- Ollama and Open WebUI for local AI.
- Open Notebook for Account Two research.
- OpenCode for reviewed repository work.
- Obsidian for local notes and dashboards.
- Thunderbird and Proton Mail Bridge for desktop mail.
- A private CalDAV/CardDAV service or Proton Calendar as an authoritative calendar choice.
- Tailscale for the managed private network, plus standalone WireGuard as a separately routed direct tunnel or recovery path for the server and Admin desktop.
- Podman only where container isolation is useful.
- Nextcloud as an optional future file/DAV service.

## Documentation

- [HybridOS architecture blueprint](./HybridOS%20Architecture.md)
- [Step-by-step implementation guide](./Implementation%20Guide.md)
- [Account One server setup](./Account%20One%20Setup.md)
- [Account Two setup](./Account%20Two%20Setup.md)
- [Toxin Android setup](./Toxin%20Setup.md)
- [Resource index](./Resources.md)

## Operating principles

1. Complete inventory and backup work before adding applications.
2. Keep server administration separate from personal account access.
3. Keep Toxin connected but isolated from host control.
4. Keep GhostOS experimental and recovery media independent.
5. Do not make Proton the sole copy of critical files or media.
6. Do not assume Proton Calendar offers CalDAV synchronization.
7. Use Nextcloud only if file sync or DAV is required.
8. Keep Obsidian local and separately backed up.
9. Require human approval for destructive or credential-bearing OpenCode actions.
10. Test recovery and device revocation before trusting the system.

## Status

This repository is currently documentation-first. The next implementation stage is hardware and storage inventory, followed by the server base and tested backup procedure.

Keep secrets out of Markdown and Git. This repository is private and has no open-source license selected.

## 12.4 Archived: HybridOS Architecture

> Retired 2026-11-29. Superseded by sections 1–11 above.

# HybridOS Blueprint

## Goal

HybridOS is a privacy-oriented, recoverable personal computing environment made from:

- a dedicated administration desktop;
- an independent server for selected private services;
- a mobile client called Toxin;
- Proton and other external account services;
- an experimental removable GhostOS environment;
- a separate, trusted recovery procedure.

The project is documentation-first. No service should be considered deployed merely because it is listed in this document.

## Guiding decisions

1. Build the recoverable base before adding applications.
2. Keep server administration separate from personal application accounts.
3. Keep Toxin connected to the ecosystem but isolated from administration.
4. Keep Immich and Jellyfin data on reliable local storage or a dedicated server.
5. Keep Proton as an optional account integration; do not make it the only copy of critical data.
6. Use Obsidian as a local knowledge vault, not as a server or synchronization requirement.
7. Use Proton Mail with Bridge and a desktop client only where supported and required.
8. Do not assume Proton Calendar provides CalDAV access.
9. Use Nextcloud only if file synchronization or DAV is proven necessary.
10. Use GhostOS for experimentation; use a separate recovery USB for recovery.
11. Use OpenCode to work in reviewed Git repositories with explicit approval controls.
12. Do not run every service on the 8 GB Surface Pro 4.

## Account model

```text
Admin desktop
  Privileged management role
  SSH, Obsidian, Thunderbird, VS Code, OpenCode

Account One
  Non-root server account
  Owns services and operational storage

Account Two
  Non-admin personal identity
  Proton Mail, approved documents, calendar, notes, and research

Toxin
  Mobile client for Account Two and approved resources
  No server administration credentials

GhostOS
  Experimental removable live environment
  Separate identity and minimal persistence

Recovery media
  Trusted operating-system installer/rescue environment
  No personal identity or application credentials
```

### Symbiosis and separation

Toxin is **connected** to HybridOS and should be able to reach carefully selected services through the private network. It is **separate** from the server administrator role:

- Toxin has no server SSH key.
- Toxin has no root or sudo access.
- Toxin has no host-administration credentials.
- Toxin uses account-specific application passwords or sessions.
- Toxin access can be revoked without removing Admin desktop access.
- Toxin should not hold Proton Bridge passwords or recovery credentials.

Account Two may use Proton Mail, a private calendar service, Open Notebook, Immich, Jellyfin, and approved document storage. Account Two must not inherit Account One storage or server control.

## Components

```text
                         PRIVATE NETWORK
               Tailscale + standalone WireGuard

+-------------------+                           +-------------------+
| Admin desktop     |---SSH / management-------| HybridOS server   |
| Debian 13         |                           | Account One       |
| GNOME 48          |                           |                   |
| Thunderbird      |                           | Immich            |
| Obsidian          |                           | Jellyfin          |
| VS Code/OpenCode  |                           | Open WebUI        |
+-------------------+                           | Ollama            |
                                                | Open Notebook     |
                                                | Private DAV option|
                                                | Encrypted backups |
                                                +---------+---------+
                                                          |
                                                          |
                                                +---------v---------+
                                                | Toxin Android     |
                                                | Approved clients  |
                                                | DAV, media, files |
                                                +-------------------+

Proton Mail ---- desktop or Proton mobile client
Proton Drive --- optional encrypted cloud copy, not live app storage
Proton Calendar- separate account or read-only ICS workflow

GhostOS -------- experimental/removable live system
Recovery USB --- independent installer/rescue medium
```

## Desktop

The Surface Pro 4 can serve as the administration and development client. It has 8 GB RAM, so it should not run the complete server stack continuously.

Baseline desktop tools:

- Debian 13 with GNOME 48;
- Thunderbird for mail;
- Proton Mail Bridge where required and supported;
- Obsidian for local notes and project dashboards;
- VS Code and OpenCode for coding;
- Tailscale and standalone WireGuard, with distinct roles and routes;
- GNOME settings for startup applications.

The desktop dashboard can be an Obsidian `Home.md` linking project status, private service URLs, runbooks, and backups. There is no need for a custom Obsidian backend merely to start or launch the vault.

## Mail, calendar, and contacts

### Mail

- Proton Mail is the external mail account for Account Two.
- Thunderbird is a desktop mail client.
- Proton Mail Bridge may provide local IMAP/SMTP access for a supported paid account.
- Bridge credentials stay on the desktop and never belong in the server or Toxin.
- The Proton account password and generated Bridge credentials are separate secrets.

### Calendar and contacts

Choose one authoritative source:

- Proton Calendar as a standalone account; or
- a private CalDAV/CardDAV server for Thunderbird and Toxin.

Do not assume Proton Calendar can be two-way synchronized with Thunderbird. If a private server is used, review a maintained service such as Radicale and keep it isolated from public exposure. DAVx⁵ and Fossify remain Toxin options only for the selected DAV source.

Avoid duplicate calendar systems unless synchronization and conflict behavior are deliberately tested.

## Storage

Application storage should use separate volumes or paths:

```text
/srv/hybridos/config
/srv/hybridos/databases
/srv/hybridos/documents
/srv/hybridos/photos
/srv/hybridos/media
/srv/hybridos/models
/srv/hybridos/backups
```

- model and cache storage is replaceable;
- photo originals and database backups are durable data;
- Jellyfin configuration and database state are backed up separately from media;
- Immich requires database-aware plus original-media backup procedures;
- backup storage is encrypted and inaccessible to normal application accounts;
- Proton Drive or another cloud account is an optional copy, not the live data source;
- use at least one offline or off-site copy where practical.

## Network

- use Tailscale as the managed private network and standalone WireGuard as a separate direct tunnel or recovery path;
- keep VPN address ranges, routes, DNS behavior, and firewall rules distinct; do not assume one VPN automatically fails over to the other;
- keep SSH and service administration inaccessible from the public Internet;
- use host firewall rules separately from VPN configuration;
- use stable private names and document address ranges;
- publish services externally only after authentication, TLS, backup, monitoring, and recovery testing;
- require exit-node routing only for an explicit use case.

## Initial services

| Service | Purpose | Initial decision |
|---|---|---|
| Immich | Photos and mobile uploads | Dedicated server or reliable host with tested storage |
| Jellyfin | Private media | Dedicated server or reliable host with sufficient storage |
| Ollama | Local model runtime | Optional; test hardware fit first |
| Open WebUI | AI chat interface | Optional interface for Ollama |
| Open Notebook | Account Two research | Server-hosted, isolated workload |
| OpenCode | Coding agent | Desktop or isolated build workspace |
| Obsidian | Vault and project dashboard | Local desktop vault with separate backup |
| Thunderbird | Desktop mail | Account Two mail client |
| Proton Bridge | Optional Proton mail transport | Desktop-only |
| CalDAV/CardDAV | Calendar and contacts | Optional private server |
| Nextcloud AIO | Files and DAV | Future option, not a required baseline |
| Tailscale/WireGuard | Private network | Required |

## GhostOS and recovery

### GhostOS

GhostOS is a **tinkering live OS**:

- booted from removable media;
- used to test privacy tools and security workflows;
- has minimal or encrypted persistence;
- uses a separate identity and network profile;
- never stores server SSH keys or Proton Bridge credentials;
- can be rebuilt or reset without affecting the primary server.

### Recovery media

Recovery is handled by a separate, trusted installer or rescue environment:

- official and verifyable base media;
- boot-tested and label identified;
- contains only documented recovery utilities;
- can access encrypted backups when the physical decryption key is available;
- does not depend on GhostOS or a running server;
- is tested with the recovery procedure.

## OpenCode controls

OpenCode is a coding agent. It is not Obsidian's backend and is not an unrestricted server agent.

- run it in a Git working copy;
- require review or approval for destructive actions;
- require approval before external API, credential-bearing, or publishing actions;
- keep `.env`, keys, and secret directories outside Git;
- pin model/provider configuration;
- separate coding, writing, and administration profiles;
- isolate untrusted builds and dependencies;
- review diffs and run tests before committing;
- never run it as root or with server administration credentials.

## Implementation phases

1. Inventory hardware and accounts.
2. Configure the desktop administration environment.
3. Install and harden the server base.
4. Configure private networking and storage.
5. Establish and test backups.
6. Configure mail and calendar authority.
7. Deploy Jellyfin and Immich.
8. Add optional AI workloads.
9. Configure Toxin.
10. Build GhostOS.
11. Test independent recovery and loss procedures.

## Acceptance criteria

The initial system is usable when:

- the server is reachable only through approved private paths;
- root SSH login and password SSH are disabled;
- Admin uses separate SSH credentials;
- Toxin cannot reach server administration or Account One storage;
- Proton credentials are stored only in the designated clients;
- mail works and calendar authority is unambiguous;
- Immich and Jellyfin have private access and restore-tested data;
- Obsidian and project notes can be restored independently;
- local AI cannot expose host credentials;
- OpenCode actions are reviewed;
- a lost Toxin device can be revoked independently;
- GhostOS can be reset without affecting recovery or production;
- recovery media boots and critical data can be restored;
- the system can be operated without this chat.

## 12.5 Archived: Implementation Guide

> Retired 2026-11-29. Superseded by sections 1–11 above.

# HybridOS Step-by-Step Guide

This is a staged implementation guide. It is not an assertion that any service is already installed.

## 0. Inventory before deployment

- [ ] Record CPU, RAM, firmware, storage devices, free disk capacity, and boot mode.
- [ ] Record the exact Debian desktop and server distributions.
- [ ] Decide whether the Surface Pro 4 will run no server workloads or only small optional ones.
- [ ] Identify the location and capacity of the server or NAS host.
- [ ] Choose the authoritative calendar source.
- [ ] Choose whether Proton Mail Bridge is needed.
- [ ] Identify offline and off-site backup locations.
- [ ] Confirm a recovery USB and recovery owner.

Stop if the server location, storage capacity, or backup destination is unknown.

## 1. Prepare the administration desktop

- [ ] Create or select a separate desktop administration account.
- [ ] Enable full-disk encryption where available.
- [ ] Configure automatic lock and automatic updates.
- [ ] Install Thunderbird and the password manager.
- [ ] Install Obsidian.
- [ ] Install VS Code and OpenCode.
- [ ] Install the Tailscale client and standalone WireGuard tools.
- [ ] Enroll the desktop in the approved Tailscale network; configure the separate WireGuard peer only after the network plan is recorded.
- [ ] Configure GNOME startup applications.
- [ ] Create a local Obsidian vault and independent backup location.

Obsidian layout:

```text
00 Dashboard/
01 Projects/
02 Accounts/
03 Services/
04 Backups/
05 References/
06 Templates/
99 Archive/
Attachments/
```

Add a `Home.md` with links to project status, private service URLs, inventory, and recovery.

**Exit condition:** the desktop has a local vault, secure lock, private networking, and no routine server credentials.

## 2. Prepare Account One server

- [ ] Choose a minimal supported server OS.
- [ ] Record firmware and disk layout.
- [ ] Configure disk encryption where supported.
- [ ] Configure time synchronization.
- [ ] Configure automatic security updates.
- [ ] Create a non-root Account One.
- [ ] Create an administration SSH key on the desktop.
- [ ] Add the key to Account One.
- [ ] Disable password SSH login after key login is verified.
- [ ] Disable direct root SSH login.
- [ ] Configure sudo for only approved maintenance commands.
- [ ] Configure a default-deny host firewall.

**Exit condition:** Account One can use SSH with a dedicated key, and root/password login is disabled.

## 3. Configure Tailscale and WireGuard

Install both clients on the server and Admin desktop, but treat them as separate VPNs.
Tailscale is the default managed private network for administration. Standalone
WireGuard is a separately configured direct tunnel or recovery path; it does not
automatically fail over from Tailscale.

- [ ] Install Tailscale and standalone WireGuard on the server and Admin desktop.
- [ ] Enroll only approved devices in Tailscale and apply least-privilege access rules.
- [ ] Create separate WireGuard keys for each peer; keep private keys off Git, notes, and shared storage.
- [ ] Record distinct, non-overlapping address ranges, routes, DNS behavior, and firewall rules for both VPNs.
- [ ] Use split routing unless an exit node is explicitly required.
- [ ] Keep SSH and service administration inaccessible from the public Internet.
- [ ] If the standalone WireGuard server must accept connections from the Internet, expose only its chosen UDP listener; do not expose SSH or application ports.
- [ ] Configure host firewall rules independently for each VPN and the public interface.
- [ ] Start with Tailscale as the sole administration path; test WireGuard separately before enabling both paths at once.
- [ ] If both are active, verify route selection, DNS, access controls, and recovery when either VPN disconnects.
- [ ] Verify an approved desktop can administer the server and an unapproved device cannot reach private services.
- [ ] Keep local-console or other out-of-band recovery available while changing VPN or firewall configuration.

Suggested private names:

```text
hybridos-server.internal
immich.internal
jellyfin.internal
open-webui.internal
ollama.internal
open-notebook.internal
calendar.internal
```

**Exit condition:** the Admin desktop can reach approved server services through the selected private path, no management port is public, and the two VPNs have tested, non-conflicting routes and firewall rules before concurrent use.

### DNS and browser behavior

Use the private DNS suffix and resolver consistently across the server, Admin desktop,
and approved clients. Browser DNS-over-HTTPS (DoH) can bypass the operating-system
resolver, preventing private names from resolving or sending private-name queries to a
public DoH provider. It can also bypass DNS-based filtering configured by a VPN provider.

- [ ] Configure private DNS as split DNS for private service names; keep public DNS behavior explicit.
- [ ] Configure Firefox Secure DNS/DoH to respect the private DNS policy, and verify private names do not go to a public DoH provider.
- [ ] Test name resolution from both the operating system and browser with Tailscale alone, WireGuard alone, and both active if concurrent use is intended.
- [ ] Confirm private service names fail to resolve from an unapproved network or device.

Proton VPN is a separate outbound VPN, not the server-to-desktop private network.
Proton-generated WireGuard configuration files connect a client to Proton VPN and may
set their own DNS resolver. Do not use one as the server's WireGuard peer configuration.
Keep downloaded configuration files private, and test DNS and routing before combining
Proton VPN with either private VPN. Proton recommends its own app on supported platforms
for provider-specific features; use a downloaded profile only when manual configuration
is needed.

Tailscale and Proton VPN can generally run at the same time: use Tailscale for private
server access and Proton VPN for public Internet egress. They are not automatic
failover paths. Avoid enabling a Tailscale exit node while Proton VPN is the default
route unless the combined routing is deliberately configured and tested. Check that
Proton VPN's kill switch and DNS settings do not block Tailscale connectivity or private
name resolution.

- [ ] Test Tailscale alone, Proton VPN alone, and both together.
- [ ] With both active, verify private server access, private DNS resolution, public Internet egress, and behavior when either VPN disconnects.

## 4. Create storage layout

- [ ] Record physical devices and mount points.
- [ ] Create configuration storage.
- [ ] Create database storage.
- [ ] Create document storage.
- [ ] Create photo storage.
- [ ] Create media storage.
- [ ] Create model/cache storage.
- [ ] Create backup storage.

Example:

```text
/srv/hybridos/config
/srv/hybridos/databases
/srv/hybridos/documents
/srv/hybridos/photos
/srv/hybridos/media
/srv/hybridos/models
/srv/hybridos/backups
```

- [ ] Use separate service users or container IDs.
- [ ] Deny normal application accounts write access to backup storage.
- [ ] Configure disk-health and capacity monitoring.
- [ ] Encrypt replaceable backup media.

**Exit condition:** every durable service has a documented volume and owner.

## 5. Configure backup and restore

- [ ] Back up server configuration and service definitions.
- [ ] Back up firewall and private-network configuration.
- [ ] Back up SSH and certificate configuration.
- [ ] Export databases using each application's native backup method.
- [ ] Keep one copy offline or off-site.
- [ ] Record exact restore commands.
- [ ] Perform at least one isolated restore test.

**Exit condition:** a clean host or isolated environment can be restored without relying on this chat.

## 6. Configure Proton mail

- [ ] Create a dedicated Account Two Proton Mail identity.
- [ ] Enable MFA and store recovery codes offline.
- [ ] Create a dedicated password-manager entry.
- [ ] Confirm that Proton Mail Bridge is supported and required.
- [ ] Install Bridge on the desktop only.
- [ ] Add the Bridge account to Thunderbird.
- [ ] Use only the Bridge-generated credential for Thunderbird.
- [ ] Test sending and receiving.
- [ ] Test logout and session revocation.
- [ ] Export important mail with a documented, encrypted backup procedure if needed.

Do not install Bridge on the server or Toxin.

**Exit condition:** mail works on the desktop and no Bridge credential exists on Toxin or Account One.

## 7. Choose calendar and contact authority

Choose one of these models:

### Option A — Proton only

- [ ] Use Proton Calendar and Proton Contacts.
- [ ] Accept that Proton Calendar is not a CalDAV source for Thunderbird or Toxin.
- [ ] Use read-only ICS subscriptions only for genuinely view-only calendars.

### Option B — private CalDAV/CardDAV

- [ ] Deploy a separately reviewed private DAV service.
- [ ] Bind it only to the private network.
- [ ] Configure HTTPS and certificate verification.
- [ ] Create Account Two calendar and address-book namespaces.
- [ ] Configure Thunderbird DAV support.
- [ ] Configure DAVx⁵ and Fossify on Toxin.
- [ ] Test offline changes and reconnect behavior.
- [ ] Back up and restore the DAV database.

### Option C — Nextcloud DAV

- [ ] Deploy Nextcloud only if files and DAV are both needed.
- [ ] Create a dedicated Account Two Nextcloud user.
- [ ] Generate a device-specific application password.
- [ ] Test CalDAV/CardDAV and account revocation.

**Exit condition:** one service is authoritative for each calendar and contact namespace.

## 8. Deploy Jellyfin

- [ ] Create a dedicated service account or container namespace.
- [ ] Mount media read-only where write access is unnecessary.
- [ ] Bind listeners to private interfaces or a private reverse proxy.
- [ ] Create a Toxin or Account Two media account.
- [ ] Configure private HTTPS if needed.
- [ ] Scan an initial library.
- [ ] Test playback and transcoding on intended clients.
- [ ] Back up Jellyfin configuration and database state.
- [ ] Restore configuration and test playback.

**Exit condition:** Jellyfin works privately and its configuration and database can be restored.

## 9. Deploy Immich

- [ ] Isolate database, cache, upload, and library storage.
- [ ] Configure private HTTPS or a private reverse proxy.
- [ ] Create a dedicated photo account.
- [ ] Configure Toxin automatic upload only for approved folders.
- [ ] Test upload and album access.
- [ ] Back up the database with Immich-compatible procedures.
- [ ] Back up original media separately.
- [ ] Restore both in an isolated environment.

**Exit condition:** photos upload privately and database plus originals can be restored.

## 10. Add optional AI services

### Ollama

- [ ] Pin a small model for initial testing.
- [ ] Measure memory and disk use.
- [ ] Bind to private interfaces only.
- [ ] Add authentication at the interface layer if exposed beyond local host.
- [ ] Stop if hardware becomes unstable or severely slow.

### Open WebUI

- [ ] Deploy as an optional interface for Ollama.
- [ ] Configure private-network access.
- [ ] Configure account authentication.
- [ ] Disable unrestricted shell tools initially.
- [ ] Keep provider credentials outside Markdown and containers.

### Open Notebook

- [ ] Give it a separate Account Two container and volume.
- [ ] Deny Account One storage and server administration paths.
- [ ] Disable external model access until explicitly reviewed.
- [ ] Define notebook export and database backup procedures.
- [ ] Test isolated restore.

### OpenCode

- [ ] Run it in a Git repository on the desktop or an isolated workspace.
- [ ] Require approval for destructive and credential-bearing actions.
- [ ] Never store `.env`, private keys, or tokens in a repository.
- [ ] Review generated diffs and run tests.
- [ ] Commit only after manual review.

**Exit condition:** AI services cannot reach host credentials or unrestricted shell access.

## 11. Configure Toxin

- [ ] Update Android security patches.
- [ ] Configure secure PIN and encryption.
- [ ] Create or enable a work profile if supported.
- [ ] Install F-Droid or F-Droid Basic.
- [ ] Verify package signatures and update channels.
- [ ] Install Tailscale or WireGuard.
- [ ] Install the Proton mobile mail client.
- [ ] Install the selected DAVx⁵ and Fossify packages only if DAV is deployed.
- [ ] Install Jellyfin and Immich clients.
- [ ] Configure Obsidian access only for approved folders.
- [ ] Verify Toxin cannot reach server administration interfaces.
- [ ] Record package IDs and signing fingerprints.

Account relationship:

- Toxin is a client for Account Two and approved services.
- Toxin is not Account One and receives no Admin SSH credentials.
- Toxin revocation must not revoke the Admin desktop.

**Exit condition:** Toxin reaches only the approved private services.

## 12. Configure Toxin loss procedure

- [ ] Remove Toxin from Tailscale or WireGuard.
- [ ] Revoke the Toxin DAVx⁵ application password.
- [ ] Revoke Nextcloud or document sessions if deployed.
- [ ] Revoke Immich and Jellyfin sessions.
- [ ] Revoke Open Notebook browser sessions.
- [ ] Revoke Toxin-only mail sessions.
- [ ] Remove Toxin from password-manager device access.
- [ ] Review recent service activity.
- [ ] Remote-wipe if appropriate.
- [ ] Verify Toxin cannot reconnect.

Test this procedure with a spare or test account before relying on it.

## 13. Build GhostOS

- [ ] Select a maintained live/removable base.
- [ ] Verify support for the target device.
- [ ] Configure encryption.
- [ ] Configure minimal or encrypted persistence.
- [ ] Create a separate identity and network profile.
- [ ] Exclude server SSH keys and Proton Bridge passwords.
- [ ] Test boot, lock, reset, shutdown, and updates.
- [ ] Document what is intentionally persistent.

**Exit condition:** GhostOS can be reset or rebuilt without affecting the server or recovery media.

## 14. Prepare recovery media

- [ ] Download official installer or rescue media.
- [ ] Verify the published signature or checksum.
- [ ] Write it to a labeled recovery USB.
- [ ] Boot it on the target machine.
- [ ] Confirm disk, network, and encryption tools are present.
- [ ] Store recovery instructions separately.
- [ ] Test access to a backup copy where possible.
- [ ] Keep the recovery USB independent from GhostOS.

**Exit condition:** the recovery USB boots, and a non-production backup can be accessed and restored.

## 15. Final acceptance test

- [ ] Server administration uses separate credentials.
- [ ] Direct root SSH and password SSH are disabled.
- [ ] Public service management ports are disabled.
- [ ] Toxin cannot reach server administration or Account One storage.
- [ ] Proton mail and Bridge credentials are in the correct places.
- [ ] Calendar authority is documented and unambiguous.
- [ ] Immich database and originals have a restore test.
- [ ] Jellyfin configuration and database have a restore test.
- [ ] Obsidian has an independent backup.
- [ ] OpenCode requires approval for dangerous operations.
- [ ] AI services cannot expose server credentials.
- [ ] Toxin loss is revocable and tested.
- [ ] GhostOS is isolated from primary credentials.
- [ ] Recovery media is boot-tested.
- [ ] Critical recovery steps work without this chat.

## 12.6 Archived: Account One Setup

> Retired 2026-11-29. Superseded by sections 1–11 above.

# Account One Setup

## Purpose

Account One is the primary HybridOS server and application account. It owns private
self-hosted services and operationally important data.

It is separate from:

- the host root account
- the administrative desktop account
- Account Two
- Toxin's Android application identity
- GhostOS
- Proton and external provider accounts

## 1. Hardware and Server Inventory

- [ ] Record CPU, RAM, storage, network hardware, and boot mode.
- [ ] Confirm BIOS or UEFI firmware is supported and up to date.
- [ ] Identify a bootable recovery method.
- [ ] Identify offline backup storage and available encrypted media.
- [ ] Record the physical location and authorized access list.
- [ ] Verify stable power and a UPS if the server is always on.

## 2. Operating System Installation

- [ ] Install a minimal supported Linux server distribution.
- [ ] Use full-disk encryption for supported storage.
- [ ] Configure a strong device and recovery passphrase.
- [ ] Create Account One only after installation.
- [ ] Never enable interactive root login for routine use.
- [ ] Configure automatic security updates.
- [ ] Configure time synchronization.
- [ ] Update firmware and operating-system packages.

Record:

- Operating system and version
- Filesystem layout
- Container runtime
- Kernel or virtualization mode
- Time zone
- Recovery owner

## 3. Account Boundary

### Root

- [ ] Disable direct SSH login for root.
- [ ] Store recovery credentials offline.
- [ ] Use root only for installation or emergency recovery.
- [ ] Never store root credentials in repositories or application containers.

### Account One

- [ ] Create a non-root server account.
- [ ] Use a unique password or hardware-backed SSH key.
- [ ] Disable password SSH login after key authentication is tested.
- [ ] Require MFA or a strong access control method for remote administration.
- [ ] Configure sudo access only for approved maintenance commands.
- [ ] Use separate SSH keys for Account One and the admin desktop.

### Admin Desktop

- [ ] Use the dedicated admin account for SSH and management clients.
- [ ] Do not share Account One application credentials with the desktop account.
- [ ] Keep credentials in a password manager.
- [ ] Enable automatic lock and full-disk encryption.

## 4. Storage Layout

Plan separate storage categories:

```text
/srv/hybridos/config
/srv/hybridos/databases
/srv/hybridos/documents
/srv/hybridos/photos
/srv/hybridos/media
/srv/hybridos/models
/srv/hybridos/backups
```

Rules:

- [ ] Keep replaceable models and caches separate from durable data.
- [ ] Do not expose backup storage for normal application writes.
- [ ] Use one owner or container namespace per service.
- [ ] Encrypt external backup media.
- [ ] Set volume limits and disk-health monitoring.
- [ ] Record mount points and filesystem devices.

## 5. Private Network

- [ ] Install Tailscale and standalone WireGuard on the server; enroll the Admin desktop in Tailscale and create a separate WireGuard peer for it.
- [ ] Use Tailscale as the initial managed administration path; treat standalone WireGuard as an independent direct tunnel or recovery path.
- [ ] Assign stable private hostnames and distinct, non-overlapping VPN address ranges.
- [ ] Store WireGuard private keys in protected host/device locations, never in the repository or notes.
- [ ] Restrict server listening ports to private interfaces where possible.
- [ ] Configure host firewall rules separately for Tailscale, WireGuard, and the public interface.
- [ ] Disable public SSH exposure.
- [ ] Deny all unexpected inbound traffic by default.
- [ ] Expose only the WireGuard UDP listener to the Internet if direct remote WireGuard connections require it; do not expose SSH or application ports.
- [ ] Enable exit or subnet routing only where explicitly required and document its routes.
- [ ] Test WireGuard separately before enabling both VPN paths concurrently; verify route selection and access after disconnecting either path.
- [ ] Add DNS names for Account One services.

Example private service layout:

```text
hybridos-server.internal
nextcloud.account-one.internal
jellyfin.account-one.internal
immich.account-one.internal
open-webui.account-one.internal
ollama.account-one.internal
```

Use names appropriate to the chosen private DNS solution.

## 6. Core Services

### Nextcloud AIO

- [ ] Deploy Nextcloud AIO in isolated containers.
- [ ] Create the Account One application administrator.
- [ ] Configure the data directory and database volume.
- [ ] Enable HTTPS with a trusted private certificate.
- [ ] Configure users and groups.
- [ ] Enable CalDAV and CardDAV.
- [ ] Test calendar and contact creation.
- [ ] Create Account One and service backup exports.

### Jellyfin

- [ ] Create a dedicated service account or container.
- [ ] Limit media volume access to required directories.
- [ ] Configure private HTTPS.
- [ ] Create the Account One media administrator.
- [ ] Test library scanning and client playback.

### Immich

- [ ] Create isolated database, cache, upload, and library volumes.
- [ ] Configure private HTTPS.
- [ ] Create the Account One photo administrator.
- [ ] Test mobile upload and album access.
- [ ] Restrict external sharing by default.

### Open WebUI and Ollama

- [ ] Deploy Ollama and Open WebUI.
- [ ] Create the Account One administrator.
- [ ] Bind management interfaces to the private network.
- [ ] Pin models and configuration versions.
- [ ] Disable unrestricted shell or external tool access initially.
- [ ] Configure audit and log retention.

## 7. Identity and Credentials

- [ ] Create unique credentials for every application.
- [ ] Use hardware-backed MFA where supported.
- [ ] Store passwords in a password manager.
- [ ] Use a dedicated SSH key for server administration.
- [ ] Keep Nextcloud application passwords separate from the server account password.
- [ ] Generate revocable API tokens only for approved integrations.
- [ ] Record the date, owner, and purpose of each credential.
- [ ] Never store credentials in Markdown, logs, shell history, or container files.

## 8. Backups

Back up:

- server configuration
- container definitions
- Nextcloud database and application data
- Jellyfin configuration
- Immich database and original media
- Open WebUI configuration
- Ollama models or model manifests
- firewall and DNS configuration
- SSH and certificate configuration

Rules:

- [ ] Use encrypted backup storage.
- [ ] Keep backup storage separate from normal application write access.
- [ ] Schedule database-aware backups.
- [ ] Record backup retention.
- [ ] Test restores in isolation.
- [ ] Verify all critical services can be restored.
- [ ] Keep at least one copy offline or off-site where practical.

## 9. Monitoring and Recovery

- [ ] Configure disk and filesystem alerts.
- [ ] Configure container or service health checks.
- [ ] Configure backup success and failure alerts.
- [ ] Monitor certificate expiration.
- [ ] Monitor CPU, memory, and network saturation.
- [ ] Create an emergency shutdown procedure.
- [ ] Create an account lockout and credential revocation procedure.
- [ ] Document recovery from server failure.
- [ ] Test recovery with each service stopped or isolated.

## 10. Integration with Account Two

- [ ] Do not grant Account Two host administration by default.
- [ ] Create separate Nextcloud accounts for Account One and Account Two.
- [ ] Keep CalDAV and CardDAV namespaces separated unless sharing is intentional.
- [ ] Create separate service storage for Account Two applications.
- [ ] Give Open Notebook its own account, container, storage, and network policy.
- [ ] Deny cross-account access except explicit shared resources.

## 11. Acceptance Checklist

Account One setup is complete when:

- [ ] Direct root SSH login is disabled.
- [ ] Server administration requires the admin account and approved SSH credentials.
- [ ] Public service exposure is disabled.
- [ ] Private network access is working.
- [ ] Nextcloud, Jellyfin, Immich, and local AI have private access.
- [ ] CalDAV and CardDAV are working.
- [ ] Database and media backups are tested.
- [ ] Account Two cannot access Account One host or data.
- [ ] Credential revocation and server recovery procedures are documented.
- [ ] No secrets are stored in project Markdown or application repositories.

## 12.7 Archived: Account Two Setup

> Retired 2026-11-29. Superseded by sections 1–11 above.

# Account Two Setup

## Purpose

Account Two is an isolated HybridOS application identity for mail, calendars, contacts,
research, and document work. It is not the server administrator account and must not
receive root or host-management access.

Account Two uses:

- Proton Mail for encrypted mail
- Proton Mail Bridge or a Proton-supported desktop client for mail access
- KMail on the admin desktop
- Nextcloud CalDAV and CardDAV on the HybridOS server
- DAVx⁵ and Fossify apps on Toxin
- Open Notebook for research and document work
- Tailscale or WireGuard for private access

## 1. Create the Identity

- [ ] Create an Account Two Proton Mail identity.
- [ ] Use a unique password and hardware-backed MFA where supported.
- [ ] Store recovery codes in an encrypted offline location.
- [ ] Create a dedicated Account Two password-manager entry.
- [ ] Create a dedicated Account Two Nextcloud user.
- [ ] Give the Nextcloud account only Account Two data and approved shared resources.
- [ ] Create a dedicated server application storage volume for Account Two.

## 2. Proton Mail and KMail

### Desktop Configuration

- [ ] Run Proton Mail Bridge on the admin desktop when Bridge is required.
- [ ] Keep Bridge credentials separate from the Proton account password.
- [ ] Create a dedicated KMail profile for Account Two.
- [ ] Configure Bridge SMTP and IMAP credentials in KMail.
- [ ] Use TLS and verify certificate behavior.
- [ ] Test sending and receiving mail.
- [ ] Confirm local KMail data is encrypted when device storage is encrypted.
- [ ] Remove or revoke Proton Bridge credentials from any unused machine.

### Security Rules

- [ ] Do not store the Proton password or Bridge password in server configuration files.
- [ ] Do not store mail credentials in Markdown, shell history, containers, or repositories.
- [ ] Do not forward mail between accounts without a documented reason.
- [ ] Define a retention policy for sent, received, and deleted mail.
- [ ] Back up important mail exports separately and encrypt them.

## 3. Nextcloud Account

- [ ] Confirm Account Two has its own Nextcloud account.
- [ ] Disable Account One server administration privileges.
- [ ] Configure a private display name and profile.
- [ ] Create only the folders, calendars, and address books Account Two needs.
- [ ] Disable external sharing by default.
- [ ] Configure MFA or stronger authentication where supported.
- [ ] Generate a Nextcloud application password for DAVx⁵ if the server requires it.

Example Account Two namespaces:

```text
Account Two
├── Documents
├── Calendar
├── Shared Calendar
├── Contacts
└── Open Notebook exports
```

## 4. CalDAV and CardDAV

- [ ] Enable CalDAV and CardDAV on Nextcloud.
- [ ] Create a primary Account Two calendar.
- [ ] Create an Account Two address book.
- [ ] Create shared calendars only for explicitly approved use.
- [ ] Restrict sharing to Account One or Toxin only as needed.
- [ ] Test calendar creation, modification, and deletion.
- [ ] Test contact creation, modification, and deletion.
- [ ] Test server restart and reconnect behavior.
- [ ] Verify private network access works without public exposure.

Recommended clients:

- KMail or another CalDAV/CardDAV-compatible desktop client
- DAVx⁵ on Toxin
- Fossify Calendar for calendar UI
- Fossify Contacts for contact UI

Do not sync a single shared calendar into Toxin without confirming that Toxin should hold
its contents. Revoke the Nextcloud application password to remove a lost or retired device.

## 5. Toxin CalDAV/CardDAV Setup

- [ ] Install F-Droid Basic or F-Droid.
- [ ] Install Tailscale or WireGuard.
- [ ] Verify Toxin can reach the Nextcloud private address.
- [ ] Install DAVx⁵.
- [ ] Add a separate DAVx⁵ account for Account Two.
- [ ] Use the Account Two Nextcloud application password.
- [ ] Select only Account Two calendars and address books.
- [ ] Install Fossify Calendar.
- [ ] Install Fossify Contacts.
- [ ] Test two-way calendar synchronization.
- [ ] Test two-way contact synchronization.
- [ ] Enable Android Work Profile separation if supported and appropriate.
- [ ] Verify deleting the DAVx⁵ account removes or disables the Nextcloud session.

## 6. Open Notebook

- [ ] Deploy Open Notebook as a server-hosted Account Two workload.
- [ ] Use a dedicated container or application service unit.
- [ ] Create a dedicated storage volume for notebooks and uploads.
- [ ] Create separate application credentials.
- [ ] Restrict network access to Account Two-approved private clients.
- [ ] Deny access to Account One host paths and server backups.
- [ ] Configure private HTTPS or a private reverse proxy.
- [ ] Configure account-level authentication.
- [ ] Select approved local or external model providers.
- [ ] Disable external provider access until it is explicitly reviewed.
- [ ] Define a backup format for exported documents and notebooks.

Open Notebook should run on the server for availability and backup consistency. The
desktop or Toxin device is only a client.

## 7. Obsidian and Documents

- [ ] Keep an Account Two Obsidian vault separate from Account One.
- [ ] Store the vault on Account Two Nextcloud storage if private sync is required.
- [ ] Exclude secrets and credentials from synced notes.
- [ ] Configure Toxin Obsidian access only for approved folders.
- [ ] Encrypt sensitive offline exports.
- [ ] Avoid using a public Obsidian sync account unless separately intended.

## 8. Model and External AI Controls

- [ ] Prefer Account Two Open Notebook with local Ollama models.
- [ ] Record each external model provider and purpose.
- [ ] Use separate API keys with expiration and least privilege.
- [ ] Do not send sensitive documents to external providers by default.
- [ ] Keep model credentials outside notebooks and Obsidian.
- [ ] Review prompts and uploads before external submission.
- [ ] Maintain an audit record for external integrations.

## 9. Storage and Backup

Back up:

- Account Two Nextcloud data
- Calendar and contact database data
- Open Notebook database and uploaded documents
- KMail exported mail or approved archive data
- Account Two Obsidian vault
- Account Two application configuration
- External provider configuration without secrets

Rules:

- [ ] Encrypt backups.
- [ ] Keep Account Two storage separate from Account One host credentials.
- [ ] Test Account Two restore into an isolated environment.
- [ ] Verify calendar, contact, notebook, and document recovery.
- [ ] Use separate Nextcloud credentials for backup administration.
- [ ] Keep one offline or off-site backup where practical.

## 10. Account Isolation

- [ ] No root or sudo access.
- [ ] No SSH access unless explicitly provisioned.
- [ ] No access to Account One application administrator accounts.
- [ ] No access to server backup storage.
- [ ] No access to server container configuration.
- [ ] No cross-account Nextcloud sharing unless documented.
- [ ] Separate API keys and application passwords.
- [ ] Separate DAVx⁵ accounts for Account One and Account Two.
- [ ] Separate calendar and contact namespaces.

## 11. Revocation Procedure

When Toxin or any Account Two client is lost:

- [ ] Disable or revoke the DAVx⁵ Nextcloud application password.
- [ ] Remove the lost device from Tailscale or WireGuard.
- [ ] Rotate Account Two Nextcloud credentials.
- [ ] Remove the device from KMail or desktop mail clients.
- [ ] Rotate Proton Bridge credentials if the lost device held them.
- [ ] Review recent Nextcloud, mail, VPN, and Open Notebook activity.
- [ ] Verify Account Two calendars and contacts remain recoverable.
- [ ] Create a replacement device profile with new credentials.

## 12. Acceptance Checklist

Account Two setup is complete when:

- [ ] Account Two has separate Proton and Nextcloud identities.
- [ ] Proton mail works through the dedicated KMail profile.
- [ ] Account Two CalDAV and CardDAV are private and backed up.
- [ ] Toxin sync is limited to Account Two approved calendars and contacts.
- [ ] Open Notebook is isolated on the server.
- [ ] Account Two cannot access host administration or Account One storage.
- [ ] External AI access requires approval.
- [ ] Lost-device revocation procedures are documented and tested.
- [ ] An isolated Account Two restore has succeeded.
- [ ] No credentials are stored in project Markdown or source repositories.

## 12.8 Archived: Toxin Setup

> Retired 2026-11-29. Superseded by sections 1–11 above.

# Toxin Android Setup

## Purpose

Toxin is the HybridOS Android client. It should provide private access to Account Two
services, Nextcloud files, calendars, contacts, media, and approved local applications.

Toxin is a client, not a HybridOS server:

- no server administration credentials
- no Host root access
- no Account One application administrator credentials
- no unrestricted Proton Bridge credentials
- no public storage or service exposure

## 1. Device Preparation

- [ ] Verify Android version and update support.
- [ ] Apply current Android security and firmware updates.
- [ ] Set a strong device PIN and unlock timeout.
- [ ] Enable secure lock screen and fingerprint or face authentication.
- [ ] Enable full-disk or file-based encryption.
- [ ] Disable unknown-source installs outside controlled F-Droid or Obtainium workflows.
- [ ] Remove manufacturer applications that cannot be disabled or audited.
- [ ] Configure Android backup encryption if Android backup is used.
- [ ] Export a recovery plan for lost or replaced devices.

Use an Android Work Profile or a dedicated device profile where supported.

## 2. microG Services (No Root)

microG is optional. It can provide some Google Play Services compatibility and push
notifications without rooting, but **the Android ROM must support signature spoofing**.
Installing the microG APKs alone does not add that ROM capability, and ordinary stock
Android builds generally cannot grant it to microG.

### Prerequisites

- [ ] Confirm the device's ROM explicitly supports microG signature spoofing.
- [ ] Prefer a maintained ROM with built-in microG support or documented signature
  spoofing support.
- [ ] Confirm the ROM/device combination is supported before unlocking or replacing the
  operating system.
- [ ] Back up data and confirm the device recovery process before any ROM change.
- [ ] Do not root the device or use privileged ADB/system-partition steps for this setup.
- [ ] If signature spoofing is unavailable without root, stop; use Android without microG
  or choose a supported ROM/device.

### Installation

1. Add the official microG F-Droid repository using the repository link or QR code on the
   official microG Downloads page. Verify its displayed signing fingerprint against the
   official page before trusting it.
2. Install **microG Services (GmsCore)** and **microG Companion (FakeStore)** from that
   repository.
3. Open microG Settings and review the self-check. Resolve only the checks supported by
   the ROM's documented, non-root settings.
4. Enable Google device registration and Cloud Messaging only if needed by apps you use.
   These features contact Google services; microG is not a guarantee of zero Google
   network traffic.
5. Reboot the device.
6. Set microG Services Core battery use to unrestricted or exempt it from battery
   optimization if reliable background push is desired.
7. Test only the specific apps that require Play Services compatibility and confirm
   F-Droid, DAVx⁵, calendar, contacts, and VPN still work.

The Services Framework Proxy (GsfProxy) is optional and intended for legacy C2DM
messaging; do not install it unless a specific app requires it. Do not install Google
Play Services alongside microG.

### Limitations and Review

- microG implements only a subset of Play Services; some apps will not work.
- Google account login, Play Integrity, DRM, Wallet, and banking-app checks may fail or
  behave differently. Do not rely on microG to bypass app security checks.
- Decide whether device registration, push messaging, or location backends are worth
  their network and privacy tradeoffs; leave unused features disabled.
- Review the signature-spoofing implementation and ROM updates as part of OS maintenance.
- Record the ROM name/version, microG versions, repository fingerprint, and enabled
  services in the device inventory.

Official references:

- [microG prerequisites](https://github.com/microg/GmsCore/wiki/Prerequisites)
- [microG installation guide](https://github.com/microg/GmsCore/wiki/Installation)
- [microG Downloads and F-Droid repository](https://github.com/microg/GmsCore/wiki/Downloads)
- [microG source code](https://github.com/microg/GmsCore)

## 3. Privacy and Network Profile

- [ ] Install Tailscale or WireGuard.
- [ ] Configure the Toxin device as a dedicated HybridOS client.
- [ ] Assign the device an identifiable name.
- [ ] Limit VPN routing to private or split-tunnel networks.
- [ ] Do not enable an exit node unless explicitly required.
- [ ] Configure private DNS or stable private Nextcloud addresses.
- [ ] Test server access before CalDAV and CardDAV setup.
- [ ] Verify the server administration interface is unreachable from the Toxin browser.

Recommended private services:

```text
Nextcloud
Jellyfin
Immich
Open WebUI
Open Notebook
Obsidian sync
```

Only expose services approved for Toxin access.

## 4. F-Droid Setup

- [ ] Install F-Droid or F-Droid Basic.
- [ ] Confirm the F-Droid package signature.
- [ ] Enable only required repositories.
- [ ] Keep system package updates separate from app update workflows.
- [ ] Review permissions before installing an app.
- [ ] Record package IDs and signing certificate fingerprints.
- [ ] Prefer F-Droid reproducible-build and source verification pages.

Recommended baseline:

| Purpose | App | Notes |
|---|---|---|
| App store | F-Droid Basic or F-Droid | Primary Toxin package source |
| Private network | Tailscale or WireGuard | Private VPN access |
| CalDAV/CardDAV sync | DAVx⁵ | Account Two and approved shared calendars |
| Calendar UI | Fossify Calendar | Use Android calendar provider accounts |
| Contacts UI | Fossify Contacts | Use DAVx⁵ CardDAV accounts |
| Direct-source updates | Obtainium | Established alternative updater |
| Optional updater fork | ObtainX | Stage and verify before adoption |
| Files | Nextcloud Android | Dedicated Account Two or shared account |
| Photos | Immich Android or device uploader | Dedicated Account Two upload account |
| Media | Jellyfin app | Account-specific media access |

## 5. Account Separation

Create independent Android accounts or profiles for:

- Account One mobile access, if ever approved
- Account Two Proton mail and Nextcloud data
- Toxin-only device and local applications
- Any shared or guest calendars

Rules:

- [ ] Use a dedicated DAVx⁵ account for Account Two.
- [ ] Do not reuse server SSH keys or server administrator credentials.
- [ ] Do not expose Account One application administrator credentials.
- [ ] Keep Proton password and Proton Mail Bridge credentials out of Toxin.
- [ ] Use separate Nextcloud application passwords.
- [ ] Use separate Nextcloud users for Account One and Account Two.

## 6. CalDAV and CardDAV

- [ ] Confirm Toxin can reach Nextcloud through Tailscale or WireGuard.
- [ ] Install DAVx⁵ from F-Droid.
- [ ] Add a dedicated Account Two DAVx⁵ account.
- [ ] Use HTTPS and verify the certificate.
- [ ] Use an Account Two Nextcloud application password.
- [ ] Select only the Account Two calendar and address book.
- [ ] Add only explicitly shared calendars.
- [ ] Install Fossify Calendar.
- [ ] Install Fossify Contacts.
- [ ] Grant calendar, contacts, and sync permissions explicitly.
- [ ] Test Account Two event creation from Toxin.
- [ ] Test event modification and deletion.
- [ ] Test contact creation and removal.
- [ ] Verify changes reach the server and another client.
- [ ] Test offline changes and reconnect synchronization.

Do not sync private Account One calendars by default.

## 7. Proton and Mail

- [ ] Use a supported Proton mail client or mobile mail app when direct mail access is needed.
- [ ] Use a dedicated Account Two Proton identity.
- [ ] Enable hardware-backed MFA or device access controls.
- [ ] Do not copy Proton Bridge passwords to Toxin.
- [ ] Limit notifications to preview settings acceptable for Toxin.
- [ ] Test mail logout and credential revocation.

## 8. Nextcloud Files

- [ ] Install the Nextcloud Android app from F-Droid or a verified source.
- [ ] Add only the Account Two Nextcloud account or explicitly shared Account One resources.
- [ ] Disable public-link creation unless needed.
- [ ] Use private VPN access.
- [ ] Configure automatic upload only for approved folders.
- [ ] Test document download and upload.
- [ ] Review device local storage and remove sensitive cached files where appropriate.

## 9. Obsidian

- [ ] Keep Account One and Account Two vaults separate.
- [ ] Configure the Account Two Nextcloud vault only if private sync is required.
- [ ] Limit Toxin to approved folders.
- [ ] Exclude credentials and secrets from synced notes.
- [ ] Encrypt sensitive offline exports.
- [ ] Test synchronization conflict handling.

## 10. Open Notebook

- [ ] Confirm Open Notebook is server-hosted and authenticated.
- [ ] Open it only through the private network.
- [ ] Verify Toxin cannot reach host administration or Account One storage.
- [ ] Do not store API keys or server credentials in browser data.
- [ ] Use Account Two's dedicated browser profile or private session.
- [ ] Clear browser session data when the device is returned or retired.

## 11. Media and Photos

### Jellyfin

- [ ] Install a verified Jellyfin Android client.
- [ ] Create a dedicated Toxin media user or approved profile.
- [ ] Restrict downloads to explicit content.
- [ ] Review offline storage and remove downloads when no longer needed.

### Immich

- [ ] Install a verified Immich Android client.
- [ ] Use a dedicated Account One or Account Two photo account.
- [ ] Configure automatic upload only for approved photo directories.
- [ ] Enable private VPN access.
- [ ] Review camera sync permissions.

## 12. App Update and Package Review

### Obtainium

- [ ] Install Obtainium from F-Droid or its verified source.
- [ ] Configure only reviewed app sources.
- [ ] Use explicit update approval first.
- [ ] Verify signing certificate or reproducible-build status.
- [ ] Review installer and download permissions.
- [ ] Avoid adding APKMirror or uncontrolled mirrors for sensitive apps.

### ObtainX

- [ ] Treat ObtainX as an optional Obtainium fork.
- [ ] Verify that the package is `dev.bikram.obtainx`.
- [ ] Compare the installed signing certificate with the upstream publication.
- [ ] Test update migration and app database imports.
- [ ] Remove Obtainium or ObtainX tracking entries for apps managed by F-Droid.
- [ ] Keep ObtainX in a staged profile until repeated updates succeed.

### Modern-Apps

- [ ] Do not install the ecosystem wholesale.
- [ ] Select individual applications by purpose.
- [ ] Review source, package ID, network behavior, and permissions.
- [ ] Confirm the signing certificate for each package.
- [ ] Test the app in a work profile before production use.

## 13. Permissions and Network Auditing

- [ ] Review Android app permission manager monthly.
- [ ] Deny contacts, calendar, location, microphone, and camera access unless required.
- [ ] Remove notification access for apps that do not need it.
- [ ] Disable background data for low-trust or rarely used apps.
- [ ] Review VPN and private-network DNS connections.
- [ ] Review battery and data use for unexpected activity.
- [ ] Keep an app inventory with package ID and purpose.

## 14. Backup and Restore

- [ ] Back up account and app configuration outside Toxin where possible.
- [ ] Export calendar and contacts independently.
- [ ] Export only approved encrypted backups.
- [ ] Document DAVx⁵ account reconfiguration.
- [ ] Document Nextcloud and Immich reinstallation.
- [ ] Document F-Droid repository configuration.
- [ ] Test a clean-device setup procedure.
- [ ] Verify account recovery and lost-device procedures.

## 15. Loss or Retirement

Immediately:

- [ ] Revoke the Toxin DAVx⁵ application password.
- [ ] Remove Toxin from Tailscale or WireGuard.
- [ ] Revoke the Nextcloud app password or account session.
- [ ] Revoke Immich and Jellyfin sessions.
- [ ] Revoke Open Notebook browser sessions.
- [ ] Rotate Proton credentials if exposed.
- [ ] Review recent VPN, Nextcloud, mail, and media activity.
- [ ] Remotely wipe the device if enabled and appropriate.
- [ ] Verify the device cannot reconnect after revocation.

## 16. Acceptance Checklist

Toxin setup is complete when:

- [ ] F-Droid is the primary package source.
- [ ] microG is either not installed or passes the documented no-root, signature-spoofing
  setup and app compatibility tests.
- [ ] The VPN gives private access to approved HybridOS services.
- [ ] Account Two DAVx⁵ sync uses a dedicated account.
- [ ] Fossify Calendar and Contacts use Android accounts created by DAVx⁵.
- [ ] Proton and server credentials are separated.
- [ ] Account One administration is inaccessible.
- [ ] Nextcloud, Immich, Jellyfin, and Open Notebook access is restricted.
- [ ] Obtainium or ObtainX updates require reviewed signatures or sources.
- [ ] Device loss procedures have been tested.
- [ ] No secrets are stored in project Markdown or app configuration repositories.
