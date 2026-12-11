import { brand } from './brand'
import type { Db } from './db'
import { getVapid, pushOne, type Fetcher } from './push'
import type { SendResult } from './staffPush'
import { dayOf, tripSchedule } from './tripDay'
import { SEAT_HOLDING, getSettings, qatarDate } from './trips'

/**
 * «تُهت؟» (ADR-009). A pilgrim who is lost presses one button during the trip: the position at that moment (if the
 * phone gives it) and the gate they pick are stored in `lost_alerts`, every active staff phone is alerted, and the
 * alert is the first task in the inbox until someone marks the pilgrim found. Positions are cleared after the trip.
 */

export interface LostAlert {
  id: string; booking_id: string; number: string; pilgrim_id: string | null; name: string; phone: string | null; trip_id: string
  bus_no: number | null; supervisor_name: string | null; supervisor_phone: string | null
  lat: number | null; lng: number | null; accuracy: number | null
  /** The gate's Arabic name (what staff read); `gate_key` is the stored key the pilgrim side translates. */
  gate: string | null; gate_key: string | null
  created_at: string; updated_at: string; resolved_at: string | null; resolved_by_name: string | null; note: string | null
}

/**
 * Gates by stable key (ADR-011): `lost_alerts.gate` stores the key (`makkah.king_abdulaziz`); staff see the Arabic
 * name, the pilgrim sees `lost.gates.<key>` in their language beside it. Alerts saved before keys hold the Arabic name.
 */
export const GATE_NAMES = {
  'makkah.king_abdulaziz': 'باب الملك عبدالعزيز', 'makkah.al_fath': 'باب الفتح', 'makkah.al_umrah': 'باب العمرة',
  'makkah.king_fahd': 'باب الملك فهد', 'makkah.al_salam': 'باب السلام', 'makkah.al_safa': 'باب الصفا', 'makkah.al_marwa': 'باب المروة (توسعة)',
  'madinah.al_salam': 'باب السلام', 'madinah.jibril': 'باب جبريل', 'madinah.al_nisa': 'باب النساء', 'madinah.king_fahd': 'باب الملك فهد',
  'madinah.al_baqi': 'باب البقيع',
} as const
export type GateKey = keyof typeof GATE_NAMES
const GATE_KEYS = Object.keys(GATE_NAMES) as GateKey[]
export const GATES: { makkah: GateKey[]; madinah: GateKey[] } = {
  makkah: GATE_KEYS.filter((k) => k.startsWith('makkah.')),
  madinah: GATE_KEYS.filter((k) => k.startsWith('madinah.')),
}
export const isGateKey = (v: unknown): v is GateKey => typeof v === 'string' && v in GATE_NAMES

/** The Arabic name of a stored gate: a key's name, or the stored text itself (alerts saved before keys). */
export function gateName(stored: string | null | undefined): string | null {
  if (!stored) return null
  return isGateKey(stored) ? GATE_NAMES[stored] : stored
}

/** A gate as the form sends it: a key, or (older pages still open) an Arabic name, read as the first key with it. */
function toGateKey(value: string): GateKey | null {
  if (isGateKey(value)) return value
  return GATE_KEYS.find((k) => GATE_NAMES[k] === value) ?? null
}

/** A second press within this window updates the same open alert instead of raising a new one. */
const REPEAT_HOURS = 6
const NOTE_MAX = 500
const DAY = 86_400_000
const LIVE_TRAVELLER = `b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only'`
export const LOST_URL = '/admin/lost'

type TripRow = { id: string; depart_date: string; return_date: string; visits_madinah: number }

async function tripOf(db: Db, bookingId: string): Promise<TripRow | null> {
  return db.first<TripRow>(
    `SELECT t.id, t.depart_date, t.return_date, t.visits_madinah FROM bookings b JOIN trips t ON t.id = b.trip_id
     WHERE b.id = ? AND ${LIVE_TRAVELLER}`, bookingId)
}

