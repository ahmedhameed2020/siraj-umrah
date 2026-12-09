# DBA

- [DISCOVERED] D1 `siraj` (f647e64b-c793-4f47-92ce-9930517d532b), 27 migrations (latest `0027_push.sql`).
- [DISCOVERED] Migrations are NOT applied by the deploy pipeline; apply with `npm run db:remote` (or verify `d1_migrations`) after a merge that adds one.
- [DISCOVERED] Core tables: trips, bookings, pilgrims, documents, payments/receipts, staff, settings, visa applications/details, buses/rooms, push_subscriptions, push_log.
- [DISCOVERED] Tests never use real pilgrim data (synthetic fixtures only).
- staff-pages (2026-12-09): see staff-pages.md
- customers (2026-12-09): see customers.md
- discounts (2026-12-09): see discounts.md
- referrals (2026-12-09): see referrals.md
- notifications-center (2026-12-10): see notifications-center.md
