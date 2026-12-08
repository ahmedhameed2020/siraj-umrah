-- The day-by-day plan is shown to pilgrims only on trips where staff turn it on.
ALTER TABLE trips ADD COLUMN show_schedule INTEGER NOT NULL DEFAULT 0;
