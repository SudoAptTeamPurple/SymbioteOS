#!/usr/bin/env bash
# SymbioteOS AD — backup vault to a local encrypted destination. Audio excluded.
# TODO: destination & encryption keys come from secret store, never from here.
set -euo pipefail
VAULT="${VAULT_DIR:-$HOME}"  # vault root = home folder; .gitignore allow-list defines what is vault
DEST="${BACKUP_DIR:-$HOME/backups/symioteos-vault}"
mkdir -p "$DEST"
# Back up ONLY vault files (tracked + untracked-but-allowed by .gitignore).
# Never tar "$VAULT" directly: it is the home folder (.ssh, .gnupg, Archives/).
cd "$VAULT"
git ls-files -z --cached --others --exclude-standard \
  | tar --null -T - -czf "$DEST/vault-$(date +%Y%m%d-%H%M).tar.gz"
echo "backup written to $DEST"
