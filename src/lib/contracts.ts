/**
 * The campaign–pilgrim contract: one per pilgrim, after the office's own Word contract. The parties and the
 * price come from the booking; travel and lodging from the trip's contract details, filled once per trip by
 * the owner. It has no clauses. The pilgrim agrees to it in the portal with one button.
 */
import type { Db } from './db'
import { ADJUSTED_SQL, money } from './money'

export interface Leg { date: string; time: string; carrier: string; flight_no: string }
export interface Stay { hotel: string; stars: string; distance: string; address: string; from: string; to: string }
export interface ContractDetails {
  go: Leg; back: Leg
  /** How they travel, e.g. «حافلة سوبر جيت 49 راكبًا», and the ticket class, e.g. «سياحية». */
  vehicle: string; tickets: string
  makkah: Stay
  /** null when the trip does not stay in Madinah. */
  madinah: Stay | null
  notes: string
}

const LEG_KEYS = ['date', 'time', 'carrier', 'flight_no'] as const
const STAY_KEYS = ['hotel', 'stars', 'distance', 'address', 'from', 'to'] as const
const DATE = /^\d{4}-\d{2}-\d{2}$/
const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const day = (v: unknown) => { const s = clean(v, 10); return DATE.test(s) ? s : '' }

function leg(src: Record<string, unknown> | undefined): Leg {
  const s = src ?? {}
  return { date: day(s.date), time: clean(s.time, 40), carrier: clean(s.carrier), flight_no: clean(s.flight_no, 40) }
}
function stay(src: Record<string, unknown> | undefined): Stay {
  const s = src ?? {}
  return { hotel: clean(s.hotel), stars: clean(s.stars, 40), distance: clean(s.distance, 60), address: clean(s.address, 200), from: day(s.from), to: day(s.to) }
}

/** Reads details from anything (saved JSON or a form), keeping only known fields of sane length. */
export function normalizeDetails(raw: unknown): ContractDetails {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const obj = (k: string) => (r[k] && typeof r[k] === 'object' ? r[k] as Record<string, unknown> : undefined)
  return {
    go: leg(obj('go')), back: leg(obj('back')), vehicle: clean(r.vehicle), tickets: clean(r.tickets, 60),
    makkah: stay(obj('makkah')), madinah: r.madinah === null ? null : stay(obj('madinah')), notes: clean(r.notes, 600),
  }
}

/** The form's flat fields (go_date, makkah_hotel, madinah_none…) as details. */
export function detailsFromForm(form: { get(name: string): unknown }): ContractDetails {
  const pick = (prefix: string, keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, form.get(`${prefix}_${k}`)]))
  return normalizeDetails({
    go: pick('go', LEG_KEYS), back: pick('back', LEG_KEYS), vehicle: form.get('vehicle'), tickets: form.get('tickets'),
    makkah: pick('makkah', STAY_KEYS), madinah: form.get('madinah_none') === '1' ? null : pick('madinah', STAY_KEYS), notes: form.get('notes'),
  })
}

/** Nights between two YYYY-MM-DD dates, or null when either is missing or out of order. */
export function nights(from: string, to: string): number | null {
  if (!DATE.test(from) || !DATE.test(to)) return null
  const n = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
  return n > 0 ? n : null
}

interface TripBits { depart_date: string; return_date: string; hotel: string; visits_madinah: number }

/** What the form starts with before anything is saved: the trip's own dates and hotel. */
export function defaultDetails(t: TripBits): ContractDetails {
  const blankStay = (hotel: string): Stay => ({ hotel, stars: '', distance: '', address: '', from: '', to: '' })
  return {
    go: { date: t.depart_date, time: '', carrier: '', flight_no: '' }, back: { date: t.return_date, time: '', carrier: '', flight_no: '' },
    vehicle: '', tickets: '', makkah: blankStay(t.hotel), madinah: t.visits_madinah ? blankStay('') : null, notes: '',
  }
}

/** Until migration 0042 reaches the database, there are simply no contracts: the portal must not break. */
const missingTable = (e: unknown) => /no such table/i.test(String((e as Error)?.message ?? e))
async function orNone<T>(run: () => Promise<T>, none: T): Promise<T> {
  try { return await run() } catch (e) { if (missingTable(e)) return none; throw e }
}

