# Pre-launch review — 2026-12-08

Scope: every route handler (23), the admin action router (54 actions), auth/session, uploads, SQL, exports, public verification page, live response headers, dependencies (`npm audit --omit=dev`), tests (534 pass) and typecheck (clean).

## Must fix before launch
1. **pdfjs-dist 5.7 — known high-severity issue (GHSA-hq66-cqwq-w95j, arbitrary JS when opening a crafted PDF, fixed in 6.2.108).** Staff browsers open PDFs with it in `src/lib/passportOcr.ts` (passport reading) and `src/components/VisaAutoRead.tsx`. A pilgrim-uploaded PDF could run script inside a signed-in staff session. Fix: upgrade to ≥6.2.108 and replace `/public/vendor/pdf.worker.min.mjs` with the matching worker.
2. **No security headers on any page.** Live responses carry no `X-Frame-Options`/`frame-ancestors` (admin and portal can be framed: clickjacking), no `Strict-Transport-Security`, no `Referrer-Policy`, no `X-Content-Type-Options` on pages, and `x-powered-by: Next.js` is exposed. Fix: `headers()` in `next.config.ts` (frame-ancestors 'none', HSTS, Referrer-Policy strict-origin-when-cross-origin, nosniff, Permissions-Policy) and `poweredByHeader: false`.
3. **Content that contradicts the signed contract** (owner decision): «فندق قريب من الحرم» vs 2000 m; a Madinah visit vs «لا يوجد» hotel; no cancellation policy anywhere (terms page hidden in PR #23).
4. **No offsite backup yet** of D1/R2 (owner step in `docs/visa-centre/backup.md`).

## Should fix
5. **Supervisors can download the full trip CSV** (`/admin/export`): QID, passport number, birth date, phones for every pilgrim. Least privilege: admin/booking only, or a bus list without IDs for supervisors.
6. **Any staff role can send push reminders to any trip** (`push-send`). Intended for supervisors on the bus; confirm, or limit supervisors to their own bus's trip.
7. **404 and error pages are Next.js defaults in English** («404: This page could not be found»). Add Arabic `not-found.tsx` and `error.tsx` in the site style.
8. Dev-only advisories (wrangler/miniflare `ws`, terser via opennext): not shipped to users; update when convenient.

## Checked and fine
- Every route checks the session; staff actions check role or permission; finance actions admin-only; document images staff-only, served `no-store` with a sandbox CSP; pilgrims see only their own booking's documents.
- Cookies `httpOnly; secure; SameSite=Lax`; cross-site POSTs refused by origin check; login rate limits for staff and pilgrims; register and push subscribe rate-limited.
- SQL fully parameterised (interpolations are fixed constants only); CSV export defuses formula injection; uploads type-sniffed and size-capped.
- Seat booking is a single conditional insert (no overbooking race); verification page `/v` shows minimal data and is noindex.
- Connector API stays inert without a redeemed token and an allow-listed extension origin.
