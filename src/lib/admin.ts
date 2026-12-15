import type { Role } from './auth'
import { SEAT_TOTAL } from './trips'
import { genderLabel, money as formatMoney } from '@/lib/format'
import { hashSecret, newAccessCode } from './auth'
import type { Db, SqlStatement } from './db'
import { passportOk, toAsciiDigits, type RoomType, type Service } from './rules'
import { cleanPerson, personErrors, type PersonInput } from './validation'
import { SEAT_HOLDING } from './trips'
import { NET_SQL } from './money'
import { notifyStatement } from './notifications'

export type BookingStatus = 'pending' | 'review' | 'paid' | 'expired' | 'cancelled'

export interface BookingRow {
  id: string; number: string; service: Service; room_type: RoomType | null; people_count: number; seats: number
  amount: number | null; pay_method: 'fawran' | 'cash'; status: BookingStatus; hold_until: string | null; created_at: string
  lead_name: string; lead_phone: string | null
  /** Confirmed payments so far. */
  paid: number
  /** Payments less refunds: what the campaign holds. */
  net: number
}

export interface PaymentRow { id: string; amount: number; method: 'fawran' | 'cash'; note: string | null; decided_at: string; staff_name: string | null }

export interface PilgrimRow {
  id: string; is_lead: number; relation: string | null; name_ar: string; name_en: string; nationality: string; gender: 'male' | 'female'
  birth_date: string; qid: string | null; resident: number; passport_no: string; passport_expiry: string; passport_warning: number
  phone: string | null; has_whatsapp: number; emergency_name: string | null; emergency_phone: string | null
  needs_assistance: number; price: number | null; takes_seat: number; bus_no?: number | null; seat_no?: number | null; visa_status: 'none' | 'applied' | 'issued' | 'rejected'
}

export type ActionResult = { ok: true } | { ok: false; error: 'not_found' | 'not_open' | 'no_amount' | 'invalid' }

const OPEN = `('pending', 'review')`
/** A booking money can still come in for: open, or paid but owed again after a refund. */
const PAYABLE: BookingStatus[] = ['pending', 'review', 'paid']
const PAYABLE_SQL = `('pending', 'review', 'paid')`
const PAID = `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed')`
const BOOKING_COLUMNS = `b.id, b.number, b.service, b.room_type, b.people_count, b.seats, b.amount, b.pay_method, b.status, b.hold_until, b.created_at, ${PAID} AS paid, ${NET_SQL} AS net`

