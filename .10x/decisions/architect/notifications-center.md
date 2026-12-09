# Architect — notifications-center (2026-12-09)
- Inbox = derived tasks (`src/lib/inbox.ts`) + notices (`notifications`) + per-staff reads + `task_assignments` (ADR-007).
- One visibility map (`KIND_ROLES`, `TASK_ROLES`) shared by page, bell, push, digest.
- Staff push: `push_subscriptions.staff_id`; `notifyStaff` sends after the notice is recorded, failures swallowed.
- Digest: existing hourly cron, Qatar 08:00, once per staff per day (`staff.digest_sent_on`).
- Build split for sub-agents (disjoint files): A lib+events+tests, B page+actions, C push+prefs+digest.