export async function getTripContract(db: Db, tripId: string): Promise<{ details: ContractDetails; updated_at: string } | null> {
  const r = await orNone(() => db.first<{ details: string; updated_at: string }>('SELECT details, updated_at FROM trip_contracts WHERE trip_id = ?', tripId), null)
  if (!r) return null
  let parsed: unknown = {}
  try { parsed = JSON.parse(r.details) } catch { /* a broken row reads as empty details */ }
  return { details: normalizeDetails(parsed), updated_at: r.updated_at }
}

export async function saveTripContract(db: Db, tripId: string, details: ContractDetails, staffId: string, now: Date): Promise<boolean> {
  if (!(await db.first('SELECT 1 AS one FROM trips WHERE id = ?', tripId))) return false
  const json = JSON.stringify(normalizeDetails(details))
  await db.batch([
    { sql: `INSERT INTO trip_contracts (trip_id, details, staff_id, updated_at) VALUES (?, ?, ?, ?)
            ON CONFLICT (trip_id) DO UPDATE SET details = excluded.details, staff_id = excluded.staff_id, updated_at = excluded.updated_at`,
      params: [tripId, json, staffId, now.toISOString()] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'trip.contract', 'trip', ?, '{}')`,
      params: [crypto.randomUUID(), staffId, tripId] },
  ])
  return true
}

export interface Contract {
  /** Booking number and the pilgrim's place on it: SH-1218-004-2. */
  number: string
  pilgrim: { id: string; name_ar: string; name_en: string; nationality: string; gender: string; qid: string | null; passport_no: string; phone: string | null; address: string | null; is_lead: number }
  booking: { id: string; number: string; service: string; room_type: string | null; status: string; created_at: string }
  trip: { id: string; name: string; depart_date: string; return_date: string }
  details: ContractDetails
  /** The pilgrim's own price, and whether the booking is paid in full. */
  price: number | null
  paid: 'full' | 'part' | 'none'
  accepted: { at: string; by: string | null } | null
}

/**
 * The contract of one pilgrim, or null when the pilgrim is not on that booking, the booking is visa only,
 * or the trip has no contract details yet (so nobody sees a half-empty contract).
 */
export async function contract(db: Db, bookingId: string, pilgrimId: string, override?: ContractDetails): Promise<Contract | null> {
  const p = await db.first<Contract['pilgrim'] & { seq: number }>(
    `SELECT p.id, p.name_ar, p.name_en, p.nationality, p.gender, p.qid, p.passport_no, COALESCE(p.phone, l.phone) AS phone, p.is_lead,
            NULLIF(TRIM(COALESCE(v.address, '') || CASE WHEN v.city IS NOT NULL AND v.city <> '' THEN ' ' || v.city ELSE '' END), '') AS address,
            (SELECT COUNT(*) FROM pilgrims q WHERE q.booking_id = p.booking_id AND (q.is_lead > p.is_lead OR (q.is_lead = p.is_lead AND (q.created_at < p.created_at OR (q.created_at = p.created_at AND q.rowid <= p.rowid))))) AS seq
     FROM pilgrims p JOIN pilgrims l ON l.booking_id = p.booking_id AND l.is_lead = 1 LEFT JOIN pilgrim_visa_details v ON v.pilgrim_id = p.id
     WHERE p.id = ? AND p.booking_id = ?`, pilgrimId, bookingId)
  if (!p) return null
  const b = await db.first<Contract['booking'] & { amount: number | null; adjusted: number; paid_sum: number; refunded: number; t_id: string; t_name: string; depart_date: string; return_date: string; price: number | null }>(
    `SELECT b.id, b.number, b.service, b.room_type, b.status, b.created_at, b.amount, ${ADJUSTED_SQL} AS adjusted,
            (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed') AS paid_sum,
            (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id) AS refunded,
            t.id AS t_id, t.name AS t_name, t.depart_date, t.return_date, (SELECT price FROM pilgrims WHERE id = ?) AS price
     FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`, pilgrimId, bookingId)
  if (!b || b.service === 'visa_only') return null
  // A preview passes the details being typed; everything else reads the saved ones.
  const details = override ?? (await getTripContract(db, b.t_id))?.details
  if (!details) return null
  const m = money(b.amount, b.adjusted, b.paid_sum, b.refunded)
  const acc = await db.first<{ accepted_at: string; by: string | null }>(
    'SELECT a.accepted_at, q.name_ar AS by FROM contract_accepts a LEFT JOIN pilgrims q ON q.id = a.by_pilgrim_id WHERE a.pilgrim_id = ?', pilgrimId)
  const { seq, ...pilgrim } = p
  return {
    number: `${b.number}-${seq}`, pilgrim,
    booking: { id: b.id, number: b.number, service: b.service, room_type: b.room_type, status: b.status, created_at: b.created_at },
    trip: { id: b.t_id, name: b.t_name, depart_date: b.depart_date, return_date: b.return_date },
    details, price: b.price,
    paid: m.final != null && m.final > 0 && m.balance === 0 ? 'full' : m.net > 0 ? 'part' : 'none',
    accepted: acc ? { at: acc.accepted_at, by: acc.by && acc.by !== p.name_ar ? acc.by : null } : null,
  }
}

export interface ContractLink { pilgrim_id: string; name_ar: string; is_lead: number; accepted_at: string | null }

/** The contracts on a booking, one per pilgrim, or [] when there are none to show (visa only, no details yet). */
export async function bookingContracts(db: Db, bookingId: string): Promise<ContractLink[]> {
  const ok = await orNone(() => db.first(
    `SELECT 1 AS one FROM bookings b JOIN trip_contracts c ON c.trip_id = b.trip_id WHERE b.id = ? AND b.service <> 'visa_only'`, bookingId), null)
  if (!ok) return []
  return db.all<ContractLink>(
    `SELECT p.id AS pilgrim_id, p.name_ar, p.is_lead, a.accepted_at FROM pilgrims p LEFT JOIN contract_accepts a ON a.pilgrim_id = p.id
     WHERE p.booking_id = ? ORDER BY p.is_lead DESC, p.created_at, p.rowid`, bookingId)
}

/** «أوافق على العقد»: the first press counts; later presses change nothing. */
export async function acceptContract(db: Db, bookingId: string, pilgrimId: string, byPilgrimId: string | null, now: Date): Promise<boolean> {
  if (!(await contract(db, bookingId, pilgrimId))) return false
  await db.run('INSERT OR IGNORE INTO contract_accepts (pilgrim_id, accepted_at, by_pilgrim_id) VALUES (?, ?, ?)', pilgrimId, now.toISOString(), byPilgrimId)
  return true
}

/** A contract with nobody's details yet: what the trip's contract looks like before anyone has booked. */
export function sampleContract(trip: Contract['trip'], details: ContractDetails): Contract {
  return {
    number: '', details, trip, price: null, paid: 'none', accepted: null,
    pilgrim: { id: '', name_ar: '', name_en: '', nationality: '', gender: '', qid: null, passport_no: '', phone: null, address: null, is_lead: 1 },
    booking: { id: '', number: '', service: 'trip', room_type: null, status: 'pending', created_at: new Date().toISOString() },
  }
}

export interface TripContractRow { booking_id: string; booking_number: string; pilgrim_id: string; name_ar: string; phone: string | null; is_lead: number; accepted_at: string | null }

/** Every contract of a trip, one row per pilgrim on its live bookings (visa only has none), booking by booking. */
export async function tripContracts(db: Db, tripId: string): Promise<TripContractRow[]> {
  return orNone(() => db.all<TripContractRow>(
    `SELECT b.id AS booking_id, b.number AS booking_number, p.id AS pilgrim_id, p.name_ar, COALESCE(p.phone, l.phone) AS phone, p.is_lead, a.accepted_at
     FROM bookings b JOIN pilgrims p ON p.booking_id = b.id LEFT JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
     LEFT JOIN contract_accepts a ON a.pilgrim_id = p.id
     WHERE b.trip_id = ? AND b.service <> 'visa_only' AND b.status NOT IN ('expired', 'cancelled')
     ORDER BY b.created_at, b.id, p.is_lead DESC, p.created_at, p.rowid`, tripId), [])
}
