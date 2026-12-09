# ADR-008: One settings page over the existing key/value table, with a typed field registry

**Status:** Accepted · **Date:** 2026-12-10 · **Feature:** settings-center

## Context
Business details (phones, address, license, IBAN, links) are read from `settings` but only editable by migration. The owner wants an organised settings page like global platforms, a logo upload that reaches the app icon, and a cleaner sidebar footer.

## Decision
Keep the `settings` key/value table. Add a typed registry (`SECTIONS` in `src/lib/settingsAdmin.ts`) that lists each editable key with its kind and validation; one generic form renders and saves any section. The logo is a square PNG ≥512 px in R2 under a public route; manifests point to it and browsers scale it for 192 px. Seal and password pages move under the settings page.

## Alternatives Considered
| Alternative | Why not |
|---|---|
| Typed `campaign` table with columns | Migration for every new field; all readers already use `getSettings` |
| One page per setting group (as now for seal/password) | That's the clutter we are removing |
| Resize the logo server-side for every icon size | No image library in Workers without a heavy WASM; browsers scale a 512 PNG fine |

## Consequences
New fields = one registry line. Risk: a bad value reaches WhatsApp texts and receipts — mitigated by per-kind validation and audit. Maskable icon stays static (a user logo isn't padded for masks).