const audit = (staffId: string, action: string, bookingId: string, detail: unknown, guard: string): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, ?, 'booking', ?, ? WHERE ${guard}`,
  params: [crypto.randomUUID(), staffId, action, bookingId, detail === null ? null : JSON.stringify(detail)],
})

export type BookingSort = 'new' | 'name' | 'due'
const SORTS: Record<BookingSort, string> = {
  new: 'b.created_at DESC, b.number DESC',
  name: 'l.name_ar COLLATE NOCASE, b.number',
  // Most left to pay first; bookings without a price last.
  due: `(b.amount IS NULL), (COALESCE(b.amount, 0) - ${NET_SQL}) DESC, b.number`,
}

export function listBookings(db: Db, tripId: string, filter: { q?: string; status?: BookingStatus; sort?: BookingSort } = {}): Promise<BookingRow[]> {
  const where = ['b.trip_id = ?']
  const params: unknown[] = [tripId]
  if (filter.status) { where.push('b.status = ?'); params.push(filter.status) }
  const q = (filter.q ?? '').trim()
  if (q) {
    const like = `%${q.replace(/[%_]/g, '')}%`
    where.push(`(b.number LIKE ? OR EXISTS (SELECT 1 FROM pilgrims p WHERE p.booking_id = b.id
                 AND (p.name_ar LIKE ? OR p.name_en LIKE ? OR p.phone LIKE ? OR p.passport_no LIKE ? OR p.qid LIKE ?)))`)
    params.push(like, like, like, like, like, like)
  }
  return db.all<BookingRow>(
    `SELECT ${BOOKING_COLUMNS}, l.name_ar AS lead_name, l.phone AS lead_phone
     FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
     WHERE ${where.join(' AND ')} ORDER BY ${SORTS[filter.sort ?? 'new'] ?? SORTS.new}`,
    ...params,
  )
}

export interface SearchHit extends BookingRow { trip_id: string; trip_name: string; depart_date: string }

/** Bookings in any trip matching a name, phone, passport, ID or booking number; newest trip first. */
export function searchAll(db: Db, query: string): Promise<SearchHit[]> {
  const q = (query ?? '').trim().replace(/[%_]/g, '')
  if (q.length < 2) return Promise.resolve([])
  const like = `%${q}%`
  return db.all<SearchHit>(
    `SELECT ${BOOKING_COLUMNS}, b.trip_id, t.name AS trip_name, t.depart_date, l.name_ar AS lead_name, l.phone AS lead_phone
     FROM bookings b JOIN trips t ON t.id = b.trip_id JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1
     WHERE b.number LIKE ? OR EXISTS (SELECT 1 FROM pilgrims p WHERE p.booking_id = b.id
           AND (p.name_ar LIKE ? OR p.name_en LIKE ? OR p.phone LIKE ? OR p.passport_no LIKE ? OR p.qid LIKE ?))
     ORDER BY t.depart_date DESC, b.created_at DESC, b.number DESC LIMIT 50`, like, like, like, like, like, like)
}

export async function getBookingDetail(db: Db, bookingId: string): Promise<{ booking: BookingRow & { trip_id: string }; pilgrims: PilgrimRow[]; payments: PaymentRow[]; placement: { room_no: string | null; bus_no: string | null }; paid: number; remaining: number | null } | null> {
  const booking = await db.first<BookingRow & { trip_id: string }>(
    `SELECT ${BOOKING_COLUMNS}, b.trip_id, l.name_ar AS lead_name, l.phone AS lead_phone
     FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 WHERE b.id = ?`,
    bookingId,
  )
  if (!booking) return null
  const pilgrims = await db.all<PilgrimRow>('SELECT * FROM pilgrims WHERE booking_id = ? ORDER BY is_lead DESC, created_at, name_ar', bookingId)
  const payments = await db.all<PaymentRow>(
    `SELECT p.id, p.amount, p.method, p.note, p.decided_at, s.name AS staff_name FROM payments p LEFT JOIN staff s ON s.id = p.decided_by
     WHERE p.booking_id = ? AND p.status = 'confirmed' ORDER BY p.decided_at`, bookingId)
  const placement = (await db.first<{ room_no: string | null; bus_no: string | null }>('SELECT room_no, bus_no FROM bookings WHERE id = ?', bookingId))!
  return { booking, pilgrims, payments, placement, paid: booking.paid, remaining: booking.amount === null ? null : Math.max(0, booking.amount - booking.net) }
}

async function why(db: Db, bookingId: string): Promise<ActionResult> {
  return (await db.first('SELECT 1 AS one FROM bookings WHERE id = ?', bookingId)) ? { ok: false, error: 'not_open' } : { ok: false, error: 'not_found' }
}

/**
 * Records money received: a deposit or the rest. Any payment secures the seat (the hold no longer expires);
 * the payment that completes the amount marks the booking paid.
 */
export async function recordPayment(
  db: Db, bookingId: string, amount: number, method: 'fawran' | 'cash', staffId: string, now: Date, note?: string,
): Promise<ActionResult> {
  const booking = await db.first<{ amount: number | null; status: BookingStatus; net: number; lead_name: string | null }>(
    `SELECT b.amount, b.status, ${NET_SQL} AS net, (SELECT name_ar FROM pilgrims WHERE booking_id = b.id AND is_lead = 1) AS lead_name
     FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (!PAYABLE.includes(booking.status)) return { ok: false, error: 'not_open' }
  if (booking.amount === null) return { ok: false, error: 'no_amount' }
  if (booking.status === 'paid' && booking.amount - booking.net <= 0) return { ok: false, error: 'not_open' }
  // What is owed is the value less what the campaign holds: a refund alone makes money owed again.
  const remaining = booking.amount - booking.net
  if (!Number.isInteger(amount) || amount <= 0 || amount > remaining || (method !== 'fawran' && method !== 'cash')) return { ok: false, error: 'invalid' }
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${PAYABLE_SQL})`
  const reason = note?.trim() || null
  const payment: SqlStatement = {
    sql: `INSERT INTO payments (id, booking_id, amount, method, status, decided_by, decided_at, note)
          SELECT ?, ?, ?, ?, 'confirmed', ?, ?, ? WHERE ${open}`,
    params: [crypto.randomUUID(), bookingId, amount, method, staffId, now.toISOString(), reason, bookingId],
  }
  const log = audit(staffId, 'booking.payment', bookingId, { amount, method, left: remaining - amount, note: reason ?? undefined }, open)
  log.params.push(bookingId)
  const update: SqlStatement = {
    sql: `UPDATE bookings SET status = CASE WHEN ? THEN 'paid' ELSE status END, hold_until = NULL WHERE id = ? AND status IN ${PAYABLE_SQL}`,
    params: [amount === remaining ? 1 : 0, bookingId],
  }
  const notice = notifyStatement('payment.recorded', bookingId, `دفعة ${formatMoney(amount)} ر.ق · ${booking.lead_name ?? ''}`.trim(), { sql: open, params: [bookingId] })
  const results = await db.batch([payment, log, notice, update])
  return results[3].changes === 1 ? { ok: true } : why(db, bookingId)
}

/** Confirms that everything still owed on the booking was received, by the method the pilgrim chose. */
export async function markPaid(db: Db, bookingId: string, staffId: string, now: Date, note?: string): Promise<ActionResult> {
  const booking = await db.first<{ amount: number | null; status: BookingStatus; pay_method: 'fawran' | 'cash'; net: number }>(
    `SELECT b.amount, b.status, b.pay_method, ${NET_SQL} AS net FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (!PAYABLE.includes(booking.status)) return { ok: false, error: 'not_open' }
  if (booking.amount === null) return { ok: false, error: 'no_amount' }
  return recordPayment(db, bookingId, booking.amount - booking.net, booking.pay_method, staffId, now, note)
}

