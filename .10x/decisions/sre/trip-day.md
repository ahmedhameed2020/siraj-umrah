# trip-day — operations
- Night-before reminder: `push_log` row kind `auto_night_before` per trip; absence on the evening before departure means the cron did not run — check Workers › Triggers › Cron events.
- Bus time changes: `push_log` kind `bus_change`.
