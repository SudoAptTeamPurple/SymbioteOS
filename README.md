# SymbioteOS

Obsidian vault for **SymbioteOS** — a documentation-first, privacy-oriented personal computing system (Hostcore, Remora, Tendrils, Symbiote Colony/Colony, Membrane, Spore). It is not an operating system installation or a claim that services are deployed.

## The Hive (3 vaults)

| Vault | Color | Purpose | Boundary |
|---|---|---|---|
| **Symbiote OS** | Purple | System/code/tools/docs/apps/build | Public-safe canonical docs in this repo |
| **Symbiote Colony** | Red | Server/network/services/backups/clients/dashboard | Public-safe docs here; cloud app code in separate repo |
| **Work/Personal** | Orange | Work + personal planning/tasks | **Private/local only** (never commit real content) |

**Nucleus** is the system brain/orchestrator across the Hive. **Membrane** is the guardrail boundary between vaults.

## Start here

- **Home:** [[1.Home/Home]]
- **Dashboard:** [[1.Home/Dashboard]]
- **Tags:** [[1.Home/Tags]]
- **Canonical blueprint:** [[2.Systems/SymbioteOS Master System]]
- **Hive system:** [[2.Systems/Hive/Hive System]]
- **Nucleus brain:** [[2.Systems/Hive/Nucleus Brain]]
- **Brand kit:** [[4.Knowledge/Brand/Brand-Kit]]
- **Toolchain:** [[4.Knowledge/Toolchain]]
- **Agent rules:** [[AGENTS]] (`AGENTS.md`; `CLAUDE.md` imports it)
- **Admin desktop scripts/apps:** `SymbioteOS-AD/`
- **Prior-generation docs:** `7.Archive/prior-generation/`

## Stack (locked)

- **OpenCode** — hands/executor (edit/run/apply in workspace)
- **Claude** — deep coding/architecture reasoning
- **GitHub** — source of truth (repo/issues/PRs/releases)
- **Proton Lumo** — external drafting/planning assistant (manual; API optional/OpenAI-compatible). No secrets or restricted Work/Personal data.
- **Symbiote Nucleus** — orchestrator/brain shell (missions, audit, state routing, on-demand model runs)

## Install from a release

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

This repository is public. Bundled third-party libraries keep their own licenses.
