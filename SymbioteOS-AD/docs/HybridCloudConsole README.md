---
type: reference
source: "HybridCloudConsole repo (pasted 2026-11-28)"
created: 2026-11-28
tags: [hybridcloudconsole, symbioteos-family]
---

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
