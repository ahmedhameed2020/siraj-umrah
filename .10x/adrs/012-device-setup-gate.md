# ADR-012: «جهّز جوالك للرحلة», a firm setup gate for the app and reminders

**Status:** Accepted
**Date:** 2026-12-10
**Feature:** device-setup-gate
**Author:** 10x-Team (Architect + Staff Engineer)

## Context
Pilgrims could dismiss the install banner (it came back after 7 days) and the reminder card (gone for good on that phone). Some travel without the app, so the wallet doesn't open offline in the Haram, and without reminders (night before, miqat, bus time). The owner asked to make both mandatory. Some phones can't do either: in-app browsers (WhatsApp, Instagram, Facebook), browsers that block push, iOS < 16.4, and desktop.

## Decision
A full-screen two-step gate in the pilgrim shell, for signed-in bookings that travel with us (live, not visa-only) whose trip hasn't ended:
1. Install (standalone display mode). Uses the install prompt where it exists, iOS Share → Add to Home Screen steps, or "open in Chrome/Safari" for in-app browsers.
2. Reminders (permission granted and subscription saved). Offered only once step 1 is done or install is impossible.

Before departure − 3 days, «لاحقًا» snoozes it for 24h on that phone. From departure − 3 days through the return day it shows every time the portal opens, until done. A phone that truly can't do a step is told so and let through: the gate never locks a pilgrim out. Desktop (no coarse pointer) is never gated.

The server records `bookings.app_seen_at` when the portal opens in standalone mode (throttled to once an hour), so staff see «التطبيق ✓/✗ · التذكيرات ✓/✗» per booking on the booking page and on the boarding list, and the supervisor can help in person.

The old install banner and reminder card are removed from the portal; the gate replaces them. مساعدة → الإعدادات still manages reminders.

## Alternatives Considered
| Alternative | Pros | Cons | Why Not |
|---|---|---|---|
| Hard block until both done | Strongest | Locks out phones that can't comply, days before travel; wallet/visa unreachable | Rated 5/10: unsafe |
| Keep banners, make them sticky | Tiny change | Banner blindness; no staff visibility | Rated 6/10 |

## Consequences
### Positive
- Most pilgrims arrive at the bus with the app and reminders on, and staff can see who hasn't.
### Negative
- An extra screen after login; the 24h snooze is per phone (localStorage).
### Risks
- Install detection is client-side: a pilgrim who installed on another phone shows ✗ until they open it there. The «آخر فتح» time makes this visible to staff.
