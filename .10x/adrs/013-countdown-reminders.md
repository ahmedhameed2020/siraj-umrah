# ADR-013: Automatic countdown reminders and a trip calendar file

**Status:** Accepted
**Date:** 2026-12-11
**Feature:** countdown-reminders
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
Until now the only automatic pilgrim notice before travel was the night-before push at 20:00 (ADR-001). The owner asked for automatic reminders as the trip approaches.

## Decision
- The hourly cron gains `sendCountdown`:
  - `auto_7d` and `auto_3d` go out in the first run between 12:00 and 20:59 Qatar time, seven and three days before departure.
  - `auto_bus` goes out in the one hourly run that falls 60–120 minutes before each bus's `depart_time` on departure day.
- Each text is personal, built from the same data «حجزي» shows: missing or unclear documents, and an unpaid balance (the amount is never written, because notices show on the lock screen). When nothing is missing, the text says what to do next. It uses the booking's language.
- Who gets them: bookings that travel with us (seat-holding, not visa-only) and have at least one pilgrim phone subscribed.
- Each reminder goes once per booking and kind: a new `auto_reminders(booking_id, kind)` table is claimed before sending, so overlapping runs can't both send. Each trip/kind send is logged in `push_log` with the Arabic text.
- The owner can switch each one off in Settings → features (`remind_7d`, `remind_3d`, `remind_bus`). They are on unless set to '0'. The same page shows a sample text and the latest sends.
- «أضف الرحلة لتقويم جوالك»: `/portal/calendar.ics` for the signed-in pilgrim.
  - It holds an all-day event for the trip (alarm at 09:00 three days before) and, when the lead's bus has a time, a bus event (alarms a day before and two hours before).
  - The phone's own calendar keeps these alarms, so they work even with notices off.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| One generic broadcast per trip (like the night-before) | Simplest | Says nothing about what this booking lacks | Personal text is the point |
| Staff send the countdown by hand | No new code | Forgotten under pressure; no per-booking needs | The owner asked for automatic |
| Reminders during the trip from the schedule | Useful | Risk of too many notices; times often change | Phase 2 |

## Consequences
- **Positive:** pilgrims are told what is missing while there is still time to fix it, and the bus-morning notice arrives without anyone sending it.
- **Negative:** a booking that subscribes after 20:59 on a due day misses that one reminder. A booking that spans two buses gets the bus notice for one of them.
- **Risks:** a wrong bus `depart_time` sends the morning notice at the wrong hour. The bus-change notice (ADR-001) already tells riders when staff change it.
