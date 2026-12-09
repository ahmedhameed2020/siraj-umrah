# EM — notifications-center
Foundation (lead): branch, 0035, spec, ADR-007. Then 3 sub-agents in parallel on disjoint files:
- A (backend): src/lib/inbox.ts, notifications.ts kinds, event wiring in admin/documents/registration/quotes, tests/inbox.test.ts.
- B (UI): src/app/admin/notifications/page.tsx, components, new actions in admin/do route, sidebar badge.
- C (push+digest): src/lib/staffPush.ts, /api/push staff branch, /admin/notifications/settings page, worker.ts digest, src/lib/digest.ts, tests/digest.test.ts.
Lead integrates: typecheck, full tests, preview screenshots, PR.
