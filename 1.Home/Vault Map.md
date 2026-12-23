---
type: moc
created: 2026-11-28
updated: 2026-12-23
tags: [vault, map]
---

# Vault Map

Public-safe structure for the SymbioteOS vault (GitHub). Work/Personal real content stays in a separate private/local vault.

```text
0.Inbox/                 Capture point
1.Home/                  Home, Dashboard, Tags, MOC, Vault Map
2.Systems/               Canonical system docs + Hive model
  Hive/                  Hive System, Nucleus Brain, Legacy Glossary
3.Protocols/             Guard rails and operating procedures
4.Knowledge/             Toolchain, CLI, troubleshooting, brand, components
5.Journal/               System work log + web clippings (no private journals)
6.Templates/             Reusable templates + example schemas
7.Archive/               Prior generation / historical
SymbioteOS-AD/           Admin desktop apps/scripts/build/install
.github/                 CI and release workflows
```

## Vault boundaries (Membrane)
- **Symbiote OS**: system/code/docs/build. Public-safe.
- **Symbiote Colony**: infra/service docs public-safe; secrets/runtime state private.
- **Work/Personal**: private/local only. Never commit real tasks, journals, calendars, logs, or exports.

## Core Principles

1. **Capture fast, organize later** → everything lands in `0.Inbox` first.
2. **One note, one idea** → atomic notes with descriptive titles.
3. **Link liberally** → `[[Wikilinks]]` between notes beat deep folders.
4. **Progressive summarization** → bold the essentials, highlight the gems.
5. **Weekly review** → empty the Inbox, prune stale links, update dashboards.

## Conventions

See [[Vault Conventions]] (human rules) and [[AGENTS]] (agent rules).
