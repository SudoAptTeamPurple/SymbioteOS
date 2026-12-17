# SymbioteOS

Obsidian vault for **SymbioteOS** — a documentation-first, privacy-oriented personal computing
system (private server, admin desktop, Toxin Android client, private VPN, local AI, tested recovery).
It is not an operating system installation or a claim that services are deployed.

- **Start here:** [[Home]]
- **Canonical blueprint:** [[SymbioteOS Master System]]
- **Folder layout & principles:** [[Vault Map]] · [[Vault Conventions]]
- **AI agent rules (vault + Linux admin):** [[AGENTS]] (`AGENTS.md`; `CLAUDE.md` imports it)
- **Admin desktop scripts:** `SymbioteOS-AD/backend/`
- **Prior-generation docs (HybridCloudConsole):** `7.Archive/prior-generation/`
- **Apps, build notes and install scripts:** `SymbioteOS-AD/apps/` ([apps README](SymbioteOS-AD/apps/README.md))
- **Downloads:** [Releases](https://github.com/SudoAptTeamPurple/SymbioteOS/releases) (app packages, Toxin APKs, Hyprland rice, wallpapers, `symbiote-install.sh`)

## Install from a release

```sh
curl -fLO https://github.com/SudoAptTeamPurple/SymbioteOS/releases/latest/download/symbiote-install.sh
bash symbiote-install.sh list      # what is in the release
bash symbiote-install.sh browser   # or: media-server, rice, apps, wallpapers, toxin
```

Keep secrets out of Markdown and Git. This repository is public and has no open-source license selected yet. Bundled third-party libraries keep their own licenses (files ending `LICENSE.txt`).
