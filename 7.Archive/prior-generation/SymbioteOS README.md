---
type: reference
source: "SymbioteOS repo README (pasted 2026-11-28)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole, readme]
---

# SymbioteOS

HybridCloudConsole is a documentation-first, privacy-oriented personal computing project. It combines a private server, a separate administration desktop, an Android client called Toxin, selected Proton services, local AI tools, an Obsidian knowledge layer, GhostOS, and an independent recovery process.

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
HybridCloudConsole server — Account One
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

- [HybridCloudConsole architecture blueprint](./HybridCloudConsole%20Architecture.md)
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
