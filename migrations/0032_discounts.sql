-- Discounts (CRM phase 2): a group discount set per trip and coupons the admin creates.
-- Both land as adjustments on the booking's value, so the original price stays on record.

-- Group discount: from `group_min` people who take a seat, `group_off` riyals off each of them.
ALTER TABLE trips ADD COLUMN group_min INTEGER CHECK (group_min IS NULL OR group_min BETWEEN 2 AND 60);
ALTER TABLE trips ADD COLUMN group_off INTEGER CHECK (group_off IS NULL OR group_off BETWEEN 1 AND 10000);

CREATE TABLE coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000),
  trip_id TEXT REFERENCES trips(id),        -- null: any trip
  valid_until TEXT,                          -- Qatar date, inclusive; null: no end
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses >= 1),
  campaign_id TEXT REFERENCES campaigns(id), -- the trip ad that carries it, to see which ad brought bookings
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_by TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Adjustments learn two new kinds (group, coupon) and which coupon and phone a coupon went to.
-- SQLite cannot widen a CHECK in place: the table is rebuilt with every row kept.
PRAGMA defer_foreign_keys = on;
CREATE TABLE booking_adjustments_copy AS SELECT * FROM booking_adjustments;
DROP TABLE booking_adjustments;
CREATE TABLE booking_adjustments (
  id TEXT PRIMARY KEY,
  booking_id TEXT NOT NULL REFERENCES bookings(id),
  amount INTEGER NOT NULL CHECK (amount != 0),
  kind TEXT NOT NULL CHECK (kind IN ('price', 'settlement', 'group', 'coupon')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  refund_id TEXT REFERENCES refunds(id),
  staff_id TEXT REFERENCES staff(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  coupon_id TEXT REFERENCES coupons(id),
  phone_key TEXT
);
INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, refund_id, staff_id, created_at)
  SELECT id, booking_id, amount, kind, reason, refund_id, staff_id, created_at FROM booking_adjustments_copy;
DROP TABLE booking_adjustments_copy;
CREATE INDEX booking_adjustments_booking ON booking_adjustments (booking_id);
CREATE INDEX booking_adjustments_coupon ON booking_adjustments (coupon_id);
