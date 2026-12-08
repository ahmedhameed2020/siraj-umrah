# trip-day — data
Migration `0028_trip_day.sql`: `trip_schedule` (index on trip_id, day, sort) and `buses.updated_at`. Additive only, safe on live data. Must be applied to production after merge (`npm run db:remote`). `push_log` rows from the cron use staff_id 'system'.
