# SymbioteOS — Admin Desktop (AD) Front End & Back End

Documentation-first, privacy-oriented personal computing tier of SymbioteOS/HybridOS.
The AD is the privileged maintenance & development client: Debian 13 / GNOME 48
(Surface Pro 4), Thunderbird + Proton Bridge, Obsidian dashboard, VS Code / OpenCode.

```text
frontend/   Obsidian vault, dashboard, templates  ← what you see
backend/    bin/, hooks/, config/                  ← what does the work
docs/       full HybridOS blueprint + setup guides
```

## Rules
1. Secrets never enter Git (.env/keys → password manager / secret store).
2. Obsidian stays local — this repo is a version-control mirror.
3. Backend scripts: no root except install; human approval for destructive actions.
4. Server access uses the approved private VPNs only: Tailscale for the managed network and standalone WireGuard as a separately routed direct/recovery path. Keep public SSH and application ports closed.

Status: documentation-first. See [[docs/README-blueprint]].
