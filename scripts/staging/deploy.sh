#!/usr/bin/env bash
# Puts the built code on the staging Worker, and only code: a new version, then all staging traffic to it.
# `wrangler deploy` is avoided on purpose: it also writes domains and schedules, which a token limited to one Worker may not touch.
set -euo pipefail
npx opennextjs-cloudflare upload -- --env staging 2>&1 | tee /tmp/staging-upload.log
id=$(grep -oE 'Version ID: *[0-9a-f-]{36}' /tmp/staging-upload.log | grep -oE '[0-9a-f-]{36}$' | tail -1)
test -n "$id" || { echo 'No version id in the upload output'; exit 1; }
npx wrangler versions deploy "${id}@100%" --env staging --yes
