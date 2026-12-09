# ADR-005: Referral codes ride on coupons; inviter credit is a new adjustment kind

**Status:** Accepted
**Date:** 2026-12-09
**Feature:** referrals
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
Referrals need a code a relative types or receives in a link, a discount on the relative's booking, and a credit for the inviter later. Discounts already exist (ADR-004): coupons, the larger-of-group-or-coupon rule, atomic conditional inserts, adjustments that keep original → final.

## Decision
- A referral code is a row in `coupons` with `kind = 'referral'` and `referrer_key` (phone key of the inviter) and `referrer_name`. Checking it adds two rules: the phone must be new (no earlier booking in any status except expired) and must not be the inviter's. The relative's discount is an ordinary `coupon` adjustment, so every paper, total and report already works.
- The inviter's credit is not stored as a balance. Earned rewards are rows in `referral_rewards` (one per referred booking, unique), written idempotently by `settleRewards` when a referred booking is paid and its trip departed, capped per year. Spent credit is adjustments of new kind `referral` carrying `phone_key`. Available = earned − spent on live bookings, so a cancelled booking gives its credit back without bookkeeping.
- `booking_adjustments` is rebuilt to widen the kind CHECK (same pattern as 0032).
- Opens are counted in `referral_opens` (code, day, visitor hash), unique per day.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Separate referral_codes table and discount path | Clean separation | Duplicates coupon checks, race handling, reports | Twice the code for the same money flow |
| Inviter balance column, decremented on use | Simple read | Must be restored on cancel/expire; drifts | Derived value cannot drift |
| Reward on relative's booking (not travel) | Faster reward | Book-and-cancel abuse | Owner chose reward on travel |

## Consequences
Positive: reuse of coupon UI, `/api/coupon`, register `?code=`, numbers page. Negative: coupon list must hide referral codes (many). Risks: settleRewards is lazy (runs on portal, admin page, booking creation); a reward appears on next visit, acceptable.

## Dependencies
ADR-004.
