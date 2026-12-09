# Referrals — data
0033 adds columns with defaults (no backfill), two small tables, and rebuilds booking_adjustments (SELECT * copy; same column order as 0032). Indexes: coupons_referrer (partial unique), referral_rewards_referrer, booking_adjustments_phone (partial). referral_rewards.referred_booking_id UNIQUE makes settleRewards idempotent. Needs `npm run db:remote` after merge.
