-- Referrals «ادعُ أهلك» (ADR-005). A referral code is a coupon of kind 'referral' that belongs to one past pilgrim.
-- The relative's discount is an ordinary coupon adjustment; the inviter's credit is earned in referral_rewards
-- and spent as adjustments of the new kind 'referral'.

ALTER TABLE coupons ADD COLUMN kind TEXT NOT NULL DEFAULT 'coupon' CHECK (kind IN ('coupon', 'referral'));
ALTER TABLE coupons ADD COLUMN referrer_key TEXT;   -- the inviter's phone key (last 8 digits)
ALTER TABLE coupons ADD COLUMN referrer_name TEXT;  -- first name shown in the invite
CREATE UNIQUE INDEX coupons_referrer ON coupons (referrer_key) WHERE kind = 'referral';

-- One reward per referred booking, earned once that booking is paid and its trip has departed.
CREATE TABLE referral_rewards (
  id TEXT PRIMARY KEY,
  coupon_id TEXT NOT NULL REFERENCES coupons(id),
  referrer_key TEXT NOT NULL,
  referred_booking_id TEXT NOT NULL UNIQUE REFERENCES bookings(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  year TEXT NOT NULL,
  earned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX referral_rewards_referrer ON referral_rewards (referrer_key);

-- Human opens of an invite link: one per visitor per day.
CREATE TABLE referral_opens (
  coupon_id TEXT NOT NULL REFERENCES coupons(id),
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  PRIMARY KEY (coupon_id, day, visitor)
);

-- Adjustments learn the kind 'referral' (the inviter's credit spent on a booking). Rebuilt as in 0032.
PRAGMA defer_foreign_keys = on;
CREATE TABLE booking_adjustments_copy AS SELECT * FROM booking_adjustments;
DROP TABLE booking_adjustments;
CREATE TABLE booking_adjustments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL CHECK (amount != 0),
  kind TEXT NOT NULL CHECK (kind IN ('price', 'settlement', 'group', 'coupon', 'referral')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  refund_id TEXT REFERENCES refunds(id),
  staff_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  coupon_id TEXT REFERENCES coupons(id),
  phone_key TEXT
);
INSERT INTO booking_adjustments SELECT * FROM booking_adjustments_copy;
DROP TABLE booking_adjustments_copy;
CREATE INDEX booking_adjustments_booking ON booking_adjustments (booking_id);
CREATE INDEX booking_adjustments_coupon ON booking_adjustments (coupon_id);
CREATE INDEX booking_adjustments_phone ON booking_adjustments (phone_key) WHERE kind = 'referral';
