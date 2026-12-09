# Referrals — deploy
Merge PR → Workers Builds on main → run `npm run db:remote` (0033). Rollback: revert PR; 0033 is additive (old code ignores new columns/tables; 'referral' kind rows only exist after use).
