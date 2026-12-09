# Referrals — architecture
See ADR-005. Units: `src/lib/referrals.ts` (codes, check rules, settleRewards, credit, stats, settings), coupon check hook in `discounts.checkCoupon` for kind=referral, `createBooking` adds the inviter credit after the discount, `/i/[code]` page (OG + open count), portal card, `/admin/referrals`.
Failure modes: race for credit → conditional insert only while available ≥ amount; duplicate reward → UNIQUE(referred_booking_id); bots inflating opens → UA filter + daily unique hash.
