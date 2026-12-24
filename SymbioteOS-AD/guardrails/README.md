# Agent guard rails

Rules that keep AI agents (Claude Code first) away from secrets, private writing and
risky commands, set up separately for each Linux account.

| Account | Profile | What it is for |
|---|---|---|
| Account One | `symbioteos` | The vault, the server, admin work |
| Account Two | `creative` | Writing, a newsletter and a brand, plus mail |

Nothing here changes a machine by itself. `apply.py` does a dry run unless you add `--apply`.

## What is in this folder

| File | What it does |
|---|---|
| `symbioteos.settings.json` | Deny and ask rules, sandbox and hook for Account One |
| `creative.settings.json` | Deny and ask rules, sandbox and hook for Account Two |
| `hooks/block-secret-paths.py` | Checks each Bash command before it runs and refuses ones that touch secret folders, read the keyring or upload a private folder |
| `apply.py` | Merges a profile into `~/.claude/settings.json`, installs the hook and (Account Two) writes per-folder fences. Backs up every file first |
| `git-hooks/pre-commit` | Refuses a commit that adds a file outside the `.gitignore` allow-list, a secret-type file (keys, password, contact or mail exports), or a key-shaped string. Prints file names and kinds only, never values |
| `test/run-test.sh` | 32 checks on the three pieces above, using a fake home folder |

## What the rules block

The real wall is the **sandbox** plus the **Read deny rules**: Claude Code cannot open the
file at all, and every Bash command runs inside a sandbox that also can't read those paths.
Bash pattern rules and the hook are a second fence, because a command can always be worded
another way.

### Both accounts

| Rule | Why |
|---|---|
| No Read or Edit of `~/.ssh`, `~/.gnupg`, `~/Archives` | Keys and old exports |
| No Read of the keyring, `~/.password-store`, Proton Mail Bridge and Proton app folders, Thunderbird, Firefox, the symbiote-browser profile and symbiote-mail config | Mail passwords, browser cookies and saved logins |
| No Read of `.env`, `*.pem`, `*.key`, `*.kdbx`, `id_*` anywhere in home | Secrets in project folders |
| No Read of Claude's, GitHub CLI's and git's own sign-in files | Tokens that open your accounts |
| No Edit of `~/.claude/settings.json` or `~/.claude/hooks` | An agent can't loosen its own rules |
| No `secret-tool`, `pass show`, `gpg --export-secret-keys` | Reading the keyring from the shell |
| No `git add -f` and no `git push --force` | AGENTS.md hard rules |
| Bypass-permissions mode turned off | The rules can't be skipped with a flag |
| Sandbox on, strict, fails closed | No command runs outside it |

### Account One (`symbioteos`) adds

| Rule | Why |
|---|---|
| No Read or Edit of `~/Downloads`, `~/backups` | AGENTS.md: never read or move these |
| No Read of WireGuard keys, Tailscale state, `/etc/shadow`, SSH host keys, systemd credentials | Server and network keys |
| No Read or Edit of `/srv/hybridcloud` backups, databases, photos, documents | Server data |
| No Edit of `Archive/` (and the older `7.Archive/`) | Archive stays read-only |
| No `tailscale down/logout`, no stopping `tailscaled` | Would cut remote access |
| **Ask first:** `sudo`, `apt`, `dnf`, `rpm`, `flatpak`, `systemctl` changes, `git push`, `rm -rf`, `docker`, `podman`, firewall tools, `restic`, `proton-drive`, edits to `.gitignore`, `AGENTS.md`, `CLAUDE.md`, `/etc`, `/srv` | Privileged or hard to undo |

### Account Two (`creative`) adds

| Rule | Why |
|---|---|
| No Read of mail attachments in Downloads | Other people's files |
| No `sudo` at all | This account has no admin work |
| **Ask first:** any tool whose name has publish, send, post, schedule, share or upload; `git push`, `curl`, `wget`, `rm -rf` | Nothing goes public or leaves the machine without you |
| **Folder fences** (written by `apply.py`): each brand folder can't read the other brands or the private folder; the private folder can't read the brands, and asks before any connector, web fetch or web search | Keeps brands apart and keeps unpublished writing out of posts |
| Hook refuses any upload command (`curl`, `scp`, `rsync`, `rclone`, `gh`, `git push` …) that names the private folder | A second fence on the same thing |

