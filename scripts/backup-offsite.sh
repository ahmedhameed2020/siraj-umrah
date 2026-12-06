#!/usr/bin/env bash
# Weekly backup, kept OUTSIDE Cloudflare: one dated, independent, encrypted archive per run.
# Never a sync: a file deleted or damaged in R2 does not touch earlier archives.
#
# Run on the owner's computer (not on a server). Needs: wrangler (logged in), rclone, age.
# The R2 key is READ-ONLY and for the bucket siraj-files only; it is given through environment
# variables for this run and is never written to a file or to GitHub:
#   export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare
#   export RCLONE_CONFIG_R2_ACCESS_KEY_ID=...  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=...
#   export RCLONE_CONFIG_R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
# The archive passphrase is asked by age on screen; keep it in the owner's password manager.
set -euo pipefail
OUT="${1:?usage: backup-offsite.sh <folder on an external or encrypted drive>}"
STAMP="$(date +%Y%m%d-%H%M)"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/siraj-$STAMP/files"

# 1. Database: schema and data, as SQL
npx wrangler d1 export siraj --remote --output "$WORK/siraj-$STAMP/database.sql"

# 2. Files: COPY (not sync) everything into this run's own folder
rclone copy r2:siraj-files "$WORK/siraj-$STAMP/files" --checksum --transfers 8

# 3. A list of every file with its checksum, to check a restore against
( cd "$WORK/siraj-$STAMP" && find files -type f -print0 | sort -z | xargs -0 sha256sum > files.sha256 && sha256sum database.sql >> files.sha256 )

# 4. One encrypted archive; nothing unencrypted is left behind
tar -C "$WORK" -czf - "siraj-$STAMP" | age --passphrase -o "$OUT/siraj-$STAMP.tar.gz.age"
sha256sum "$OUT/siraj-$STAMP.tar.gz.age" > "$OUT/siraj-$STAMP.tar.gz.age.sha256"
echo "Saved $OUT/siraj-$STAMP.tar.gz.age"
# Keep: the last 8 weekly archives and one per month for 12 months. Delete older ones by hand.
# Test a restore once a month: age -d … | tar -xz, then: sha256sum -c files.sha256
