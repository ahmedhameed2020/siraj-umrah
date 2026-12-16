# ADR-014: «رفيق المعتمر» — content approval, offline copy and booklets
Status: accepted by the owner for staging (2026-12-16). Production needs his separate approval.

## Context
The owner wants a full Umrah companion (17 chapters, three ways in, PDFs) inside the platform, public without sign-in. No religious reviewer is named yet, so drafts must be buildable and testable without any of them reaching a pilgrim.

## Decision
1. **One source.** Records in `src/content/guide`, read by the app and the PDFs. Ayat and narrations are cut from editions by a script into `texts.json`.
2. **Approval belongs to a fingerprint**, kept in an append-only ledger in git with the reviewer, role and date. An edit changes the fingerprint and so undoes the approval. Publishing needs the sources checked and each required role approved. Drawings, translations and recordings are approved on their own.
3. **The gate is server side.** Drafts render only in a build with `NEXT_PUBLIC_APP_ENV=staging`. On production with nothing approved, `/guide/learn` is a 404 and nothing links to it. Client code may import only types from the content (tested).
4. **Corrections** to the published guide are records naming the exact old wording; each applies once approved.
5. **Offline.** One page holds the guide. The worker prepares it from `/api/guide/manifest`, then looks in the cache before saying it is complete. Back online, a changed version drops the old copy. A phone that stays offline cannot learn of a withdrawal, and the page says so.
6. **Booklets** are printed by Chrome, then `pdf-text.py` adds a correct text layer, because Chrome's Arabic text cannot be searched in PDFium.
7. **Fonts** are served from the site, not Google, so they show offline. This touches every page's `<head>`; families and weights are unchanged.
8. **Images** are made during development with Higgsfield, never at runtime. People are never drawn by hand in SVG.

## Consequences
- Approving means a commit and a deploy. Fine for one reviewer; a staff screen would be a later decision.
- The repository is public, so drafts can be read there.
- `/api/my-trip` gained `meeting`. Bookings, payments, visas and staff permissions are untouched.
