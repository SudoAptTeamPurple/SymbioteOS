---
type: reference
created: 2026-11-30
tags: [agents, vault, sysadmin]
---

# Agent Instructions — SymbioteOS Vault + Linux Admin

Rules for AI agents (Claude Code, GitHub Copilot CLI, OpenCode, others) working in this
Obsidian vault or administering this Linux machine. Read it all before acting. When this file
conflicts with a note, this file wins for *how you work*; [[SymbioteOS Master System]] wins
for *what the system is*.

## 1. Hard rules (never break, never "just this once")

1. **No secrets in the vault or Git.** Passwords, API keys, tokens, private/WireGuard keys,
   recovery codes, `.env` files, unredacted logs → password manager only. If you find one, stop and tell the human.
2. **Human approval before anything destructive or privileged:** deleting files outside your
   own edits, `sudo`, package installs/removals, editing `/etc`, service restarts, firewall/VPN/SSH changes, `git push`.
3. **Nothing is exposed publicly.** Services bind to the tailnet IP and `127.0.0.1` only, never `0.0.0.0`.
   No public SSH. Never touch the shared household router (no admin access; that is a deliberate blocker).
4. **Documentation first.** Listing a service in a note does not mean it is deployed. Never write
   "deployed/done" unless you verified it on the machine.
5. **Never break the admin path while using it.** Tailscale is the only remote admin path. Do not stop,
   reconfigure, or firewall it from a remote session.
6. **Don't guess. Ask.** If a step is ambiguous, a command could be irreversible, or the notes disagree with
   the machine, report it and wait.

## 2. The machine

**Reinstalled with RHEL on 2026-12-24.** Only the OS and login rows were confirmed on the new system. Everything marked *(Debian era)* was recorded before the reinstall: check it before relying on it.

| Fact | Value (verify before relying on it) |
|---|---|
| Hostname / tailnet node | *(Debian era)* `[host-redacted]` / `[node-redacted]`, Tailscale `[tailnet-ip-redacted]` |
| Hardware | *(Debian era)* Surface Pro 4, i5-6300U, 8 GiB RAM, Intel HD 520 |
| OS | RHEL 10.3 (Coughlan), confirmed by the human 2026-12-24 |
| Kernel | Check with `uname -r`. The Debian system ran linux-surface (`7.3.6-1-surface`) |
| Network | *(Debian era)* Wi-Fi only (`wlp2s0`), shared router, no port forwards |
| Login | `[user-redacted]` (in `wheel`, which gives `sudo`) |
| Installed | Not recorded since the reinstall. Check with `rpm -q <package>` and `systemctl is-enabled <unit>` |
| To check first | `sshd`, `firewalld`, SELinux (`getenforce`), Tailscale and Red Hat remote management (`sudo rhc status`) |

One box plays two roles (see [[Tailnet Record]]): **Account One** = future headless server account
(scoped sudo, SSH target, runs services); **Account Two** = admin desktop (GUI, Obsidian, VS Code, full sudo).
Run `id` and confirm which account you're in before doing admin work.

## 3. Linux administration

### Approval tiers
| Tier | Examples | Rule |
|---|---|---|
| **Free** (read-only) | `systemctl status`, `journalctl`, `ip a`, `ss -tulpn`, `tailscale status`, `df -h`, `free -h`, `dnf check-upgrade`, `rpm -q`, `getenforce`, `SymbioteOS-AD/backend/bin/status.sh` | Run freely |
| **Ask first** | `sudo` anything, `dnf install/upgrade/remove`, `rpm -i/-e`, `flatpak install`, `setenforce`, `rhc connect/disconnect`, `systemctl enable/disable/restart`, edits under `/etc` or `/srv`, sudoers, SSH config, firewall rules, containers, cron/systemd timers | State the exact command and its effect, then wait |
| **Never** | Disable/replace the linux-surface kernel, `rm -rf` on `/`, `/etc`, `/srv`, `/home`; expose ports publicly; root SSH or password SSH; store keys on disk unencrypted; Tailscale exit node without explicit request | Refuse and explain |

### How to make a change
1. **Check the phase.** Follow the gates in [[Network Phase Tracker]] and [[Account One Tracker]].
   Don't deploy services before networking is done and a backup has been restored in a test.
2. **Back up before you edit:** `sudo cp -a /etc/foo.conf /etc/foo.conf.bak-$(date +%F)`.
3. **One change at a time,** then verify (`systemctl status`, `journalctl -u <unit> -n 50`, test from a second device for network changes).
4. **Keep a way back.** Have local console access (physical) available for VPN, firewall, or SSH changes.
5. **Record it in the vault** (see 4.4). An unrecorded change is a bug.

### System conventions
- Service data lives under `/srv/hybridcloud/{config,databases,documents,photos,media,models,backups}`.
- On RHEL, services run as rootless Podman containers (`SymbioteOS-AD/apps/media-server/setup.sh`), not Docker.
- Planned services (tailnet only): Immich `:2283`, Jellyfin `:8096`, Open WebUI `:3000`. Nextcloud is **dropped**.
- Backups: encrypted and incremental (restic/borg), pushed with the Proton Drive CLI. Proton Drive is **never the only copy**.
  A backup isn't trusted until a restore has been tested in isolation.
