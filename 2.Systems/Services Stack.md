---
type: record
project: "[[SymbioteOS Master System]]"
created: 2026-11-30
tags: [record, services, docker, phase-4]
---

# Services Stack

Final stack decision, replacing Nextcloud. Recorded 2026-11-30.

| Need | Tool | Runs | Access |
|---|---|---|---|
| Images | **Immich** | Docker, Account One | tailnet `:2283` |
| Videos | **Jellyfin** | Docker, Account One | tailnet `:8096` |
| Chat/local AI UI | **Open WebUI** | Docker, Account One | tailnet `:3000` |
| Files/backup | **Proton Drive CLI** (replaces Nextcloud) | CLI + cron, Account One | E2EE cloud |
| Coding agent | **Claude Code** (server, primary) + **GitHub Copilot** (editor side) | CLI, Account One; VS Code Account Two (Copilot) | SSH terminal |
| General assistant | **Lumo** | Proton cloud, not self-hosted | browser/app |
| Outbound privacy | Proton VPN CLI | systemd, Account One | later, see caveat |

## Rationale & caveats
- **Nextcloud dropped**: removes PHP/DB maintenance and public-exposure pressure; everything stays tailnet-only.
- **Proton Drive CLI** (official, Linux, June 2026): single binary; run-and-exit (no sync daemon) — backups are scheduled pushes.
  - Auth is browser-based → complete BEFORE removing DE from Account One.
  - Fair-use limits: incremental pushes only (restic/borg then push packs), never full-folder re-uploads.
  - Photos/albums CLI support upcoming — revisit before designing the Immich-media backup leg.
  - Sole-copy rule from [[SymbioteOS Master System]] still applies: Proton Drive is not the only copy of critical data.
- **Proton VPN CLI**: order matters with Tailscale — enable only after kill-switch/DNS/route coexistence is tested (see [[Network Phase Tracker]] Proton section).
- **Claude Code**: primary coding agent on the server. Context goes to Anthropic — accepted deliberately by a privacy-first stack. Run in restrictive approval modes (suggest/auto-edit, not full-auto) per "human approval for destructive actions". Codex CLI considered and dropped — keep the agent layer simple (Claude Code + Copilot + Lumo only).
  - Hermes Agent: considered, deferred — too much resident surface (gateway, listeners) for this phase; possible later on Account Two.
  - OpenCode remains named in AD README as desktop-side alternative.
  - **Copilot**: also ships a CLI (docs.github.com → Copilot CLI), so it can run SSH-side on Account One like Claude Code. Configurable per-project: tool allow/deny lists, MCP servers, custom instructions and agent skills — use custom instructions to encode the "human approval for destructive actions" rule into the repos themselves.
- **Open WebUI**: UI is light; local model backends are the heavy part. Cloud-model front-end = cheap fit; local Ollama = contends with media services for RAM/thermals.
- **Placement**: all data under `/srv/hybridcloud/*` per Phase 4 (media, apps-config); containers bind to tailnet IP + 127.0.0.1 only, never 0.0.0.0.
