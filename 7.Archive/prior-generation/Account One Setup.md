---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# Account One Setup

## Purpose

Account One is the primary HybridCloudConsole server and application account. It owns private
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
/srv/hybridcloud/config
/srv/hybridcloud/databases
/srv/hybridcloud/documents
/srv/hybridcloud/photos
/srv/hybridcloud/media
/srv/hybridcloud/models
/srv/hybridcloud/backups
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
hybridcloudconsole-server.internal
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
