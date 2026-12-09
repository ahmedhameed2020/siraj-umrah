# ADR-003: Customer status computed from bookings; sending through wa.me with a daily cap
**Status:** Accepted · **Date:** 2026-12-09 · **Feature:** customers
## Context
The owner has 1,400+ WhatsApp numbers (via «واصل») and wants lists for trip ads without a heavy CRM. Labels kept by hand go stale.
## Decision
Store contacts only (phone_key = last 8 digits, same as portal sign-in). Work out status from bookings at read time in JS (a few thousand rows). Booking phones not yet known are inserted on list load. Campaign sends recorded per contact (unique per campaign) with a Qatar-date column for the daily cap. Sending opens wa.me in a new tab; no paid API.
## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Stored status column updated by triggers | Fast SQL filters | Drifts; many write paths | Owner wants it always right, volumes are small |
| WhatsApp Business API bulk send | Unattended | Paid BSP, template approval | Owner rejected paid services |
| Duplicating «واصل» features (labels, templates) in the platform | One place | Two tools doing the same job | Owner wants no extra complexity |
## Consequences
+ Always-correct status, no manual tagging. − List page loads all contacts in memory (fine below ~20k). Risk: last-8 key collision across countries (rare; accepted, same as portal).
