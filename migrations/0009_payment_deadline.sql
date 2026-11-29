-- How long an unpaid booking keeps its seat is each trip's own choice. NULL means no deadline.
ALTER TABLE trips ADD COLUMN hold_hours INTEGER DEFAULT 48 CHECK (hold_hours IS NULL OR hold_hours BETWEEN 1 AND 720);
