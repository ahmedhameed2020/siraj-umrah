# trip-day — security
- `/portal/trip` and the card read only the signed-in booking's trip and pilgrims.
- Schedule editing limited to admin and booking roles; input length- and format-checked; rendered as text.
- Cron runs with the Worker's own bindings; no new endpoint or secret.
