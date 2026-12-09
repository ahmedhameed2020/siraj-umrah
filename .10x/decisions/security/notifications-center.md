# Security — notifications-center
- Money: payment.recorded only to admin (page, badge, push, digest — one map KIND_ROLES; tested).
- Delegation: assigner and assignee roles checked against TASK_ROLES; inactive/unknown refused; key regex; note ≤500; audit rows.
- Staff push subscribe requires a staff session (401 otherwise); pilgrim reminders never reach staff rows (guards in push.ts and tripDay.ts, tested).
- All new actions behind existing same-origin check; back URLs via localPath.
