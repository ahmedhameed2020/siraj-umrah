# Handoff — notifications-center (PR open)
Inbox at /admin/notifications (tabs todo/fyi/done), delegation, «ما يصلني» at /admin/notifications/settings, 08:00 digest. Migration 0035 applies on merge — verify with D1 query `SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1` → 0035_inbox.sql.
After merge: owner enables push on his phone from «ما يصلني» and confirms a real notice arrives.
Next candidates: supervisor↔trip link (so supervisors get their trip's notices); drop notifications_seen_at.
