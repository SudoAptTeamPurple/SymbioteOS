---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# HybridCloudConsole Step-by-Step Guide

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
hybridcloudconsole-server.internal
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
/srv/hybridcloud/config
/srv/hybridcloud/databases
/srv/hybridcloud/documents
/srv/hybridcloud/photos
/srv/hybridcloud/media
/srv/hybridcloud/models
/srv/hybridcloud/backups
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
