# ADR-001: Trip schedule stored only when edited; night-before push from a Worker cron

**Status:** Accepted
**Date:** 2026-12-08
**Feature:** trip-day

## Context
Pilgrims need a day-by-day plan and bus details on travel day. Staff time is scarce, so most trips will never get a hand-written schedule. The reminder the night before must go out without anyone pressing a button.

## Decision
- A pure `defaultSchedule(trip)` builds the plan from dates. A `trip_schedule` table holds rows only for trips whose staff edited the plan; when rows exist they replace the default.
- `buses.updated_at` records the last change; saving a different `depart_time` pushes a notice to that bus's riders.
- A custom Worker entry (`worker.ts`) wraps the OpenNext fetch handler and adds `scheduled()`; an hourly cron calls `sendNightBefore(db, now)`, which acts only at 20:00 Qatar and logs `auto_night_before` per trip in `push_log`, so a trip is never reminded twice.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Always materialise default rows into the table | One code path when reading | Default rows go stale when dates change; migration for every trip | Generated-until-edited keeps dates and plan in step |
| Staff press "send night-before" | No cron | Easy to forget; the point is no one has to | Owner asked for automatic |
| External scheduler (GitHub Actions hitting an endpoint) | No worker change | Needs a secret and public endpoint | Cron triggers are native and keyless |

## Consequences
Positive: every trip has a plan with zero staff effort; reminders are automatic and idempotent.
Negative: `wrangler.jsonc` `main` points at `worker.ts`; local `wrangler dev` builds it too.
Risks: cron fires in UTC — the 20:00 Qatar check is done in code and tested.
