---
type: reference
created: 2026-12-23
tags: [vault, tags]
---

# SymbioteOS Tags

## Vault fields (use in frontmatter/tasks)

```yaml
---
vault: Symbiote-OS | Symbiote-Colony | Work-Personal
area: work | personal   # only when vault is Work-Personal
urgency: HOT:: | WARM:: | COLD::
energy: High | Medium | Low
due: YYYY-MM-DD
status: TODO | WIP | DONE
---
```

## Inline tags
- `#vault/symbiote-os` — system/code/tools/docs/build
- `#vault/symbiote-colony` — server/network/services/backups/Colony
- `#vault/work-personal` — private work/personal planning (templates only in public repo)
- `#area/work` / `#area/personal`
- `#task` `#daily` `#meeting` `#reference` `#draft` `#verified`

## Meaning
- **HOT::** do now/today
- **WARM::** this week
- **COLD::** backlog

## Privacy rule
Do not put real Work/Personal tasks, names, emails, calendars, logs, or secrets in the public repo.
