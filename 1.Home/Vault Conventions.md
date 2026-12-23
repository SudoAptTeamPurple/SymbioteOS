---
type: reference
created: 2026-11-28
updated: 2026-12-23
tags: [vault, conventions]
---

# Vault Conventions

## The Hive (3 vaults)
- **Symbiote OS** (purple) — system/code/tools/docs/apps/build. Public-safe.
- **Symbiote Colony** (red) — server/network/services/backups/clients. Public-safe docs only.
- **Work/Personal** (orange) — work + personal planning. **Private/local only** (`area: work|personal`).

## Naming
- Use clear, stable names. Prefer current names; keep legacy names only in `2.Systems/Hive/Legacy Glossary.md`.
- Public phone name: **Remora**. Tailscale = **Tendrils**. Guardrails = **Membrane**. Portable recovery flash drive = **Spore**.

## Notes and files
- Pure Markdown everywhere (`.md`), YAML frontmatter for metadata.
- `[[Wikilinks]]` for all cross-references; filenames in Title Case or Kebab-Case.
- Folders are structural only — real organization lives in links & MOCs.
- Audio (`.m4a` etc.) lives only in `4.Knowledge/Audio Notes/`, each with a paired note.
- Tags: #audio #note-types in frontmatter; avoid folder-as-tag duplication.
- Web clips save to `5.Journal/Clippings/` (set this as the Web Clipper folder) and get a row in [[Clippings Index]].
- New notes default to `0.Inbox/`; daily notes go to `5.Journal/Daily/` via [[Daily Template]].
- Templates in `6.Templates/` use `{{date}}` / `{{title}}` placeholders.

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
