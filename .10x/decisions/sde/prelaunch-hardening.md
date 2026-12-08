# Pre-launch hardening — what was built

- `next.config.ts`: `SECURITY_HEADERS`, `poweredByHeader: false`.
- `src/lib/passportOcr.ts`, `src/components/VisaAutoRead.tsx`: pdfjs 6 API (`destroy()` moved from the document to the loading task).
- `src/app/not-found.tsx`, `src/app/error.tsx`: Arabic pages in the account skin (ways out; retry on error).
- Verified: tsc, 534 tests, OpenNext build, headers via curl on a local `wrangler dev`, pdfjs 6 text + render in Chrome with the vendored worker.
