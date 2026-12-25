# SymbioteOS

Obsidian vault for **SymbioteOS** — a documentation-first, privacy-oriented personal computing system (Hostcore, Remora, Tendrils, Symbiote Colony, Membrane, Spore). It is not an operating system installation or a claim that services are deployed.

## The Hive (3 vaults)

| Vault | Color | Purpose | Boundary |
|---|---|---|---|
| **Symbiote OS** | Purple | System/code/tools/docs/apps/build | Public-safe canonical docs in this repo |
| **Symbiote Colony** | Red | Server/network/services/backups/clients/dashboard | Public-safe docs here; cloud app code in separate repo |
| **Work/Personal** | Orange | Work + personal planning/tasks | **Private/local only** (never commit real content) |

**Nucleus** is the system brain/orchestrator across the Hive. **Membrane** is the guardrail boundary between vaults.

## Start here

- **Home:** [[Home]]
- **Dashboard:** [[Dashboard]]
- **Tags:** [[Tags]]
- **Canonical blueprint:** [[SymbioteOS Master System]]
- **Hive system:** [[Hive System]]
- **Nucleus brain:** [[Nucleus Brain]]
- **Brand kit:** [[Brand-Kit]]
- **Toolchain:** [[Toolchain]]
- **Agent rules:** [[AGENTS]] (`AGENTS.md`; `CLAUDE.md` imports it)
- **Vault conventions:** [[Vault Conventions]]
- **Admin desktop scripts:** `SymbioteOS-AD/backend/`
- **Apps, build notes and install scripts:** `SymbioteOS-AD/apps/` ([apps README](SymbioteOS-AD/apps/README.md))
- **Downloads:** [Releases](https://github.com/SudoAptTeamPurple/SymbioteOS/releases)
- **Prior-generation docs:** `7.Archive/prior-generation/`

## Stack (locked)

- **OpenCode** — hands/executor (edit/run/apply in workspace)
- **Claude** — deep coding/architecture reasoning
- **GitHub** — source of truth (repo/issues/PRs/releases)
- **Proton Lumo** — external drafting/planning assistant (manual; API optional/OpenAI-compatible). No secrets or restricted Work/Personal data.
- **Symbiote Nucleus** — orchestrator/brain shell (missions, audit, state routing, on-demand model runs)

## Install

The vault and Symbiote Orbweaver, on Debian or Ubuntu:

```sh
git clone https://github.com/SudoAptTeamPurple/SymbioteOS.git ~/SymbioteOS
bash ~/SymbioteOS/SymbioteOS-AD/apps/symbiote-browser/install.sh --full
```

Open `~/SymbioteOS` as a vault in Obsidian or Symbiote Nucleus. To update, run `git -C ~/SymbioteOS pull` and the second line again.

### From a release

No release is published yet (checked 2026-12-23). Once there is one:

```sh
curl -fLO https://github.com/SudoAptTeamPurple/SymbioteOS/releases/latest/download/symbiote-install.sh
bash symbiote-install.sh list      # what is in the release
bash symbiote-install.sh browser   # or: media-server, rice, apps, wallpapers, toxin
```

## Safety

- Keep secrets out of Markdown and Git (keys, tokens, passwords, recovery codes, Bridge creds, `.env`).
- Do not commit real Work/Personal data, `nucleus-state.json`/`brain-state.json`, chats, logs, `.ics`, exports, or DB/uploads.
- Mark services as deployed only after verification on the target host.
- Human approval required for destructive or credential-bearing actions.

This repository is public and has no open-source license selected yet. Bundled third-party libraries keep their own licenses (files ending `LICENSE.txt`).
