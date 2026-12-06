#!/usr/bin/env bash
# Opens one archive made by backup-offsite.sh and checks it: archive checksum, decryption, every file's sha256.
#   scripts/restore-offsite.sh <archive.tar.gz.age> <empty folder>
# The result is database.sql (load with: wrangler d1 execute <db> --file database.sql) and files/ (put back with rclone copy).
set -euo pipefail
ARCHIVE="${1:?archive}"; DEST="${2:?empty folder}"
sha256sum -c "$ARCHIVE.sha256"
mkdir -p "$DEST"; age --decrypt "$ARCHIVE" | tar -C "$DEST" -xzf -
cd "$DEST"/siraj-*/ && sha256sum -c --quiet files.sha256 && echo "OK: $(grep -c ' files/' files.sha256) files and the database match their checksums"
