# ADR-006: Pilgrim quotes are a gated table, read publicly through one filter

**Status:** Accepted · **Date:** 2026-12-09 · **Feature:** quotes

## Context
The owner forbids fabricated testimonials. Words may only be shown with the pilgrim's consent, approved by the admin, and must disappear when consent is withdrawn.

## Decision
One row per booking in `pilgrim_quotes` (rating, text, consent, status). Every public read uses one SQL predicate (`status = 'published' AND consent = 1 AND rating >= 4`), so withdrawing consent hides the words without any other step. The first name is taken from the booking at save time, never from the form. Changing words or rating resets status to `new`.

## Alternatives Considered
| Alternative | Why not |
|---|---|
| Reuse Google reviews | Not ours to republish; no consent record |
| Free-text testimonials typed by staff | Exactly what the owner ruled out |
| Delete on withdrawal | The office loses the feedback; hiding is enough |

## Consequences
Safe by construction; adding a new public surface only needs `publicQuotes`. Risk: a surface that reads the table directly would bypass the filter — keep reads in `src/lib/quotes.ts`.
