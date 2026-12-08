# Trip day («يوم السفر») — design (approved 2026-12-08)

## Why
The most common call on travel day is "what time is the bus and where?". Put the answer, and the trip's day-by-day plan, in «حجزي», and tell pilgrims when it changes.

## What
1. **Trip schedule.** Every trip has a generated schedule from its dates: day 1 bus leaves Doha (time from the bus), day 2 arrival in Makkah + Umrah with the supervisor, middle days in Makkah, the day before return leaving Makkah, return day arriving in Doha; a Madinah visit item "the supervisor sets the time" when `visits_madinah`. Staff can edit it on the trip page (day, time, title, note; add, remove); once saved, the saved rows replace the generated ones; "back to the automatic schedule" deletes them.
2. **«رحلتي» card in the portal**, by time (Qatar date):
   - more than 2 days before: the current guide card.
   - from 2 days before to departure day: bus number and leaving time with a countdown, meeting point + map, seat, call the supervisor, «سجّل المشرف صعودك ✓» once scanned, and «آخر تحديث» for the bus info.
   - during the trip: «اليوم N من M», today's and tomorrow's items, hotel room, link to the companion.
   - after: nothing new.
3. **Full schedule page** `/portal/trip` with today marked.
4. **Change notices.** When staff change a bus's leaving time, a push goes to that bus's riders' subscriptions; the bus records when it was last updated.
5. **Night-before reminder, automatic.** A cron sends one push per trip the evening before departure (20:00 Qatar), with each subscription's bus time and seat; never twice for the same trip.

## Not now
Pilgrim self check-in, live bus tracking, automatic reminders other than the night before.

## Rules
Western digits; فصحى copy; one primary (maroon) action per screen; pilgrims only see their own booking.
