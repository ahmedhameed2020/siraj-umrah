# Pre-launch hardening (2026-12-08)

- pdfjs-dist 5.7 → 6.5.438 (GHSA-hq66-cqwq-w95j fixed in 6.2.108). Staff open pilgrim-uploaded PDFs with it; the vendored worker `/public/vendor/pdf.worker.min.mjs` was replaced with the matching 6.5.438 build. `npm audit --omit=dev` no longer lists pdfjs.
- Security headers on every page and route handler via `next.config.ts`: `frame-ancestors 'none'` + `X-Frame-Options: DENY` (clickjacking), HSTS 1 year incl. subdomains (no preload), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` with `camera=(self)` for the boarding scanner. `x-powered-by` removed.
- Not changed: full CSP (inline scripts and Google Fonts would need nonces; revisit later). Static assets served by the Workers assets binding do not get these headers.
