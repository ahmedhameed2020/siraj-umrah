# SDE — notifications-center (2026-12-09)
Built by three sub-agents on disjoint files, integrated by the lead.
- A: src/lib/inbox.ts (contract + InboxResult, rating on quote tasks), notifications.ts kinds + guarded notifyStatement, events in admin/documents/registration/quotes, tests/inbox.test.ts (16).
- B: /admin/notifications (tabs, TaskCard, NoticeList, words.ts), actions task-assign / notice-read (multi id) / notice-read-all / notify-prefs, badge = unread + mine (layout, more page), ibx-* CSS.
- C: staffPush.ts, /api/push staff branch, «ما يصلني» page + StaffPushButton, digest.ts + worker cron, push.ts `staff_id IS NULL` guard, tests (digest, staff-push).
- Lead: pushNewNotices(db, ids, mark) + noticeMark() so call sites push whatever notices the change wrote; afterResponse() (waitUntil) in env.ts; wired register, documents, portal quote, admin paid/payment/cancelled/bulk cancel, assignment push; tripDay reminders guarded from staff phones; «انشر» hidden for quotes under 4★; deadline time «خلال» only on hold tasks.
Deviations: no pilgrim receipt upload exists → «دفعة سُجِّلت» (admin only) instead of «إيصال مرفوع». Supervisors get nothing (no supervisor↔trip link). booking.expired is not pushed (fires on page loads).
Debt: unreadNotifications / markNotificationsSeen / notifications_seen_at now unused.
