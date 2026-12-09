# Staff Engineer — conventions

- [DISCOVERED] Logic in `src/lib/*.ts` (pure, testable with a real migrated D1 in tests via `tests/helpers/d1`), pages thin. TDD with Vitest; ~59 test files, 534 tests.
- [DISCOVERED] Styling: global CSS files in `src/styles/` (tokens.css, site.css, admin-theme.css, home-theme.css, guide.css, account.css). Design system «سراج الحرمين»: green-900 #14402F, maroon #6E1433 as the single primary action, gold accents, El Messiri headings, IBM Plex Sans Arabic body, Western digits.
- [DISCOVERED] Pilgrim pages share the `.home` skin with `.acc-*` (account pages) and `.g-*`/`.c-*` (guide, companion).
- [DISCOVERED] Git: never push to main; one PR per change; commits carry Claude co-author and session trailers. The red «Workers Builds» check on non-main branches is expected (preview step).
- referrals (2026-12-09): see referrals.md
- forms-kit (2026-12-09): see forms-kit.md