/** Sets what a booking costs: the agreed visa price, or a group discount. A reason is required. */
export async function setBookingAmount(db: Db, bookingId: string, amount: number, staffId: string, note: string): Promise<ActionResult> {
  const reason = (note ?? '').trim()
  if (!reason || !Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return { ok: false, error: 'invalid' }
  const booking = await db.first<{ amount: number | null; status: BookingStatus; net: number }>(`SELECT b.amount, b.status, ${NET_SQL} AS net FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  // A settled booking keeps its value; after a refund it is open again. Settlements on a paid booking go with the refund.
  if (booking.status !== 'pending' && booking.status !== 'review') return { ok: false, error: 'not_open' }
  if (amount < booking.net) return { ok: false, error: 'invalid' }
  // Nothing left to pay, including a booking the office makes free, is settled; something owed again reopens it.
  const settled = amount === booking.net
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${OPEN})`
  const log = audit(staffId, 'booking.amount', bookingId, { from: booking.amount, to: amount, note: reason }, open)
  log.params.push(bookingId)
  // The change is kept as an adjustment, so the original value stays readable.
  const delta = booking.amount == null ? 0 : amount - booking.amount
  const adjust: SqlStatement[] = delta === 0 ? [] : [{
    sql: `INSERT INTO booking_adjustments (id, booking_id, amount, kind, reason, staff_id) SELECT ?, ?, ?, 'price', ?, ? WHERE ${open}`,
    params: [crypto.randomUUID(), bookingId, delta, reason, staffId, bookingId],
  }]
  const update: SqlStatement = {
    sql: `UPDATE bookings SET amount = ?, status = CASE WHEN ? THEN 'paid' ELSE status END WHERE id = ? AND status IN ${OPEN}`,
    params: [amount, settled ? 1 : 0, bookingId],
  }
  const results = await db.batch([log, ...adjust, update])
  return results[results.length - 1].changes === 1 ? { ok: true } : why(db, bookingId)
}

/** The office assigns the room. The price does not change: the trip price covers either room. */
export async function setBookingRoom(db: Db, bookingId: string, roomType: RoomType, staffId: string): Promise<ActionResult> {
  const booking = await db.first<{ trip_id: string; service: Service; room_type: RoomType | null }>('SELECT trip_id, service, room_type FROM bookings WHERE id = ?', bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  const offered = await db.first('SELECT 1 AS one FROM trip_prices WHERE trip_id = ? AND room_type = ?', booking.trip_id, roomType)
  if (booking.service === 'visa_only' || !offered) return { ok: false, error: 'invalid' }
  const live = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${SEAT_HOLDING})`
  const log = audit(staffId, 'booking.room', bookingId, { from: booking.room_type, to: roomType }, live)
  log.params.push(bookingId)
  const update: SqlStatement = { sql: `UPDATE bookings SET room_type = ? WHERE id = ? AND status IN ${SEAT_HOLDING}`, params: [roomType, bookingId] }
  const results = await db.batch([log, update])
  return results[1].changes === 1 ? { ok: true } : why(db, bookingId)
}

export async function cancelBooking(db: Db, bookingId: string, staffId: string, note: string): Promise<ActionResult> {
  const reason = (note ?? '').trim()
  if (!reason) return { ok: false, error: 'invalid' }
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${OPEN})`
  const log = audit(staffId, 'booking.cancelled', bookingId, { note: reason }, open)
  log.params.push(bookingId)
  const lead = await db.first<{ name_ar: string }>('SELECT name_ar FROM pilgrims WHERE booking_id = ? AND is_lead = 1', bookingId)
  const notice = notifyStatement('booking.cancelled', bookingId, `حجز ملغى: ${lead?.name_ar ?? ''} · ${reason.slice(0, 120)}`, { sql: open, params: [bookingId] })
  const update: SqlStatement = { sql: `UPDATE bookings SET status = 'cancelled', hold_until = NULL WHERE id = ? AND status IN ${OPEN}`, params: [bookingId] }
  // Its open «تُهت؟» alerts close with it, so they do not linger on the staff's list.
  const closeLost: SqlStatement = { sql: `UPDATE lost_alerts SET resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), resolved_by = ?, note = 'أُلغي الحجز'
                                         WHERE booking_id = ? AND resolved_at IS NULL AND EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status = 'cancelled')`, params: [staffId, bookingId, bookingId] }
  const results = await db.batch([log, notice, update, closeLost])
  return results[2].changes === 1 ? { ok: true } : why(db, bookingId)
}

export interface TripStats { seats: number; bookings: number; people: number; paid: number; waiting: number; collected: number; due: number }

export async function tripStats(db: Db, tripId: string): Promise<TripStats> {
  const row = await db.first<TripStats>(
    `SELECT COALESCE(SUM(seats), 0) AS seats, COUNT(*) AS bookings, COALESCE(SUM(people_count), 0) AS people,
            COALESCE(SUM(status = 'paid'), 0) AS paid, COALESCE(SUM(status IN ${OPEN}), 0) AS waiting,
            COALESCE(SUM(${PAID} - (SELECT COALESCE(SUM(amount), 0) FROM refunds WHERE booking_id = b.id)), 0) AS collected,
            COALESCE(SUM(CASE WHEN status IN ${OPEN} AND amount IS NOT NULL THEN amount - ${NET_SQL} END), 0) AS due
     FROM bookings b WHERE trip_id = ? AND status IN ${SEAT_HOLDING}`,
    tripId,
  )
  return row!
}

/** How long an unpaid booking keeps its seat on this trip. Applies to bookings made from now on. */
export async function setTripHoldHours(db: Db, tripId: string, hours: number | null, staffId: string): Promise<ActionResult> {
  if (hours !== null && (!Number.isInteger(hours) || hours < 1 || hours > 720)) return { ok: false, error: 'invalid' }
  const { changes } = await db.run('UPDATE trips SET hold_hours = ? WHERE id = ?', hours, tripId)
  if (changes !== 1) return { ok: false, error: 'not_found' }
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'trip.hold_hours', 'trip', ?, ?)`,
    crypto.randomUUID(), staffId, tripId, JSON.stringify({ hours }))
  return { ok: true }
}

const STATUS_AR: Record<BookingStatus, string> = { pending: 'بانتظار الدفع', review: 'إيصال للمراجعة', paid: 'مدفوع', expired: 'انتهت المهلة', cancelled: 'ملغي' }
const SERVICE_AR: Record<Service, string> = { trip: 'رحلة بدون تأشيرة', trip_visa: 'رحلة شاملة التأشيرة', visa_only: 'تأشيرة فقط' }
const ROOM_AR: Record<RoomType, string> = { double: 'ثنائية', triple: 'ثلاثية', quad: 'رباعية', quint: 'خماسية' }
export const statusLabel = (s: BookingStatus) => STATUS_AR[s]
export const serviceLabel = (s: Service) => SERVICE_AR[s]
export const roomLabel = (r: RoomType | null) => (r ? ROOM_AR[r] : '')

/** One row per pilgrim for the trip's spreadsheet, cancelled and expired bookings left out. */
/**
 * The trip roster as rows. The owner's copy carries money; booking staff get identity details for visa
 * work but no money; a supervisor gets what is needed on the road: names, phones, bus and seat.
 */
export async function exportRows(db: Db, tripId: string, role: Role = 'admin'): Promise<Record<string, string | number>[]> {
  const rows = await db.all<PilgrimRow & { number: string; service: Service; room_type: RoomType | null; status: BookingStatus; amount: number | null; pay_method: string; paid: number }>(
    `SELECT p.*, b.number, b.service, b.room_type, b.status, b.amount, b.pay_method, ${PAID} AS paid
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING} ORDER BY b.number, p.is_lead DESC, p.created_at`,
    tripId,
  )
  const identity = role !== 'supervisor'
  return rows.map((r) => ({
    'رقم الحجز': r.number, 'الخدمة': SERVICE_AR[r.service], 'الغرفة': roomLabel(r.room_type), 'حالة الحجز': STATUS_AR[r.status],
    'الصفة': r.is_lead ? 'صاحب الحجز' : r.relation ?? 'مرافق', 'الاسم بالعربية': r.name_ar, 'الاسم بالإنجليزية': r.name_en,
    'الجنسية': r.nationality, 'الجنس': genderLabel(r.gender),
    ...(identity ? {
      'تاريخ الميلاد': r.birth_date, 'الإقامة': r.resident ? 'مقيم' : 'زائر', 'رقم البطاقة': r.qid ?? '', 'رقم الجواز': r.passport_no,
      'انتهاء الجواز': r.passport_expiry, 'تنبيه الجواز': r.passport_warning ? 'أقل من 6 أشهر' : '',
    } : {}),
    'الجوال': r.phone ?? '', 'الطوارئ': [r.emergency_name, r.emergency_phone].filter(Boolean).join(' '),
    'يحتاج مساعدة': r.needs_assistance ? 'نعم' : '', 'مقعد': r.takes_seat ? 'نعم' : 'لا',
    'الحافلة': r.bus_no ?? '', 'المقعد': r.seat_no ?? '',
    // Amounts only in the owner's copy.
    ...(role === 'admin' ? {
      'سعر الفرد': r.price ?? '', 'إجمالي الحجز': r.is_lead ? r.amount ?? '' : '', 'المدفوع': r.is_lead ? r.paid : '',
      'المتبقي': r.is_lead && r.amount != null ? Math.max(0, r.amount - r.paid) : '', 'طريقة الدفع': r.pay_method === 'cash' ? 'نقدًا' : 'فورًا',
    } : {}),
  }))
}

/** CSV that Excel opens as Arabic text: UTF-8 with a byte-order mark, every cell quoted, formulas defused. */
export function toCsv(rows: Record<string, string | number>[]): string {
  if (!rows.length) return '﻿'
  const cell = (value: string | number) => {
    const text = String(value)
    const safe = /^[=+\-@\t\r]/.test(text) && typeof value !== 'number' ? `'${text}` : text
    return `"${safe.replace(/"/g, '""')}"`
  }
  const header = Object.keys(rows[0])
  return '﻿' + [header.map(cell).join(','), ...rows.map((r) => header.map((h) => cell(r[h] ?? '')).join(','))].join('\r\n')
}

