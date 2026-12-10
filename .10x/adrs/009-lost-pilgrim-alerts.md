# ADR-009: Lost-pilgrim alerts are a pressed one-shot report, not tracking

**Status:** Accepted · **Date:** 2026-12-10 · **Feature:** lost-pilgrim

## Context
The owner wants pilgrims who get lost in the Haram to be found. The portal is a web app: no background location on iOS, and GPS is poor under the Haram roofs.

## Decision
A pressed «تُهت؟» report stored in its own `lost_alerts` table (position only at press time, plus a gate the pilgrim picks), pushed to every staff phone ignoring preferences, shown as the top inbox task and on `/admin/lost`; continuous location is delegated to WhatsApp live location from a prefilled chat with the bus supervisor; an offline-readable guard card in Arabic, English and Urdu. Positions are cleared after the trip.

## Alternatives Considered
| Alternative | Why not |
|---|---|
| Continuous tracking from the web app | Impossible in background on iOS; drains battery; heavy privacy cost |
| Native app | Out of scope; store review; most pilgrims won't install it |
| New notification kind in `notifications` | Widening its CHECK means rebuilding a table that `notification_reads` cascades from — would wipe read state |

## Consequences
Works with no install. A pilgrim who cannot press anything is not helped — the guide gets a tip for companions to share live location before entering. Supervisors receive all trips' alerts until a supervisor↔trip link exists.
