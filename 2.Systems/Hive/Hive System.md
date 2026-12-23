---
type: system
created: 2026-12-23
tags: [system, hive]
---

# The Hive System

The Hive is SymbioteOS's 3-vault operating model. It keeps system work, cloud work, and human work separated by a Membrane.

## The 3 vaults

| Vault | Color | Purpose | Boundary |
|---|---|---|---|
| **Symbiote OS** | Purple | OS, code, tools, docs, apps, build, releases | Public-safe canonical docs/templates |
| **Symbiote Colony** | Red | Hostcore services, Tendrils, backups, Remora access, dashboard | Public-safe architecture/docs; secrets/state private |
| **Work/Personal** | Orange | Work and personal planning/tasks | **Private/local only**; `area: work\|personal` |

## Components
- **Hostcore** — host computer.
- **Remora** — phone/client (public name). Approved access only.
- **Tendrils** — Tailscale tailnet.
- **Colony** — Symbiote Colony dashboard/service face.
- **Membrane** — guardrails between vaults; gold means wall/warning.
- **Spore** — portable flash drive for isolated/recovery boot; separate from credentials.
- **Nucleus** — system brain/orchestrator.

## Workflow
1. Capture in Inbox.
2. Assign vault, urgency, energy, due, status.
3. Nucleus routes/assists; humans approve risky actions.
4. Verify before marking done or deployed.
5. Keep Work/Personal real data out of public repo.

## Rules
- No secrets in Markdown/Git.
- No cross-vault leakage (Membrane).
- Cloud/service "deployed" only after verification.
- Work/Personal content is templates-only in public.
