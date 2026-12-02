#!/usr/bin/env bash
# SymbioteOS AD — status: vault, repo, connectivity. No secrets printed.
set -euo pipefail
VAULT="${VAULT_DIR:-$HOME}"  # vault root = home folder; .gitignore allow-list defines what is vault
echo "== SymbioteOS AD status $(date '+%Y-%m-%d %H:%M') =="
echo "[vault] $(git -C "$VAULT" ls-files --cached --others --exclude-standard -- '*.md' 2>/dev/null | wc -l) markdown notes"
if git -C "$VAULT" rev-parse --git-dir >/dev/null 2>&1; then
  echo "[git]   last commit: $(git -C "$VAULT" log -1 --format='%h %s')"
else
  echo "[git]   vault is not a git repository"
fi
(command -v tailscale >/dev/null && tailscale status --self >/dev/null 2>&1 && echo "[net]   private network ACTIVE") || echo "[net]   private network DOWN (server unreachable by design)"
