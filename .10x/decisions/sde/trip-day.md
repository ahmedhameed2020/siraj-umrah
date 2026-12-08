# trip-day — what was built
- `src/lib/tripDay.ts`: defaultSchedule, tripSchedule, saveSchedule, resetSchedule, dayOf, tripDayView, notifyBusChange, nightBeforeDue, sendNightBefore.
- `src/lib/push.ts`: `pushOne` and `logPush` extracted (sendToTrip unchanged in behaviour).
- `src/lib/buses.ts`: saveBusInfo stamps `updated_at` and returns `timeChanged`; the `bus-info` action pushes a notice when it is true.
- Admin: `/admin/trips/[id]/schedule` editor (admin, booking) + actions `schedule-save`, `schedule-reset`; link on the trip page.
- Portal: `TripDayCard` (soon / during), `Countdown`, `/portal/trip` full plan.
- `worker.ts` custom entry + hourly cron in `wrangler.jsonc`.
Deviation: first save of a bus time (no previous row) is not pushed as a "change"; the night-before reminder carries it.
