---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# Toxin Android Setup

## Purpose

Toxin is the HybridCloudConsole Android client. It should provide private access to Account Two
services, Nextcloud files, calendars, contacts, media, and approved local applications.

Toxin is a client, not a HybridCloudConsole server:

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
- [ ] Configure the Toxin device as a dedicated HybridCloudConsole client.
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
- [ ] The VPN gives private access to approved HybridCloudConsole services.
- [ ] Account Two DAVx⁵ sync uses a dedicated account.
- [ ] Fossify Calendar and Contacts use Android accounts created by DAVx⁵.
- [ ] Proton and server credentials are separated.
- [ ] Account One administration is inaccessible.
- [ ] Nextcloud, Immich, Jellyfin, and Open Notebook access is restricted.
- [ ] Obtainium or ObtainX updates require reviewed signatures or sources.
- [ ] Device loss procedures have been tested.
- [ ] No secrets are stored in project Markdown or app configuration repositories.
