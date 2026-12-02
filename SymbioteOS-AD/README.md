---
type: reference
created: 2026-11-28
tags: [symbioteos, ad]
---

# SymbioteOS — Admin Desktop (AD) Front End & Back End

Documentation-first, privacy-oriented personal computing tier of SymbioteOS/HybridCloudConsole.
The AD is the privileged maintenance & development client: Debian 13 / GNOME 48
(Surface Pro 4), Thunderbird + Proton Bridge, Obsidian dashboard, VS Code / OpenCode.

```text
frontend/   dashboard (AD-Home)                    ← what you see
backend/    bin/, hooks/, config/                  ← what does the work
```

## Rules
1. Secrets never enter Git (.env/keys → password manager / secret store).
2. Obsidian stays local — this repo is a version-control mirror.
3. Backend scripts: no root except install; human approval for destructive actions.
4. Server access uses the approved private VPNs only: Tailscale for the managed network and standalone WireGuard as a separately routed direct/recovery path. Keep public SSH and application ports closed.

The vault itself (notes, templates, blueprint) lives one level up — this folder holds no copies.
Canonical blueprint: [[SymbioteOS Master System]] · prior-generation setup guides: `7.Archive/prior-generation/`.

Status: documentation-first.
