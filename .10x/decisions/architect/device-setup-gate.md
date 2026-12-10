# device-setup-gate (ADR-012)
- Client gate `SetupGate` in the pilgrim shell; server decides `soft`/`firm`/null via `setupDue` (live, travelling, trip not ended; firm from depart−3 to return day, Qatar date).
- Phones only (`pointer: coarse`), online only, never on /portal/lost. Soft: 24h snooze (localStorage). Firm: once-per-session «تعذّر عليّ» escape so no lockout.
- Install detected client-side (standalone); the server learns it through POST /api/app-seen → `bookings.app_seen_at` (throttled hourly). Reminders = any push_subscriptions row for the booking.
- Staff: `DeviceMarks` on the booking page and boarding list, plus a missing-count on boarding.
