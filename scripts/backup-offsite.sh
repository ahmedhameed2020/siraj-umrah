#!/usr/bin/env bash
# Weekly backup, kept OUTSIDE Cloudflare: one dated, independent, encrypted archive per run.
# Never a sync: a file deleted or damaged in R2 does not touch earlier archives.
#
#   TARGET=production scripts/backup-offsite.sh <folder on an external or encrypted drive>
#   TARGET=staging    scripts/backup-offsite.sh <folder>        (rehearsal on synthetic data)
#
# Run on the owner's computer. Needs: wrangler (logged in), rclone, age.
# The R2 key is READ-ONLY and for that one bucket; it is given through environment variables
# for this run only and never written to a file or to GitHub:
#   export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare
#   export RCLONE_CONFIG_R2_ACCESS_KEY_ID=...  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=...
#   export RCLONE_CONFIG_R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
# The archive passphrase is asked by age on screen; keep it in the owner's password manager.
# FROM_DIR=<folder with database.sql and files/> skips the download (used to test packing and restore).
set -euo pipefail
OUT="${1:?usage: backup-offsite.sh <output folder>}"
case "${TARGET:-production}" in
  production) DB=siraj;         BUCKET=siraj-files ;;
  staging)    DB=siraj-staging; BUCKET=siraj-files-staging ;;
  *) echo "TARGET must be production or staging" >&2; exit 1 ;;
esac
STAMP="$(date -u +%Y%m%d-%H%M)"; NAME="siraj-${TARGET:-production}-$STAMP"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/$NAME/files"

if [ -n "${FROM_DIR:-}" ]; then
  cp "$FROM_DIR/database.sql" "$WORK/$NAME/database.sql"; cp -R "$FROM_DIR/files/." "$WORK/$NAME/files/"
else
  npx wrangler d1 export "$DB" --remote --output "$WORK/$NAME/database.sql"
  rclone copy "r2:$BUCKET" "$WORK/$NAME/files" --checksum --transfers 8     # copy, never sync
fi

( cd "$WORK/$NAME" && { find files -type f -print0 | sort -z | xargs -0 -r sha256sum; sha256sum database.sql; } > files.sha256 )
tar -C "$WORK" -czf - "$NAME" | age --passphrase -o "$OUT/$NAME.tar.gz.age"
sha256sum "$OUT/$NAME.tar.gz.age" > "$OUT/$NAME.tar.gz.age.sha256"
echo "Saved $OUT/$NAME.tar.gz.age ($(grep -c ' files/' "$WORK/$NAME/files.sha256") files)"
# Keep the last 8 weekly archives and one per month for 12 months. Check a restore monthly: scripts/restore-offsite.sh
