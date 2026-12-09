# ADR-004: Discounts are booking adjustments; coupon use claimed in the booking batch
**Status:** Accepted · **Date:** 2026-12-09 · **Feature:** discounts
## Context
The money rule keeps original value, adjustments and final apart. Coupons have usage limits that two bookings can race for.
## Decision
Widen booking_adjustments.kind to group/coupon (table rebuild, rows kept) and add coupon_id, phone_key. Booking is inserted at list price; the coupon row is a conditional INSERT…SELECT (active, date, live uses < max, phone unused) in the same D1 batch; the group row is inserted only if no discount row landed; a final UPDATE sets amount = original + Σadjustments. Live uses = adjustments on pending/review/paid bookings, so cancellation frees a use without bookkeeping.
## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Discount column on bookings | Simple | Breaks original/adjustment/final model; papers lie | Owner's money rule |
| Uses counter on coupons | Cheap reads | Needs decrement on every cancel/expire path; drifts | Derived count is always right |
| Check-then-insert in JS | Easy | Race for last use | Conditional insert is atomic |
## Consequences
+ Papers and numbers explain every riyal; no drift. − Table rebuild migration (tested via migration-hotels path). Risk: phone key last-8 collisions (same as portal).
