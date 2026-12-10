# Architect

- [DISCOVERED] Monolith Next.js app (App Router) served by one Worker. Server components read D1 directly through `src/lib/*` modules; mutations go through POST route handlers (`/admin/do/[action]`, `/portal/do/*`, `/api/*`) with form posts and redirects.
- [DISCOVERED] Areas: public site (`/`, `/register`, `/login`, `/pay`, `/guide*`), pilgrim portal (`/portal`), staff panel (`/admin/*`), verification (`/v`, `/seal`), APIs (`/api/register`, `/api/push`, `/admin/api/*` incl. `visa-form` for the extension).
- [DISCOVERED] Files (passports, residence, photos, visas, receipts) in R2; document images are staff-only; finance is admin-only.
- [DISCOVERED] Client-only state for the guide/companion lives in localStorage (no account needed).
- [DISCOVERED] Extension (`extension/`) talks to `/admin/api/visa-form` with staff session + `X-Siraj-Extension` header.
- staff-pages: list/new/[id] split, ADR-002 (2026-12-09).
- customers (2026-12-09): see customers.md
- discounts (2026-12-09): see discounts.md
- referrals (2026-12-09): see referrals.md
- notifications-center (2026-12-09): see notifications-center.md, ADR-007
- settings-center (2026-12-10): ADR-008
- lost-pilgrim (2026-12-10): ADR-009
- portal-app (2026-12-10): ADR-010
- i18n (2026-12-10): ADR-011
