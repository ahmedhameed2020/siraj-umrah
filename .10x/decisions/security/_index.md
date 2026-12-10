# Security

- [DISCOVERED] Staff auth with roles and permissions (`src/lib/auth.ts`, `permissions.ts`); pilgrim session by ID + phone with lockout (`/portal/do/login`).
- [DISCOVERED] Rate limits (`src/lib/guard.ts`) on register, login, push subscribe; same-origin checks on JSON POSTs.
- [DISCOVERED] Document images staff-only; finance admin-only; VAPID private key kept in the settings table (staff-only DB).
- [DISCOVERED] Hard rules: never type passwords/secrets; the extension never presses next/submit/pay nor answers insurance or health questions.
- staff-pages (2026-12-09): see staff-pages.md
- customers (2026-12-09): see customers.md
- discounts (2026-12-09): see discounts.md
- referrals (2026-12-09): see referrals.md
- quotes (2026-12-09): see quotes.md
- notifications-center (2026-12-10): see notifications-center.md
- settings-center (2026-12-10): see settings-center.md
- lost-pilgrim (2026-12-10): see lost-pilgrim.md
- portal-app (2026-12-10): see portal-app.md
- i18n (2026-12-10): see i18n.md
