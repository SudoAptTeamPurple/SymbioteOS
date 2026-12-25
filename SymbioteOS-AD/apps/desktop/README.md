---
type: reference
created: 2026-12-24
tags: [apps, build, rhel]
---

# Symbiote desktop apps

One package that puts **Symbiote Genome**, **Symbiote Hypha**, **Symbiote Synapse** and **Symbiote Circadian** in the app menu. It runs the same web files as the Claude copies (`../symbiote-code`, `../symbiote-notes`, `../content-calendar-mail`) in Electron, without needing the Claude app.

## Install on RHEL 10

```sh
sudo dnf install ./symbiote-apps-1.0.1-1.x86_64.rpm
```

Optional parts, each used only when it is there:

| For | Install |
|---|---|
| RHEL AI in Code and Notes | `sudo dnf install goose-redhat`, then open a new terminal once |
| Signing in to GitHub | GitHub's own `gh`: `sudo dnf install 'dnf-command(config-manager)'`, `sudo dnf config-manager --add-repo https://cli.github.com/packages/rpm/gh-cli.repo`, `sudo dnf install gh` |
| Mail | Proton Mail Bridge (needs a paid Proton plan) and `sudo dnf install libsecret` |

Remove it with `sudo dnf remove symbiote-apps`. Settings and calendar items stay in `~/.config/symbiote-apps/`.

## How the apps connect

- Notes and Code share one vault folder. It is found by itself when it holds `1.Home/Home.md`; otherwise press **Choose folder**.
- Code opens Notes beside the editor (Ctrl+Shift+N). AI answers and selected code can be saved to `0.Inbox/`, and a note can be opened in either app.
- Notes has a GitHub tab: commit chosen notes, get changes, send. Code adds clone, branches, merging and pull requests.
- Mail and Calendar are two menu entries for one window. The calendar's week can be put in an email.

## What each app may do

The rules are in `src/rules.js` and run in the main process, not in the page.

| App | Files | Programs |
|---|---|---|
| Code | the account's own access, like any editor | any, plus a terminal |
| Notes | the chosen vault only; never hidden folders, or `Archives/` and `Downloads/` when the vault is the home folder | a short list of git commands, and RHEL AI |
| Mail, Calendar | none; can only show saved attachments | the packaged mail helper, and storing the Bridge password in the keyring |

Pages load nothing from the internet, so remote images in notes do not show. Sending mail, sending to GitHub and asking an AI each stop at a gold Membrane step first. RHEL AI runs without tools: it can answer, not act.

## Build

Needs Node 22 and `rpm-build`.

```sh
npm ci
npm test          # rules, storage, page server, git parsing
npm start         # Notes from this folder; for another app: npx electron . --app=code
npm run rpm       # release/symbiote-apps-<version>-1.x86_64.rpm
```

`src/` is the shell, `page/` the bridge that gives pages the `claude.use(...)` calls, fonts and icons, `build/stage.sh` copies the web files into `web/` (not in Git). Fonts are Syne, Inter and JetBrains Mono (SIL Open Font License, included).

Not packaged yet: the tabs in Notes' Apps panel (Docs & Sheets, Drive, Reader and the vault tools).
