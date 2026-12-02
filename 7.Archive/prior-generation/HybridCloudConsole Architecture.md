---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# HybridCloudConsole Blueprint

## Goal

HybridCloudConsole is a privacy-oriented, recoverable personal computing environment made from:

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

Toxin is **connected** to HybridCloudConsole and should be able to reach carefully selected services through the private network. It is **separate** from the server administrator role:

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
| Admin desktop     |---SSH / management-------| HybridCloudConsole server   |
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
/srv/hybridcloud/config
/srv/hybridcloud/databases
/srv/hybridcloud/documents
/srv/hybridcloud/photos
/srv/hybridcloud/media
/srv/hybridcloud/models
/srv/hybridcloud/backups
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
