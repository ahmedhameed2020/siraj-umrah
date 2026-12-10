# «تُهت؟» lost-pilgrim button — design

**Date:** 2026-12-10 · **Slug:** `lost-pilgrim` · **ADR:** 009 · **Migration:** `0036_lost_alerts.sql`
Approved by the owner (8.5/10 plan). Web app limits: no background tracking; GPS weak inside the Haram → gate picker + WhatsApp live location.

## Pilgrim side (portal)
- During trip days only (`dayOf(trip, today).phase === 'during'`, plus the return day), the portal home (`/portal`) shows a big red «تُهت؟ اضغط هنا» button linking to `/portal/lost`.
- `/portal/lost` (signed-in pilgrim, trip in progress, else redirect /portal):
  - A form (works without JS) «أبلغ مشرفي الآن» posting to `/portal/do/lost` with optional `lat,lng,accuracy` (filled by a small client script via `navigator.geolocation.getCurrentPosition` with a 10s timeout; if refused/unavailable the post still goes without coordinates) and optional `pilgrimId` (which traveller in the booking — select if >1 pilgrim, default lead).
  - After posting (`?sent=1`): green «أُرسل بلاغك إلى المشرف <name>» + gate picker (buttons posting `/portal/do/lost-gate` with gate name; list: Makkah = باب الملك عبدالعزيز، باب الفتح، باب العمرة، باب الملك فهد، باب السلام، باب الصفا، باب المروة (توسعة)؛ Madinah = باب السلام، باب جبريل، باب النساء، باب الملك فهد، باب البقيع) chosen by the trip city of today (if unknown show Makkah list) + «اتصل بالمشرف» (tel:) + «أرسل موقعي للمشرف في واتساب» (wa.me/<supervisor> with text incl. Google Maps link `https://maps.google.com/?q=lat,lng` and name/booking) + instructions «لمشاركة موقعك المباشر: افتح محادثة المشرف ← 📎 ← الموقع ← مشاركة الموقع المباشر» + «وصلتُ / وجدتُ المجموعة» button (`/portal/do/lost-ok`) that closes the alert.
  - Guard card (always rendered on the page, printable, readable offline once loaded): name, campaign name, hotel name (Makkah/Madinah from pilgrim's room → hotel), room no., supervisor name + phone, campaign phone — in Arabic, English and Urdu headings («أنا تائه، أرجو الاتصال بـ» / "I am lost, please call" / «میں راستہ بھول گیا ہوں، براہ کرم اس نمبر پر کال کریں»).
- Supervisor = bus supervisor of the pilgrim's bus (`buses.supervisor_name/phone` via `pilgrims.bus_no`); fallback campaign `phone` setting.

## Staff side
- Every new alert (and gate update) pushes to ALL active staff phones (admin, booking, supervisor), ignoring prefs (emergency): «⚠️ معتمر تائه: <name> · باص <n> · <gate?>» url `/admin/lost`.
- `/admin/lost` (all staff roles): open alerts first (name, phone tel/wa, bus, supervisor, time ago, gate, «افتح الخريطة» if coords, accuracy note «الدقة ±N م»), «وُجد ✓» button (`/admin/do/lost-resolve`, note optional), then last 20 resolved. Supervisors see all (no supervisor↔trip link yet).
- Inbox: new task kind `lost` (key `lost:<alertId>`, roles admin/booking/supervisor — supervisors get only this task kind), title «معتمر تائه», href `/admin/lost`, phone = pilgrim phone; sorted FIRST always. Badge counts it.
- `/admin/today` (supervisor's day page) shows a red strip when its trip has open alerts.

## Contract — `src/lib/lost.ts`
```ts
export interface LostAlert { id; booking_id; number; pilgrim_id: string|null; name: string; phone: string|null; trip_id; bus_no: number|null;
  supervisor_name: string|null; supervisor_phone: string|null; lat: number|null; lng: number|null; accuracy: number|null; gate: string|null;
  created_at; updated_at; resolved_at: string|null; resolved_by_name: string|null; note: string|null }
export function canReportLost(db, bookingId, now): Promise<{ ok: true; tripId: string; pilgrims: {id,name}[] } | { ok: false; error: 'no_trip'|'not_during' }>
export function reportLost(db, bookingId, input: { pilgrimId?: string; lat?: number; lng?: number; accuracy?: number }, now): Promise<{ ok: true; id: string; created: boolean } | { ok:false; error: 'not_during'|'invalid' }>
   // validates lat∈[-90,90], lng∈[-180,180], accuracy≥0; pilgrimId must belong to booking; if an open alert for this booking exists (<6h) update it (created:false) instead of inserting
export function setGate(db, bookingId, gate: string, now): Promise<boolean>   // gate must be in GATES (any city)
export function closeByPilgrim(db, bookingId, now): Promise<boolean>
export function resolveLost(db, id, staffId, note, now): Promise<boolean>     // audit_log 'lost.resolved'
export function openAlerts(db, tripId?: string): Promise<LostAlert[]>; export function recentResolved(db, limit=20)
export function supervisorFor(db, bookingId, pilgrimId?): Promise<{ name: string; phone: string } | null>   // bus supervisor, else campaign phone with name 'مكتب الحملة'
export function guardCard(db, bookingId, pilgrimId?): Promise<{ name; campaign; hotel: string|null; room: string|null; supervisor: {name,phone}|null; office: string|null }>
export const GATES: { makkah: string[]; madinah: string[] }
export function cityToday(db, tripId, now): Promise<'makkah'|'madinah'|null>   // best effort from trip schedule/hotels; null ok
export function purgeOldPositions(db, now): Promise<number>   // NULL lat/lng/accuracy for alerts whose trip return_date < today-1
export function pushLost(db, alertId, now, fetcher?): Promise<SendResult>    // all active staff subscriptions, ignores prefs
```
Rate limit `/portal/do/lost` per booking via existing `rateLimit` (10/hour). Inbox (`src/lib/inbox.ts`): add `'lost'` to TaskKind/TASK_KINDS/TASK_ROLES (supervisor allowed for this kind only), listTasks includes open alerts first; supervisors get tasks but still no notices. Cron (`worker.ts`): `purgeOldPositions`.

## Tests
`tests/lost.test.ts`: not during trip refused; report with/without coords; invalid coords refused; second press updates same open alert; gate whitelist; close by pilgrim; resolve + audit; supervisorFor bus → fallback; guardCard hotel/room; purge after trip; inbox lost task first + supervisor sees only lost tasks; pushLost reaches supervisor phones too and ignores prefs.