const MAY_STAY_EMPTY = ['name_en', 'nationality', 'gender', 'birth_date', 'passport_no', 'passport_expiry', 'phone'] as const
const EDITABLE = ['name_ar', 'name_en', 'nationality', 'gender', 'birth_date', 'qid', 'passport_no', 'passport_expiry', 'phone', 'has_whatsapp',
  'emergency_name', 'emergency_phone', 'needs_assistance', 'relation', 'resident'] as const

/**
 * Staff correct a pilgrim's details. The same checks as registration apply. Prices are not recalculated:
 * if a corrected birth date changes what the person should pay, staff adjust the booking amount.
 */
export async function updatePilgrim(
  db: Db, pilgrimId: string, input: PersonInput, staffId: string, today: string,
): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'duplicate_passport' } | { ok: false; error: 'invalid'; fields: Record<string, string> }> {
  const current = await db.first<PilgrimRow & { booking_id: string; trip_id: string; depart_date: string }>(
    `SELECT p.*, b.trip_id, t.depart_date FROM pilgrims p JOIN bookings b ON b.id = p.booking_id JOIN trips t ON t.id = b.trip_id WHERE p.id = ?`, pilgrimId)
  if (!current) return { ok: false, error: 'not_found' }
  const person = cleanPerson(input)
  const fields = personErrors(person, !!current.is_lead, today)
  // An imported pilgrim may still lack some details: staff save what they know, and what was empty may stay empty.
  for (const key of MAY_STAY_EMPTY) if (!person[key] && !current[key]) delete fields[key]
  if (Object.keys(fields).length) return { ok: false, error: 'invalid', fields }
  const clash = person.passport_no && await db.first(
    `SELECT 1 AS one FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status NOT IN ('expired', 'cancelled') AND p.passport_no = ? AND p.id != ?`, current.trip_id, person.passport_no, pilgrimId)
  if (clash) return { ok: false, error: 'duplicate_passport' }

  const resident = !(person.resident === false || !person.qid)
  const next: Record<(typeof EDITABLE)[number], string | number | null> = {
    name_ar: person.name_ar, name_en: person.name_en, nationality: person.nationality, gender: person.gender, birth_date: person.birth_date,
    qid: resident ? person.qid ?? null : null, passport_no: person.passport_no, passport_expiry: person.passport_expiry, phone: person.phone ?? null,
    has_whatsapp: person.has_whatsapp === false ? 0 : 1, emergency_name: person.emergency_name ?? null, emergency_phone: person.emergency_phone ?? null,
    needs_assistance: person.needs_assistance ? 1 : 0, relation: current.is_lead ? null : person.relation ?? null, resident: resident ? 1 : 0,
  }
  const changed = EDITABLE.filter((key) => (current[key] ?? null) !== next[key])
  if (!changed.length) return { ok: true }
  await db.batch([
    {
      sql: `UPDATE pilgrims SET ${EDITABLE.map((k) => `${k} = ?`).join(', ')}, passport_warning = ? WHERE id = ?`,
      params: [...EDITABLE.map((k) => next[k]), !person.passport_expiry || passportOk(person.passport_expiry, current.depart_date) ? 0 : 1, pilgrimId],
    },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'pilgrim.updated', 'pilgrim', ?, ?)`,
      params: [crypto.randomUUID(), staffId, pilgrimId, JSON.stringify({ changed })] },
  ])
  return { ok: true }
}

/** A pilgrim lost the access code: make a new one. It is returned once for staff to pass on, and never stored in the log. */
/** Brings back a cancelled or expired booking, with a fresh payment deadline, if its seats are still free and none of its passports was booked again. */
export async function reopenBooking(db: Db, bookingId: string, staffId: string, now: Date): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'not_closed' | 'trip_full' | 'duplicate_passport' }> {
  const b = await db.first<{ status: BookingStatus; trip_id: string; seats: number; hold_hours: number | null; buses: number; seats_per_bus: number }>(
    'SELECT b.status, b.trip_id, b.seats, t.hold_hours, t.buses, t.seats_per_bus FROM bookings b JOIN trips t ON t.id = b.trip_id WHERE b.id = ?', bookingId)
  if (!b) return { ok: false, error: 'not_found' }
  if (b.status !== 'expired' && b.status !== 'cancelled') return { ok: false, error: 'not_closed' }
  const clash = await db.first(
    `SELECT 1 FROM pilgrims p JOIN bookings c ON c.id = p.booking_id
     WHERE c.trip_id = ? AND c.id != ? AND c.status NOT IN ('expired', 'cancelled')
       AND p.passport_no != '' AND p.passport_no IN (SELECT passport_no FROM pilgrims WHERE booking_id = ?)`, b.trip_id, bookingId, bookingId)
  if (clash) return { ok: false, error: 'duplicate_passport' }
  const hold = b.seats > 0 && b.hold_hours ? new Date(now.getTime() + b.hold_hours * 3600_000).toISOString() : null
  const reopened = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status = 'pending')`
  const money = await db.first<{ amount: number | null; adj: number }>(
    'SELECT amount, (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = ?) AS adj FROM bookings WHERE id = ?', bookingId, bookingId)
  const original = money?.amount == null ? null : money.amount - money.adj
  const live = `('pending', 'review', 'paid')`
  const results = await db.batch([
    { sql: `UPDATE bookings SET status = 'pending', hold_until = ? WHERE id = ? AND status IN ('expired', 'cancelled')
            AND (SELECT COALESCE(SUM(seats), 0) FROM bookings WHERE trip_id = ? AND status IN ${SEAT_HOLDING}) + ? <= (SELECT ${SEAT_TOTAL('t')} FROM trips t WHERE t.id = ?)`,
      params: [hold, bookingId, b.trip_id, b.seats, b.trip_id] },
    // While the booking was closed its coupon use and «ادعُ أهلك» credit stopped counting, and may have been taken by
    // another booking since. Back live, it keeps them only if they still fit: the coupon's use limit and once per
    // phone, and the inviter's credit (this booking now counts in both). What no longer fits comes off the booking.
    { sql: `DELETE FROM booking_adjustments WHERE id IN (
              SELECT a.id FROM booking_adjustments a JOIN coupons c ON c.id = a.coupon_id
               WHERE a.booking_id = ? AND a.kind = 'coupon' AND ${reopened}
                 AND ((c.max_uses IS NOT NULL AND (SELECT COUNT(*) FROM booking_adjustments u JOIN bookings ub ON ub.id = u.booking_id WHERE u.coupon_id = c.id AND ub.status IN ${live}) > c.max_uses)
                   OR (a.phone_key IS NOT NULL AND EXISTS (SELECT 1 FROM booking_adjustments u JOIN bookings ub ON ub.id = u.booking_id
                         WHERE u.coupon_id = c.id AND u.phone_key = a.phone_key AND u.booking_id != a.booking_id AND ub.status IN ${live}))))`,
      params: [bookingId, bookingId] },
    { sql: `DELETE FROM booking_adjustments WHERE id IN (
              SELECT a.id FROM booking_adjustments a WHERE a.booking_id = ? AND a.kind = 'referral' AND ${reopened}
                 AND (SELECT COALESCE(SUM(amount), 0) FROM referral_rewards WHERE referrer_key = a.phone_key)
                   < (SELECT COALESCE(-SUM(s.amount), 0) FROM booking_adjustments s JOIN bookings sb ON sb.id = s.booking_id
                       WHERE s.kind = 'referral' AND s.phone_key = a.phone_key AND sb.status IN ${live}))`,
      params: [bookingId, bookingId] },
    ...(original == null ? [] : [{ sql: `UPDATE bookings SET amount = ? + (SELECT COALESCE(SUM(amount), 0) FROM booking_adjustments WHERE booking_id = ?) WHERE id = ? AND status = 'pending'`,
      params: [original, bookingId, bookingId] }]),
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, 'booking.reopened', 'booking', ?, ? WHERE ${reopened}`,
      params: [crypto.randomUUID(), staffId, bookingId, JSON.stringify({ from: b.status }), bookingId] },
  ])
  return results[0].changes === 1 ? { ok: true } : { ok: false, error: 'trip_full' }
}

/** Notes that staff have opened a booking, so the list stops calling it new. Only the first opening counts. */
export async function markSeen(db: Db, bookingId: string, now: Date): Promise<void> {
  await db.run('UPDATE bookings SET seen_at = ? WHERE id = ? AND seen_at IS NULL', now.toISOString(), bookingId)
}

/** Lets a pilgrim who locked themselves out with wrong numbers straight back in. */
export async function unlockLogin(db: Db, bookingId: string, staffId: string): Promise<{ ok: true } | { ok: false; error: 'not_found' }> {
  const { changes } = await db.run('UPDATE bookings SET failed_logins = 0, locked_until = NULL WHERE id = ?', bookingId)
  if (changes !== 1) return { ok: false, error: 'not_found' }
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.login_unlocked', 'booking', ?, NULL)`, crypto.randomUUID(), staffId, bookingId)
  return { ok: true }
}

export async function resetAccessCode(db: Db, bookingId: string, staffId: string): Promise<{ ok: true; accessCode: string } | { ok: false; error: 'not_found' }> {
  const accessCode = newAccessCode()
  const { hash, salt } = await hashSecret(accessCode)
  const { changes } = await db.run('UPDATE bookings SET code_hash = ?, code_salt = ?, failed_logins = 0, locked_until = NULL WHERE id = ?', hash, salt, bookingId)
  if (changes !== 1) return { ok: false, error: 'not_found' }
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.code_reset', 'booking', ?, NULL)`, crypto.randomUUID(), staffId, bookingId)
  return { ok: true, accessCode }
}

/**
 * Signs every phone out of a booking: a lost phone, or someone who should no longer see it. A new access code makes
 * every pilgrim session on the booking stale (see sessionStamp), and the phones' push subscriptions go too, so trip
 * notices stop. The pilgrims sign in again with their ID and mobile number, which the access code does not affect.
 */
export async function signOutAllDevices(db: Db, bookingId: string, staffId: string): Promise<{ ok: true } | { ok: false; error: 'not_found' }> {
  const reset = await resetAccessCode(db, bookingId, staffId)
  if (!reset.ok) return reset
  await db.batch([
    { sql: 'DELETE FROM push_subscriptions WHERE booking_id = ? AND staff_id IS NULL', params: [bookingId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.signed_out', 'booking', ?, NULL)`, params: [crypto.randomUUID(), staffId, bookingId] },
  ])
  return { ok: true }
}

/** The room and bus numbers the office assigns. Free text up to 12 characters; empty clears it. */
export async function setBookingPlacement(db: Db, bookingId: string, input: { roomNo: string; busNo: string }, staffId: string): Promise<ActionResult> {
  const tidy = (value: string) => toAsciiDigits(value ?? '').trim() || null
  const roomNo = tidy(input.roomNo)
  const busNo = tidy(input.busNo)
  if ((roomNo?.length ?? 0) > 12 || (busNo?.length ?? 0) > 12) return { ok: false, error: 'invalid' }
  const { changes } = await db.run('UPDATE bookings SET room_no = ?, bus_no = ? WHERE id = ?', roomNo, busNo, bookingId)
  if (changes !== 1) return { ok: false, error: 'not_found' }
  await db.run(`INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.placement', 'booking', ?, ?)`,
    crypto.randomUUID(), staffId, bookingId, JSON.stringify({ roomNo, busNo }))
  return { ok: true }
}

export interface CardRow {
  pilgrim_id: string; booking_id: string; number: string; name_ar: string; name_en: string; nationality: string
  room_type: RoomType | null; room_no: string | null; bus_no: string | null; seat_no: number | null
  /** The uploaded personal photo, if any: a document id for /admin/documents/<id>. */
  photo_id: string | null
}

/** What is printed on each pilgrim's card. Names and placement only: no passport or ID numbers. */
export function cardRows(db: Db, scope: { tripId: string; bookingId?: string; busNo?: number }): Promise<CardRow[]> {
  const bus = scope.busNo ?? null
  return db.all<CardRow>(
    `SELECT p.id AS pilgrim_id, b.id AS booking_id, b.number, p.name_ar, p.name_en, p.nationality, b.room_type,
            COALESCE((SELECT r.label FROM rooms r WHERE r.id = p.room_id), b.room_no) AS room_no, COALESCE(CAST(p.bus_no AS TEXT), b.bus_no) AS bus_no, p.seat_no,
            (SELECT d.id FROM documents d WHERE d.pilgrim_id = p.id AND d.kind = 'photo') AS photo_id
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING} AND b.service != 'visa_only' AND (? IS NULL OR b.id = ?)
       AND (? IS NULL OR COALESCE(p.bus_no, CAST(b.bus_no AS INTEGER)) = CAST(? AS INTEGER))
     ORDER BY CASE WHEN ? IS NULL THEN 0 ELSE p.seat_no IS NULL END, CASE WHEN ? IS NULL THEN 0 ELSE p.seat_no END, b.number, p.is_lead DESC, p.created_at, p.rowid`,
    scope.tripId, scope.bookingId ?? null, scope.bookingId ?? null, bus, bus, bus, bus)
}

/** Cancels each picked booking that is still open, with one reason for all of them. */
export async function cancelMany(db: Db, ids: string[], staffId: string, note: string): Promise<{ cancelled: number; skipped: number }> {
  let cancelled = 0
  for (const id of ids) if ((await cancelBooking(db, id, staffId, note)).ok) cancelled++
  return { cancelled, skipped: ids.length - cancelled }
}

/**
 * Removes a booking entered by mistake, for good. Only one nobody paid on and nobody uploaded to, so no
 * money and no document is ever lost; the log keeps who removed what.
 */
export async function deleteBooking(db: Db, bookingId: string, staffId: string): Promise<{ ok: true } | { ok: false; error: 'not_found' | 'has_payments' | 'has_documents' | 'has_originals' }> {
  const b = await db.first<{ number: string; trip_id: string; people_count: number; name: string }>(
    `SELECT b.number, b.trip_id, b.people_count, l.name_ar AS name FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 WHERE b.id = ?`, bookingId)
  if (!b) return { ok: false, error: 'not_found' }
  if (await db.first('SELECT 1 AS one FROM payments WHERE booking_id = ?', bookingId)) return { ok: false, error: 'has_payments' }
  if (await db.first('SELECT 1 AS one FROM documents d JOIN pilgrims p ON p.id = d.pilgrim_id WHERE p.booking_id = ?', bookingId)) return { ok: false, error: 'has_documents' }
  if (await db.first('SELECT 1 AS one FROM originals o JOIN pilgrims p ON p.id = o.pilgrim_id WHERE p.booking_id = ?', bookingId)) return { ok: false, error: 'has_originals' }
  const mine = 'SELECT id FROM pilgrims WHERE booking_id = ?'
  await db.batch([
    { sql: `DELETE FROM boarding WHERE pilgrim_id IN (${mine})`, params: [bookingId] },
    { sql: `DELETE FROM visa_checks WHERE pilgrim_id IN (${mine})`, params: [bookingId] },
    { sql: `DELETE FROM pilgrim_visa_details WHERE pilgrim_id IN (${mine})`, params: [bookingId] },
    { sql: 'DELETE FROM notifications WHERE booking_id = ?', params: [bookingId] },
    { sql: 'DELETE FROM pilgrims WHERE booking_id = ?', params: [bookingId] },
    { sql: 'DELETE FROM bookings WHERE id = ?', params: [bookingId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'booking.deleted', 'trip', ?, ?)`,
      params: [crypto.randomUUID(), staffId, b.trip_id, JSON.stringify({ number: b.number, name: b.name, people: b.people_count })] },
  ])
  return { ok: true }
}