/** Whether this booking may press «تُهت؟» now: a live booking whose trip is under way (the return day included). */
export async function canReportLost(
  db: Db, bookingId: string, now: Date,
): Promise<{ ok: true; tripId: string; pilgrims: { id: string; name: string }[] } | { ok: false; error: 'no_trip' | 'not_during' }> {
  const trip = await tripOf(db, bookingId)
  if (!trip) return { ok: false, error: 'no_trip' }
  if (dayOf(trip, qatarDate(now)).phase !== 'during') return { ok: false, error: 'not_during' }
  const pilgrims = await db.all<{ id: string; name: string }>(
    'SELECT id, name_ar AS name FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, created_at, rowid', bookingId)
  return { ok: true, tripId: trip.id, pilgrims }
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Records a press. Coordinates are optional but must be sane when given (both lat and lng); the traveller defaults to
 * the lead. A press while this booking already has an open alert from the last six hours updates that alert.
 */
export async function reportLost(
  db: Db, bookingId: string, input: { pilgrimId?: string; lat?: number; lng?: number; accuracy?: number }, now: Date,
): Promise<{ ok: true; id: string; created: boolean } | { ok: false; error: 'not_during' | 'invalid' }> {
  const can = await canReportLost(db, bookingId, now)
  if (!can.ok) return { ok: false, error: 'not_during' }
  const { lat, lng, accuracy } = input ?? {}
  const hasLat = lat !== undefined && lat !== null, hasLng = lng !== undefined && lng !== null
  if (hasLat !== hasLng) return { ok: false, error: 'invalid' }
  if (hasLat && (!finite(lat) || !finite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180)) return { ok: false, error: 'invalid' }
  const hasAcc = accuracy !== undefined && accuracy !== null
  if (hasAcc && (!finite(accuracy) || accuracy < 0)) return { ok: false, error: 'invalid' }
  if (hasAcc && !hasLat) return { ok: false, error: 'invalid' }

  const pilgrimId = input.pilgrimId ? String(input.pilgrimId) : can.pilgrims[0]?.id
  if (!pilgrimId || !can.pilgrims.some((p) => p.id === pilgrimId)) return { ok: false, error: 'invalid' }
  const bus = await db.first<{ bus_no: number | null }>('SELECT bus_no FROM pilgrims WHERE id = ?', pilgrimId)
  const at = now.toISOString()
  const pos: [number | null, number | null, number | null] = hasLat ? [lat!, lng!, hasAcc ? accuracy! : null] : [null, null, null]

  const since = new Date(now.getTime() - REPEAT_HOURS * 3600_000).toISOString()
  const open = await db.first<{ id: string }>(
    `SELECT id FROM lost_alerts WHERE booking_id = ? AND resolved_at IS NULL AND created_at >= ? ORDER BY created_at DESC LIMIT 1`, bookingId, since)
  if (open) {
    // A press without a position keeps the last one known.
    await db.run(
      `UPDATE lost_alerts SET pilgrim_id = ?, bus_no = ?, updated_at = ?,
         lat = CASE WHEN ? THEN ? ELSE lat END, lng = CASE WHEN ? THEN ? ELSE lng END, accuracy = CASE WHEN ? THEN ? ELSE accuracy END
       WHERE id = ?`,
      pilgrimId, bus?.bus_no ?? null, at, hasLat ? 1 : 0, pos[0], hasLat ? 1 : 0, pos[1], hasLat ? 1 : 0, pos[2], open.id)
    return { ok: true, id: open.id, created: false }
  }
  const id = crypto.randomUUID()
  await db.run(
    `INSERT INTO lost_alerts (id, booking_id, pilgrim_id, trip_id, bus_no, lat, lng, accuracy, gate, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
    id, bookingId, pilgrimId, can.tripId, bus?.bus_no ?? null, pos[0], pos[1], pos[2], at, at)
  return { ok: true, id, created: true }
}

/** The id of this booking's latest open alert, if any (for pushing after a gate update). */
export async function openAlertId(db: Db, bookingId: string): Promise<string | null> {
  return (await db.first<{ id: string }>(
    'SELECT id FROM lost_alerts WHERE booking_id = ? AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 1', bookingId))?.id ?? null
}

/** The pilgrim says which gate they stand at (a gate key). Only the listed gates are accepted. */
export async function setGate(db: Db, bookingId: string, gate: string, now: Date): Promise<boolean> {
  const g = toGateKey(String(gate ?? '').trim())
  if (!g) return false
  // Like a new report: only a live booking on a trip under way, so an old open alert cannot raise staff again.
  if (!(await canReportLost(db, bookingId, now)).ok) return false
  const id = await openAlertId(db, bookingId)
  if (!id) return false
  return (await db.run('UPDATE lost_alerts SET gate = ?, updated_at = ? WHERE id = ? AND resolved_at IS NULL', g, now.toISOString(), id)).changes > 0
}

/** «وصلتُ / وجدتُ المجموعة»: the pilgrim closes their own open alerts. */
export async function closeByPilgrim(db: Db, bookingId: string, now: Date): Promise<boolean> {
  const at = now.toISOString()
  return (await db.run(
    `UPDATE lost_alerts SET resolved_at = ?, updated_at = ?, resolved_by = NULL, note = 'أغلقه المعتمر بنفسه' WHERE booking_id = ? AND resolved_at IS NULL`,
    at, at, bookingId)).changes > 0
}

/** Staff mark the pilgrim found. Logged. False when the alert is unknown or already closed. */
export async function resolveLost(db: Db, id: string, staffId: string, note: string, now: Date): Promise<boolean> {
  const text = String(note ?? '').trim().replace(/\s+/g, ' ').slice(0, NOTE_MAX)
  const at = now.toISOString()
  const changed = (await db.run(
    'UPDATE lost_alerts SET resolved_at = ?, updated_at = ?, resolved_by = ?, note = ? WHERE id = ? AND resolved_at IS NULL',
    at, at, staffId, text || null, String(id ?? ''))).changes > 0
  if (changed) {
    await db.run(
      `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, 'lost.resolved', 'lost_alert', ?, ?, ?)`,
      crypto.randomUUID(), staffId, id, JSON.stringify(text ? { note: text } : {}), at)
  }
  return changed
}

const SELECT_ALERT = `
  SELECT a.id, a.booking_id, b.number, a.pilgrim_id, COALESCE(p.name_ar, l.name_ar, '') AS name, COALESCE(p.phone, l.phone) AS phone,
    a.trip_id, a.bus_no, NULLIF(bu.supervisor_name, '') AS supervisor_name, NULLIF(bu.supervisor_phone, '') AS supervisor_phone,
    a.lat, a.lng, a.accuracy, a.gate, a.created_at, a.updated_at, a.resolved_at, s.name AS resolved_by_name, a.note
  FROM lost_alerts a JOIN bookings b ON b.id = a.booking_id
  LEFT JOIN pilgrims p ON p.id = a.pilgrim_id
  LEFT JOIN pilgrims l ON l.booking_id = a.booking_id AND l.is_lead = 1
  LEFT JOIN buses bu ON bu.trip_id = a.trip_id AND bu.no = a.bus_no
  LEFT JOIN staff s ON s.id = a.resolved_by`

type AlertRow = Omit<LostAlert, 'gate_key'>
/** The stored gate becomes `gate_key`, and `gate` its Arabic name. */
const withGate = (row: AlertRow): LostAlert => ({ ...row, gate_key: row.gate, gate: gateName(row.gate) })

/** Alerts not yet closed, newest first; only one trip's when `tripId` is given. */
export async function openAlerts(db: Db, tripId?: string): Promise<LostAlert[]> {
  const rows = tripId === undefined
    ? await db.all<AlertRow>(`${SELECT_ALERT} WHERE a.resolved_at IS NULL ORDER BY a.created_at DESC, a.rowid DESC`)
    : await db.all<AlertRow>(`${SELECT_ALERT} WHERE a.resolved_at IS NULL AND a.trip_id = ? ORDER BY a.created_at DESC, a.rowid DESC`, tripId)
  return rows.map(withGate)
}

export async function recentResolved(db: Db, limit = 20): Promise<LostAlert[]> {
  return (await db.all<AlertRow>(`${SELECT_ALERT} WHERE a.resolved_at IS NOT NULL ORDER BY a.resolved_at DESC, a.rowid DESC LIMIT ?`,
    Math.max(1, Math.min(200, Math.floor(limit) || 20)))).map(withGate)
}

/** One alert by id (for pushing and the staff page). */
export async function getAlert(db: Db, id: string): Promise<LostAlert | null> {
  const row = await db.first<AlertRow>(`${SELECT_ALERT} WHERE a.id = ?`, id)
  return row ? withGate(row) : null
}

/**
 * The WhatsApp text a lost pilgrim sends their supervisor: always Arabic (supervisors read Arabic), whatever the
 * pilgrim's language. `gate` is the stored key or name; `mapUrl` the last known position.
 */
export function supervisorText(a: { name: string; number?: string | null; gate?: string | null }, mapUrl: string | null): string {
  const gate = gateName(a.gate)
  return [
    `السلام عليكم، أنا ${a.name}${a.number ? ` (حجز ${a.number})` : ''}، تُهت عن المجموعة وأحتاج مساعدتك.`,
    gate ? `أنا عند ${gate}.` : '',
    mapUrl ? `موقعي: ${mapUrl}` : '',
  ].filter(Boolean).join('\n')
}

type PilgrimPlace = { name_ar: string; bus_no: number | null; trip_id: string; makkah_hotel: string | null; makkah_room: string | null; madinah_hotel: string | null; madinah_room: string | null; trip_hotel: string | null }

/** The traveller (or the lead when none is named / the id is not on this booking) with their bus and rooms. */
async function pilgrimPlace(db: Db, bookingId: string, pilgrimId?: string): Promise<PilgrimPlace | null> {
  return db.first<PilgrimPlace>(
    `SELECT p.name_ar, p.bus_no, b.trip_id, mh.name AS makkah_hotel, mr.label AS makkah_room, dh.name AS madinah_hotel, dr.label AS madinah_room,
       t.hotel AS trip_hotel
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id
     LEFT JOIN rooms mr ON mr.id = p.room_id LEFT JOIN hotels mh ON mh.id = mr.hotel_id
     LEFT JOIN rooms dr ON dr.id = p.madinah_room_id LEFT JOIN hotels dh ON dh.id = dr.hotel_id
     WHERE p.booking_id = ? ORDER BY (p.id = ?) DESC, p.is_lead DESC, p.created_at, p.rowid LIMIT 1`, bookingId, pilgrimId ?? '')
}

async function busSupervisor(db: Db, tripId: string, busNo: number | null): Promise<{ name: string; phone: string } | null> {
  if (busNo === null || busNo === undefined) return null
  const bus = await db.first<{ supervisor_name: string; supervisor_phone: string }>(
    'SELECT supervisor_name, supervisor_phone FROM buses WHERE trip_id = ? AND no = ?', tripId, busNo)
  const phone = bus?.supervisor_phone?.trim()
  return phone ? { name: bus!.supervisor_name.trim() || `مشرف الحافلة ${busNo}`, phone } : null
}

/** Whom the pilgrim should call: their bus supervisor, else the campaign office. Null if neither has a phone. */
export async function supervisorFor(db: Db, bookingId: string, pilgrimId?: string): Promise<{ name: string; phone: string } | null> {
  const p = await pilgrimPlace(db, bookingId, pilgrimId)
  if (p) {
    const sup = await busSupervisor(db, p.trip_id, p.bus_no)
    if (sup) return sup
  }
  const phone = (await db.first<{ value: string }>("SELECT value FROM settings WHERE key = 'phone'"))?.value?.trim()
  return phone ? { name: 'مكتب الحملة', phone } : null
}

/** The card a lost pilgrim shows a guard: who they are, where they sleep, whom to call. */
export async function guardCard(db: Db, bookingId: string, pilgrimId?: string): Promise<{
  name: string; campaign: string; hotel: string | null; room: string | null; supervisor: { name: string; phone: string } | null; office: string | null
}> {
  const settings = await getSettings(db)
  const campaign = brand(settings).name_ar
  const office = settings.phone?.trim() || null
  const p = await pilgrimPlace(db, bookingId, pilgrimId)
  if (!p) return { name: '', campaign, hotel: null, room: null, supervisor: null, office }
  const city = await cityToday(db, p.trip_id, new Date())
  const madinah = city === 'madinah' && (p.madinah_hotel || p.madinah_room)
  const hotel = madinah ? p.madinah_hotel : p.makkah_hotel ?? p.trip_hotel
  const room = madinah ? p.madinah_room : p.makkah_room
  return { name: p.name_ar, campaign, hotel: hotel?.trim() || null, room: room ?? null, supervisor: await busSupervisor(db, p.trip_id, p.bus_no), office }
}

const CITY_WORDS: [RegExp, 'makkah' | 'madinah'][] = [[/مكة|المسجد الحرام/g, 'makkah'], [/المدينة|المسجد النبوي/g, 'madinah']]

/**
 * Best guess of the city the trip is in today: the last city named in its plan up to today (within a title, the
 * later mention wins, so «من مكة إلى المدينة» reads as Madinah). Null outside the trip or when the plan names none.
 */
export async function cityToday(db: Db, tripId: string, now: Date): Promise<'makkah' | 'madinah' | null> {
  const trip = await db.first<TripRow>('SELECT id, depart_date, return_date, visits_madinah FROM trips WHERE id = ?', tripId)
  if (!trip) return null
  const day = dayOf(trip, qatarDate(now))
  if (day.phase !== 'during') return null
  const { items } = await tripSchedule(db, tripId)
  let city: 'makkah' | 'madinah' | null = null
  for (const item of items.filter((i) => i.day <= day.day)) {
    let best = -1
    for (const [re, c] of CITY_WORDS) {
      for (const m of item.title.matchAll(re)) if (m.index! > best) { best = m.index!; city = c }
    }
  }
  if (city === null && !trip.visits_madinah && day.day > 1) return 'makkah'
  return city
}

/** Clears the stored positions of alerts whose trip came home more than a day ago. Returns how many alerts. */
export async function purgeOldPositions(db: Db, now: Date): Promise<number> {
  const cutoff = new Date(Date.parse(`${qatarDate(now)}T00:00:00Z`) - DAY).toISOString().slice(0, 10)
  return (await db.run(
    `UPDATE lost_alerts SET lat = NULL, lng = NULL, accuracy = NULL
     WHERE (lat IS NOT NULL OR lng IS NOT NULL OR accuracy IS NOT NULL)
       AND trip_id IN (SELECT id FROM trips WHERE return_date < ?)`, cutoff)).changes
}

/** The push text: «⚠️ معتمر تائه: محمد · باص 2 · باب الفتح». */
export function lostText(a: Pick<LostAlert, 'name' | 'bus_no' | 'gate'>): string {
  return ['⚠️ معتمر تائه: ' + a.name, a.bus_no ? `باص ${a.bus_no}` : '', a.gate ?? ''].filter(Boolean).join(' · ')
}

/**
 * An emergency: every phone of every active staff member (any role) is told, whatever their «ما يصلني» choices.
 * Pilgrim phones never. Never throws.
 */
export async function pushLost(db: Db, alertId: string, now: Date, fetcher?: Fetcher): Promise<SendResult> {
  const out: SendResult = { sent: 0, failed: 0, gone: 0 }
  try {
    const alert = await getAlert(db, alertId)
    if (!alert || alert.resolved_at) return out
    // A booking no longer live, or a trip that has ended, raises no one.
    if (!(await canReportLost(db, alert.booking_id, now)).ok) return out
    const subs = await db.all<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN staff st ON st.id = s.staff_id
       WHERE s.staff_id IS NOT NULL AND st.active = 1 ORDER BY s.created_at`)
    if (!subs.length) return out
    const vapid = await getVapid(db)
    const data = JSON.stringify({ title: 'بلاغ عاجل', body: lostText(alert), url: LOST_URL })
    for (const s of subs) {
      const r = await pushOne(db, vapid, s, data, fetcher)
      if (r === 'sent') out.sent++; else if (r === 'gone') out.gone++; else out.failed++
    }
    return out
  } catch (e) {
    console.error('pushLost failed', alertId, e)
    return out
  }
}
