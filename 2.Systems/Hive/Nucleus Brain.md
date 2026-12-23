---
type: system
created: 2026-12-23
tags: [system, hive, nucleus]
---

# Symbiote Nucleus (Brain/Orchestrator)

Symbiote Nucleus is the system brain/orchestrator for The Hive. Older names are in the [[Legacy Glossary]].

## Role
- Route work across **Symbiote OS / Symbiote Colony / Work/Personal**.
- Maintain a local task/state view (schema/example only in public repo).
- Run on-demand missions/plans/steps with audit trail (local app behavior).
- Use tools with Membrane guardrails and human approval for risky actions.

## Tool stack (locked)
| Tool | Role |
|---|---|
| **OpenCode** | Hands/executor in workspace |
| **Claude** | Deep coding/architecture reasoning |
| **GitHub** | Source of truth (repo/PR/release) |
| **Proton Lumo** | External drafting/planning assistant (manual; API optional/OpenAI-compatible) |
| **Nucleus** | Orchestrator/brain shell |

Ollama is not required in the default stack.

## Nucleus state (local only)
Real state is local (`nucleus-state.json`) and never committed. Public repo keeps only `6.Templates/Nucleus-State.example.json`.

Suggested fields:
- `nucleus_state_version`, `updated_at`, `active_vault`, `priorities[]`, `pending_actions[]`, `verified_facts[]`, `blocked[]`, `last_review`, `toolchain`.

## Guardrails
- No secrets or restricted Work/Personal data to Claude/Lumo/cloud tools.
- No destructive/credential-bearing action without human approval.
- Nucleus logs references, not secrets.
- Mark unverified claims as `planned` / `verify on host`.
