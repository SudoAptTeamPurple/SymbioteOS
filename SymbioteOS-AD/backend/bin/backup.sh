#!/usr/bin/env bash
# SymbioteOS AD — backup vault to a local encrypted destination. Audio excluded.
# TODO: destination & encryption keys come from secret store, never from here.
set -euo pipefail
VAULT="${VAULT_DIR:-$HOME/2.Areas/SymioteOSSystem}"
DEST="${BACKUP_DIR:-$HOME/backups/symioteos-vault}"
mkdir -p "$DEST"
tar --exclude='*.m4a' --exclude='*.mp3' --exclude='*.wav' --exclude='*.flac' --exclude='*.ogg' --exclude='*.opus' --exclude='.git' \
    -czf "$DEST/vault-$(date +%Y%m%d-%H%M).tar.gz" -C "$(dirname "$VAULT")" "$(basename "$VAULT")"
echo "backup written to $DEST"
