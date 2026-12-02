---
type: note
created: 2026-11-30
source: Vault audit follow-ups (Claude Code, 2026-11-30)
status: done
tags: [symbioteos, vault, maintenance]
---

# Vault Restructuring Review

Open items to resolve while deciding whether the vault needs further restructuring.
Follows [[Vault Cleanup Plan]].

- [x] **External `~/SymbioteOS-AD` folder** — a second `SymbioteOS-AD` exists outside the vault
      (`/home/[user-redacted]/SymbioteOS-AD`). Compare with `SymbioteOS-AD/` in the vault; probably a stale copy.
      Decide: delete, or make it the single home for the AD scripts and drop the in-vault copy.
- [x] **Kernel in Master doc is out of date** — [[SymbioteOS Master System]] §11 "Workstation baseline" says
      `Linux 6.12.117+deb13-amd64`; the machine runs the linux-surface kernel (`7.3.6-1-surface` on 2026-11-30).
      Update the baseline line (and check the rest of it against the machine: `uname -r`, `/etc/os-release`).

## Outcome (2026-11-30)
- `~/SymbioteOS-AD` held only 2 older drafts of the HybridCloudConsole README/Resources (archive copies are newer) → moved to Trash.
- Kernel updated in Master §11 and [[Resources]] (`7.3.6-1-surface`, GNOME 48.7); disk size recorded.
- Master §12 was a verbatim copy of all 8 archived docs (checked line-by-line) → replaced with a link table (1821 → 167 lines).
- [[Resources]] moved `3.Protocols/` → `4.Knowledge/` (reference, not a procedure).
- [[Vault Map]] de-duplicated (double H1, conflicting naming rule → points to [[Vault Conventions]]).
- **Verdict:** folder layout is right; no further restructuring needed. Revisit when `4.Knowledge` grows enough for MOCs.

## Related
- [[Inbox]]
- [[Vault Map]]
- [[AGENTS]]
