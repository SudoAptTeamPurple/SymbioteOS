#!/usr/bin/env bash
# Vault sync hook: commit vault changes. Push happens via configured credential outside this script.
set -euo pipefail
VAULT="${VAULT_DIR:-$HOME}"  # vault root = home folder; .gitignore allow-list defines what is vault
cd "$VAULT"
git add -A
git -c user.name="Moon" -c user.email="[account-redacted]@users.noreply.github.com" \
    commit -m "vault sync: $(date '+%Y-%m-%d %H:%M')" 2>/dev/null || echo "nothing to commit"
echo "local commit done."
