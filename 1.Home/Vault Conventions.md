# Vault Conventions

## The Hive (3 vaults)
- **Symbiote OS** (purple) — system/code/tools/docs/apps/build. Public-safe.
- **Symbiote Colony** (red) — server/network/services/backups/clients. Public-safe docs only.
- **Work/Personal** (orange) — work + personal planning. **Private/local only** (`area: work|personal`).

## Naming
- Use clear, stable names. Prefer current names; keep legacy names only in `2.Systems/Hive/Legacy Glossary.md`.
- Public phone name: **Remora**. Tailscale = **Tendrils**. Guardrails = **Membrane**. Spore flash drive = **Spore**.

## Frontmatter
Use YAML frontmatter where useful:
```yaml
---
type: system|protocol|template|note
status: draft|active|verified|planned
vault: Symbiote-OS|Symbiote-Colony|Work-Personal
area: work|personal
---
```

## Safety
- No secrets, tokens, passwords, recovery codes, private keys.
- No real Work/Personal logs/tasks/calendars/chats in public repo.
- Mark unverified claims as `planned` or `verify on host`.
