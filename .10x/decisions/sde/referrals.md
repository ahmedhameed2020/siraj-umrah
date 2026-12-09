# Referrals — built (2026-12-09)
- Migration 0033: coupons.kind/referrer_key/referrer_name (+unique index), referral_rewards, referral_opens, booking_adjustments rebuilt with kind 'referral'.
- src/lib/referrals.ts: settings (defaults 50/50/5, not seeded), referrerFor, makeCode, ensureReferralCode, referralAllowed, settleRewards (lazy, idempotent, yearly cap), availableCredit (earned − spent on live bookings), creditStatement (conditional insert), recordOpen (bot filter, daily unique hash), inviterSummary, referralOverview.
- discounts.checkCoupon refuses a referral code for a known phone or the inviter (reason not_new); listCoupons hides referral codes; discountTotals groups them as «ادعُ أهلك».
- createBooking settles the booker's rewards and spends available credit after the discount; result has `credit`.
- UI: portal InviteCard, /i/[code] (OG metadata, open count), register form «دعوة من …», finish-screen credit line, papers labels, /admin/referrals (admin + booking; amounts and settings admin only), sidebar + more links, action referral-settings.
- Deviation: a staff member cannot add a referral code to an existing booking (the phone is already on it). Fine: referrals are for self-registration.
- Test: tests/referrals.test.ts (12). migration-hotels test gets empty stand-in tables. Suite 608 passing.