- Reserved ranges: Tailscale 100.x CGNAT; standalone WireGuard `10.100.0.0/24` (deferred).
- Red Hat Hybrid Cloud Console: remote management (`yggdrasil`) conflicts with Tailscale being the only remote admin path. Don't enable it.
- Proton VPN is outbound-only, never the server's peer config. Enable it only after kill-switch/DNS coexistence with Tailscale is tested.
- Don't remove the desktop environment from Account One until browser-based logins (e.g. `proton-drive auth login`) are done.
- Wi-Fi powersave stays off (`wifi.powersave 2`); lid/suspend must be disabled before going headless.
- Keep GhostOS (experiments) and the recovery USB separate. Never put server or mail credentials on GhostOS.

## 4. The vault

Path: **the home folder itself** (`/home/[user-redacted]`, since 2026-11-30). The vault and the user's private files
share one root, so:
- `.gitignore` is an **allow-list** (`/*` ignores everything; `!/…` lines allow vault paths). Never remove `/*`,
  never `git add -f`, and add a `!/` line only for a new vault folder, after checking what it contains.
- **Never read, move, index or commit** `Archives/` (password exports, keys, account backups), `Downloads/`,
  or any dotfolder (`.ssh`, `.gnupg`, `.config`, `.claude*`, `.copilot`).
- **Other vaults are off-limits.** The LifeOS (personal desktop) and Mobile (Toxin) vaults belong to the
  normal-user account and have their own `AGENTS.md`. Never read, copy into, or edit them from here.
- Scripts must scope to vault files via `git ls-files --cached --others --exclude-standard`, never `$HOME` wholesale.

### 4.1 Layout
| Folder | Holds | Agent rule |
|---|---|---|
| `0.Inbox/` | New captures; default location for new notes | Put new unsorted notes here |
| `1.Home/` | [[Home]], [[Projects]], [[MOC Index]], [[Vault Map]], [[Vault Conventions]] | Update links when adding hubs |
| `2.Systems/` | [[SymbioteOS Master System]] (canonical), trackers, records, [[Services Stack]] | Edit to record real state |
| `3.Protocols/` | Step-by-step SOPs | One procedure per note |
| `4.Knowledge/` | Reference notes ([[Resources]]), future MOCs | Permanent, reusable knowledge |
| `4.Knowledge/Audio Notes/` | Audio (gitignored) + transcript notes | Never commit audio |
| `5.Journal/Clippings/` | Web Clipper output + [[Clippings Index]] | Don't edit clip bodies; add an index row |
| `5.Journal/Daily/` | `YYYY-MM-DD.md` from [[Daily Template]] | Append, don't rewrite past entries |
| `6.Templates/` | Templates (`{{date}}`, `{{title}}`) | Edit only when asked |
| `7.Archive/prior-generation/` | Retired HybridCloudConsole docs | **Read-only history** |
| `SymbioteOS-AD/` | Admin-desktop scripts (`backend/`) + [[AD-Home]] | Code; scripts must not print secrets |
| `.obsidian/` | App config (mostly gitignored) | Don't edit while Obsidian is open |

### 4.2 Note rules
- **Frontmatter on every note:** `type` (note, index, system, tracker, record, protocol, reference, daily, moc),
  `created: YYYY-MM-DD`, `tags: [...]`, plus `updated`, `status`, `source`, `project: "[[...]]"` when relevant.
  `README.md` and `CLAUDE.md` are the exceptions.
- **Link by note name, not path:** `[[Network Phase Tracker]]`, not `[[2.Systems/Network Phase Tracker]]`.
  This only works if filenames are **unique across the vault**, so never create a second note with an existing name.
- **No duplicates.** Don't copy notes into other folders. Link to them. One canonical note per topic.
- **Every new note gets an inbound link** from the right index (Systems, Protocols, Journal, Clippings, Audio Notes, or MOC Index).
- **Renaming a note means updating every `[[link]]` to it** (`grep -rn '\[\[Old Name' .`). Obsidian only does this automatically when it does the rename itself.
- Put example syntax in backticks (`` `[[Wikilinks]]` ``) so it doesn't create a broken link.
- Tasks: `- [ ]` open, `- [x]` done, `- [?]` someday.
- Keep entries dated: use absolute dates (`2026-11-30`), never "today" or "last week".

### 4.3 Canonical sources
- System design and decisions → [[SymbioteOS Master System]] (decisions go in with a date).
- Live progress → [[Network Phase Tracker]], [[Account One Tracker]].
- Current state → [[Tailnet Record]], [[Services Stack]].
- Notes in `7.Archive/` are history. If one disagrees with the Master doc, the Master doc wins.

### 4.4 Recording work
After any system change or vault reorganisation:
1. Tick or add the checkbox in the relevant tracker.
2. Update the matching record note (state, not history).
3. Add a dated line to today's `5.Journal/Daily/YYYY-MM-DD.md`, creating it from the template if it doesn't exist.
4. Record a decision in the Master doc as `**Decision YYYY-MM-DD:** ...`.

### 4.5 Git
- Branch `main`. Remotes: `origin` → `HybridCloudConsole`, `symbioteos` → `SymbioteOS`. **Ask which remote before pushing; never push without approval.**
- Commit messages: a short summary line, then a body listing what changed. Group related edits into one commit.
- Check `git status` before committing. Never commit audio, `.env`, keys, `*.bak`, databases or archives (see `.gitignore`).
- `SymbioteOS-AD/backend/hooks/vault-sync.sh` runs `git add -A`, so verify `.gitignore` covers anything sensitive before running it.

## 5. Before you finish
- [ ] No secrets, keys, or private IPs beyond those already recorded in [[Tailnet Record]]
- [ ] No broken `[[links]]` and no duplicate filenames
- [ ] New notes have frontmatter and an inbound link
- [ ] System changes are recorded (4.4) and verified on the machine
- [ ] Report exactly what you did, what you skipped, and what needs the human
