# Notifications centre with delegation — design

**Date:** 2026-12-09 · **Feature slug:** `notifications-center` · **ADR:** 007 · **Migration:** `0035_inbox.sql`
**Asked by the owner:** «اعمل نظام تفويض وخلصهم كلهم» — both batches of the proposal, plus delegation; built by sub-agents.

## What staff get

`/admin/notifications` becomes an inbox with three tabs (`?tab=`):

| Tab | Content |
|---|---|
| `todo` «يحتاج قرارك» (default) | Derived tasks, each with a quick action, «أنا عليها» and «فوّض إلى…». Filters: `?who=mine` (assigned to me) / all. |
| `fyi` «للعلم» | Unread notices, grouped: same kind on the same Qatar day → one row «4 حجوزات جديدة» that expands (`<details>`). Per-item «تمّ» and «تعليم الكل كمقروء». |
| `done` «تمّ» | Notices this staff member has read, last 14 days. |

Tasks are **derived** from live data — they vanish by themselves when the work is done. There is no "complete task" button except the real action.

### Task kinds (`TaskKind`)

| kind | key | Source | Roles | Quick action |
|---|---|---|---|---|
| `doc` | `doc:<documentId>` | `documents.status='uploaded'` in a live booking | admin, booking | «راجِع» → `/admin/bookings/<id>?tab=docs` |
| `hold` | `hold:<bookingId>` | pending booking, no confirmed payment, `hold_until` ≤ now+24h | admin, booking | «ذكّره واتساب» → wa.me with the `pay_reminder` template |
| `quote` | `quote:<quoteId>` | `pilgrim_quotes.status='new'` with consent=1 | admin, booking | «انشر» (POST `quote-publish`) / «راجِع» → `/admin/quotes` |
| `passport` | `passport:<pilgrimId>` | `passport_warning=1` in a live booking | admin, booking | «افتح الحجز» |

Supervisors have no tasks (they see FYI for their trip only — see roles).

### Delegation
- «أنا عليها» = assign to myself. «فوّض إلى…» = a `<select>` of active staff whose role can see that task kind, plus an optional note.
- One assignee per task (`task_assignments.task_key` PK). Re-assigning overwrites. «إلغاء التفويض» removes the row.
- An assigned task shows «مع <name>» to others and «مُسند إليك» (highlighted) to the assignee. Tasks assigned to me sort first.
- Every assign/unassign writes `audit_log` (`task.assigned` / `task.unassigned`).
- Stale rows (task no longer exists) are ignored when listing and removed by the digest run.
- Assigning sends a push to the assignee's phones if they have any (respecting prefs `assigned`).

### Roles (who sees which notice)
- `payment.recorded` → admin only (money).
- Everything else → admin, booking.
- supervisor → only notices whose booking is in a trip with `trips.supervisor_staff_id`… — **no such link exists**, so supervisors see **no** notices and no tasks; their bell shows nothing. (Kept explicit; adding a trip↔supervisor link is a separate feature.)

### New notice kinds and where they are written
| kind | Written in | Text |
|---|---|---|
| `booking.cancelled` | `admin.cancelBooking` / `cancelMany` | `حجز ملغى: <lead> · <reason?>` |
| `document.reuploaded` | `documents.savePilgrimDocument` when the previous status was `unclear` | `أعاد رفع <kind> · <name>` |
| `payment.recorded` | `admin.recordPayment` / `markPaid` | `دفعة <amount> ر.ق · <lead>` |
| `referral.booked` | `registration` when the booking used a referral code | `حجز بدعوة من <inviter>` |
| `quote.submitted` | `quotes.saveQuote` (first save only) | `انطباع جديد · <name> · ★<rating>` |

### Preferences «ما يصلني» (`/admin/notifications/settings`)
`staff.notify_prefs` JSON: `{ push: { new_booking, docs, cancelled, money, assigned }: boolean, digest: boolean }`. Defaults: all true; `money` only meaningful for admin. Page shows toggles + "فعّل الإشعارات على هذا الجهاز" button (staff push subscription) + list of my devices count.

### Staff push
- `/api/push` accepts `{ staff: true }` from a signed-in staff session → `saveSubscription` with `staff_id`.
- `notifyStaff(db, env, kind, bookingId, text)` sends to staff phones whose role may see the kind and whose prefs allow it. Called after the notice is recorded (never inside the batch; failures are swallowed and logged).
- Tap opens `/admin/notifications`.

### Morning digest (08:00 Qatar)
Hourly cron; in the hour where Qatar hour = 8, for each active admin/booking staff with `digest=true` and `digest_sent_on != today`: compute `inboxCounts` and push one notice «صباح الخير — 3 مستندات للمراجعة، 2 مهلة دفع، 1 مسند إليك». Skip if all zero. Set `digest_sent_on`. Also prune stale `task_assignments`.

## Contract — `src/lib/inbox.ts`

```ts
export type TaskKind = 'doc' | 'hold' | 'quote' | 'passport'
export interface Task { key: string; kind: TaskKind; bookingId: string; number: string; title: string; detail: string; at: string;
  href: string; phone: string | null; assignee: { id: string; name: string } | null; note: string | null }
export interface FyiItem { id: string; kind: NotificationKind; booking_id: string; number: string; text: string; created_at: string; read: boolean }
export interface FyiGroup { kind: NotificationKind; day: string; items: FyiItem[] }

export const KIND_ROLES: Record<NotificationKind, Role[]>
export const TASK_ROLES: Record<TaskKind, Role[]>
export function canSeeKind(role: Role, kind: NotificationKind): boolean
export function listTasks(db: Db, staff: { id: string; role: Role }, now: Date): Promise<Task[]>   // mine first, then by at
export function listFyi(db: Db, staff, opts: { read: boolean; days?: number }): Promise<FyiItem[]>
export function groupFyi(items: FyiItem[]): FyiGroup[]                                          // pure
export function inboxCounts(db: Db, staff, now: Date): Promise<{ tasks: number; mine: number; unread: number; byKind: Record<TaskKind, number> }>
export function assignTask(db, key: string, to: string | null, by: { id: string; role: Role }, note: string, now: Date): Promise<ActionResult>
export function markRead(db, staffId: string, ids: string[], now: Date): Promise<void>
export function markAllRead(db, staff, now: Date): Promise<void>
export function getPrefs(db, staffId): Promise<NotifyPrefs>; export function savePrefs(db, staffId, prefs: NotifyPrefs): Promise<void>
export const DEFAULT_PREFS: NotifyPrefs
export function pruneAssignments(db, now): Promise<number>
```
`unreadNotifications` (bell badge) becomes `inboxCounts().unread + mine` via the sidebar; `notifications_seen_at` stays for back-compat but is no longer the read source.

## Actions (`/admin/do/[action]`)
`task-assign` (key, to, note, back) · `notice-read` (id, back) · `notice-read-all` (back) · `notify-prefs` (checkbox fields). All EDITORS; validate `to` is an active staff whose role is in `TASK_ROLES[kind]`.

## Tests
`tests/inbox.test.ts`: tasks derived & vanish; role filtering (booking never sees payment.recorded; supervisor sees nothing); assign/reassign/unassign + audit; wrong-role assignee refused; per-staff read; groupFyi grouping; prefs defaults/merge. `tests/digest.test.ts`: only 08:00 Qatar hour, once per day, respects prefs, skips zero, prunes stale. Push: `notifyStaff` filters by role + prefs.

## Out of scope
Supervisor↔trip link; email digests; SMS.
