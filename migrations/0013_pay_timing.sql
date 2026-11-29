-- When pilgrims on a trip pay: after the visa is issued, in full before it is applied for, or a deposit before and the rest after.
ALTER TABLE trips ADD COLUMN pay_timing TEXT NOT NULL DEFAULT 'after' CHECK (pay_timing IN ('after', 'before', 'deposit'));
