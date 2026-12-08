# trip-day — delivery
- `wrangler.jsonc` `main` is now `worker.ts` (wraps `.open-next/worker.js`) with `triggers.crons ["0 * * * *"]`. Build unchanged (`opennextjs-cloudflare build`).
- After merge: apply migration 0028 to production, then check the Worker's Triggers tab shows the cron.
- Rollback: revert the PR; the table and column can stay (unused).
