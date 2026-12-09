# ADR-007: The inbox derives tasks from live data; delegation is a thin assignment table

**Status:** Accepted · **Date:** 2026-12-09 · **Feature:** notifications-center

## Context
The notifications page was a flat feed. Staff need to see what waits on them, hand work to a colleague, read per person (not one shared "seen at"), filter by role (money is admin-only), and get the important bits on their phone plus a morning summary.

## Decision
- «يحتاج قرارك» tasks are **computed** on read from documents, bookings, quotes and pilgrims (`src/lib/inbox.ts`). No task rows are stored, so a task can never drift from reality: doing the real work removes it.
- Delegation is `task_assignments(task_key PK, assigned_to, assigned_by, note, at)` keyed by a stable string (`doc:<id>`, `hold:<id>`…). Rows for vanished tasks are ignored and pruned by the cron.
- Notices keep the `notifications` table (kinds widened in 0035); read state moves to `notification_reads(staff_id, notification_id)`.
- Visibility is one map `KIND_ROLES` / `TASK_ROLES` used by the page, the badge, push and the digest.
- Staff push reuses `push_subscriptions` with a nullable `staff_id`; the morning digest rides the existing hourly cron.

## Alternatives Considered
| Alternative | Pros | Cons | Why not |
|---|---|---|---|
| A stored `tasks` table written by every event | Easy history, explicit status | Must be closed by every code path; drifts | Drift is the bug we would spend months on |
| Keep `notifications_seen_at` | No migration | One timestamp can't express per-item read | Asked for per-item «تمّ» |
| Separate staff push table | Clean split | Duplicates `push.ts` sending code | One table with a nullable owner is enough |

## Consequences
Positive: no stale tasks; adding a task kind is one query + one map entry. Negative: listing runs ~4 queries per page view (small tables; fine). Risk: a role map mistake leaks money to booking staff — covered by tests and the single map.

## Dependencies
Migration 0035. Supervisors get nothing until a supervisor↔trip link exists (separate feature).
