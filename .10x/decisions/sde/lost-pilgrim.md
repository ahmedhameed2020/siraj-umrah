# SDE — lost-pilgrim (2026-12-10)
A: src/lib/lost.ts, inbox 'lost' task (first, supervisors see only this kind), worker purge, tests/lost.test.ts (16).
B: portal red card + /portal/lost (report, gates, call, WhatsApp with maps link, live-location how-to, «وجدتُ المجموعة», trilingual guard card, print), portal actions lost / lost-gate / lost-ok (rate 10/h per booking), /admin/lost + lost-resolve, inbox look + canDelegate=false for supervisors, sidebar/more/today red badges and strip.
Lead found in preview and fixed:
- Permissions-Policy sent `geolocation=()` → location blocked on the whole site; now `geolocation=(self)` (+ test).
- LostLocate wrote coords into React hidden inputs that React reset on re-render → posted empty; now held in state and written right before a delayed submit.
- Guard-card phone wrapped on small phones → nowrap + clamp font.