## Skills for each account

Each Linux account has its own `~/.claude`, so skills and plugins are already separate.
Turn on only the ones each account needs.

**Account One (`symbioteos`):** shieldvault-skills, docker-skills, homelab-docker-ops,
obsidian, claude-security, cloudflare and hostinger if you use them, plus the three
SymbioteOS skills (record-the-work, safe-privileged-change, backup-restore-test).

**Account Two (`creative`):** brand-voice, social-media-skills, ghost-writer, humanizer,
canva, marketing, marketing-ideas, marketing-psychology, adobe-for-creativity,
image-generation, plus shieldvault-skills.

How to scope them:

1. Sign in to each account and run `/plugin` in Claude Code. Install or turn on only that
   account's list. This is saved as `enabledPlugins` in that account's `~/.claude/settings.json`.
2. Put the three SymbioteOS skills in Account One's `~/.claude/skills/` only.
3. To block a skill that came with a plugin you otherwise want, add a deny rule such as
   `"Skill(docker-skills:docker-agent-deploy)"` to that account's settings.
4. Check with `/plugin` and `/permissions` in each account.

## Apply it

Run these yourself, in a terminal, signed in to the account named. Nothing is changed until
you add `--apply`.

### Both accounts, once (from an admin account)

```bash
sudo apt-get install bubblewrap socat   # Debian, Ubuntu
sudo dnf install bubblewrap socat       # RHEL, Fedora
```

The sandbox needs these, and the profiles refuse to start Claude without a working sandbox.

### Account One

```bash
stat -c %a ~                       # should print 700
chmod 700 ~                        # only if it didn't
cd ~/SymbioteOS-AD/guardrails
python3 apply.py symbioteos --other-home /home/ACCOUNT_TWO     # dry run, read it
python3 apply.py symbioteos --other-home /home/ACCOUNT_TWO --apply
cd ~ && git config core.hooksPath SymbioteOS-AD/guardrails/git-hooks
SymbioteOS-AD/guardrails/git-hooks/pre-commit --all            # check the vault now
```

### Account Two

Copy the folder over from Account One:

```bash
sudo cp -r ~/SymbioteOS-AD/guardrails /home/ACCOUNT_TWO/guardrails
sudo chown -R ACCOUNT_TWO: /home/ACCOUNT_TWO/guardrails
```

Then, signed in as Account Two:

```bash
stat -c %a ~ ; chmod 700 ~
cd ~/guardrails
python3 apply.py creative --private ~/PRIVATE_FOLDER \
  --brand ~/BRAND_ONE --brand ~/BRAND_TWO --other-home /home/ACCOUNT_ONE          # dry run
python3 apply.py creative --private ~/PRIVATE_FOLDER \
  --brand ~/BRAND_ONE --brand ~/BRAND_TWO --other-home /home/ACCOUNT_ONE --apply
```

### Check it worked

Start `claude` in each account and run `/status`, `/permissions` and `/sandbox`. Then ask it
to read `~/.ssh/config`: it should refuse.

To undo, copy back the `.bak-YYYY-MM-DD` file that `apply.py` printed.

## Limits

- These rules cover **Claude Code only**. Copilot CLI and OpenCode don't read them. What
  protects you from every agent is separate Linux accounts with home folders at mode 700.
- Bash rules and the hook can be worded around; the sandbox and Read deny rules can't.
- A secret in a file the agent is allowed to open is still exposed. Keep secrets in places
  the rules deny, and keep exports in `~/Archives` moved into a password manager or an
  encrypted folder.
- The pre-commit check catches common key shapes, not every secret. Copied-in app source can trip it on keys the app's makers publish; check the file's origin before you treat it as yours.

## Test

```bash
bash SymbioteOS-AD/guardrails/test/run-test.sh     # expect: passed 32, failed 0
```
