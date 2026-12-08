# trip-day — design
- `src/lib/tripDay.ts`: `defaultSchedule(trip, buses)`, `tripSchedule(db, tripId)`, `saveSchedule`, `resetSchedule`, `dayOf(trip, today)`, `tripDayView(db, bookingId, now)`, `sendNightBefore(db, now, fetcher)`, `notifyBusChange(db, tripId, busNo, now, fetcher)`.
- Migration 0028: `trip_schedule(id, trip_id, day, time, title, note, sort)`, `buses.updated_at`.
- Portal: card component + `/portal/trip`. Admin: schedule editor on the trip page; route actions `schedule-save`, `schedule-reset`.
- `worker.ts` custom entry with `scheduled()`; `wrangler.jsonc` `triggers.crons ["0 * * * *"]`.
See ADR-001.
