# DBA — notifications-center
0035: notifications rebuilt (kind CHECK widened, index kept); notification_reads (PK staff+notice, cascade); task_assignments (PK task_key, index assigned_to); staff.notify_prefs, staff.digest_sent_on; push_subscriptions.staff_id + index. Additive except the notifications copy-rebuild (same pattern as 0015). Applied locally; Workers Builds applies on merge.
