---
type: reference
source: "HybridCloudConsole repo (github.com/[account-redacted]/HybridCloudConsole)"
created: 2026-11-28
tags: [symbioteos, hybridcloudconsole]
---

# Account Two Setup

## Purpose

Account Two is an isolated HybridCloudConsole application identity for mail, calendars, contacts,
research, and document work. It is not the server administrator account and must not
receive root or host-management access.

Account Two uses:

- Proton Mail for encrypted mail
- Proton Mail Bridge or a Proton-supported desktop client for mail access
- KMail on the admin desktop
- Nextcloud CalDAV and CardDAV on the HybridCloudConsole server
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
