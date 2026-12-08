# trip-day — verification
- 12 new tests (`tests/trip-day.test.ts`): generated schedule with/without Madinah, save/reset/validation, Qatar day counting, portal view before/soon/during/boarded, bus-change push to that bus only, night-before at 20:00 Qatar once per trip. Suite 546/546, tsc clean.
- Local workerd: cron handler fired via `/cdn-cgi/local/scheduled` (logged `auto_night_before`); portal card soon/during and `/portal/trip` screenshotted; admin schedule save round-trip.
- Not verified: delivery of a real push to a phone.
