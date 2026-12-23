---
type: reference
created: 2026-12-23
tags: [toolchain]
---

# Toolchain (Locked)

## Core stack
| Tool | Role | Use | Guardrails |
|---|---|---|---|
| **Symbiote Nucleus** | Brain/orchestrator | Route tasks across Hive vaults, missions/audit/state (local) | Local state only; no secrets; human approval for risky actions |
| **OpenCode** | Hands/executor | Edit/run/test in repo/workspace | Review diffs; least privilege; no destructive actions without approval |
| **Claude** | Deep reasoning | Architecture, refactors, debugging, synthesis | No secrets/restricted Work-Personal data; verify before apply |
| **GitHub** | Source of truth | Repo, PRs, issues, releases | No secrets; confirm remote/branch; small reviewed commits |
| **Proton Lumo** | External drafting/planning | Brainstorming/summaries/non-sensitive drafting | Manual/external; no secrets/restricted data; not source of truth; API optional |

## Optional (not default)
- **Ollama/local models**: only when explicitly needed for local/offline workflows.

## Lumo API note (optional)
Lumo has an OpenAI-compatible API for eligible plans. If used, configure via OpenCode provider config with env vars only. Never commit keys. See `6.Templates/opencode-lumo-provider.jsonc.example`.

## Data handling
- Work/Personal real data stays private/local.
- Public repo contains templates/docs only.
- Mark unverified machine-specific claims as `planned` / `verify on host`.
