import type { Db, SqlStatement } from './db'
import type { RoomType, Service } from './rules'
import { SEAT_HOLDING } from './trips'

export type BookingStatus = 'pending' | 'review' | 'paid' | 'expired' | 'cancelled'

export interface BookingRow {
  id: string; number: string; service: Service; room_type: RoomType | null; people_count: number; seats: number
  amount: number | null; pay_method: 'fawran' | 'cash'; status: BookingStatus; hold_until: string | null; created_at: string
  lead_name: string; lead_phone: string | null
  /** Confirmed payments so far. */
  paid: number
}

export interface PaymentRow { id: string; amount: number; method: 'fawran' | 'cash'; note: string | null; decided_at: string; staff_name: string | null }

export interface PilgrimRow {
  id: string; is_lead: number; relation: string | null; name_ar: string; name_en: string; nationality: string; gender: 'male' | 'female'
  birth_date: string; qid: string | null; resident: number; passport_no: string; passport_expiry: string; passport_warning: number
  phone: string | null; has_whatsapp: number; emergency_name: string | null; emergency_phone: string | null
  needs_assistance: number; price: number | null; takes_seat: number
}

export type ActionResult = { ok: true } | { ok: false; error: 'not_found' | 'not_open' | 'no_amount' | 'invalid' }

const OPEN = `('pending', 'review')`
const PAID = `(SELECT COALESCE(SUM(amount), 0) FROM payments WHERE booking_id = b.id AND status = 'confirmed')`
const BOOKING_COLUMNS = `b.id, b.number, b.service, b.room_type, b.people_count, b.seats, b.amount, b.pay_method, b.status, b.hold_until, b.created_at, ${PAID} AS paid`

const audit = (staffId: string, action: string, bookingId: string, detail: unknown, guard: string): SqlStatement => ({
  sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) SELECT ?, ?, ?, 'booking', ?, ? WHERE ${guard}`,
  params: [crypto.randomUUID(), staffId, action, bookingId, detail === null ? null : JSON.stringify(detail)],
})

export function listBookings(db: Db, tripId: string, filter: { q?: string; status?: BookingStatus } = {}): Promise<BookingRow[]> {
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
     WHERE ${where.join(' AND ')} ORDER BY b.created_at DESC, b.number DESC`,
    ...params,
  )
}

export async function getBookingDetail(db: Db, bookingId: string): Promise<{ booking: BookingRow & { trip_id: string }; pilgrims: PilgrimRow[]; payments: PaymentRow[]; paid: number; remaining: number | null } | null> {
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
  return { booking, pilgrims, payments, paid: booking.paid, remaining: booking.amount === null ? null : Math.max(0, booking.amount - booking.paid) }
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
  const booking = await db.first<{ amount: number | null; status: BookingStatus; paid: number }>(`SELECT b.amount, b.status, ${PAID} AS paid FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (booking.status !== 'pending' && booking.status !== 'review') return { ok: false, error: 'not_open' }
  if (booking.amount === null) return { ok: false, error: 'no_amount' }
  const remaining = booking.amount - booking.paid
  if (!Number.isInteger(amount) || amount <= 0 || amount > remaining || (method !== 'fawran' && method !== 'cash')) return { ok: false, error: 'invalid' }
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${OPEN})`
  const reason = note?.trim() || null
  const payment: SqlStatement = {
    sql: `INSERT INTO payments (id, booking_id, amount, method, status, decided_by, decided_at, note)
          SELECT ?, ?, ?, ?, 'confirmed', ?, ?, ? WHERE ${open}`,
    params: [crypto.randomUUID(), bookingId, amount, method, staffId, now.toISOString(), reason, bookingId],
  }
  const log = audit(staffId, 'booking.payment', bookingId, { amount, method, left: remaining - amount, note: reason ?? undefined }, open)
  log.params.push(bookingId)
  const update: SqlStatement = {
    sql: `UPDATE bookings SET status = CASE WHEN ? THEN 'paid' ELSE status END, hold_until = NULL WHERE id = ? AND status IN ${OPEN}`,
    params: [amount === remaining ? 1 : 0, bookingId],
  }
  const results = await db.batch([payment, log, update])
  return results[2].changes === 1 ? { ok: true } : why(db, bookingId)
}

/** Confirms that everything still owed on the booking was received, by the method the pilgrim chose. */
export async function markPaid(db: Db, bookingId: string, staffId: string, now: Date, note?: string): Promise<ActionResult> {
  const booking = await db.first<{ amount: number | null; status: BookingStatus; pay_method: 'fawran' | 'cash'; paid: number }>(
    `SELECT b.amount, b.status, b.pay_method, ${PAID} AS paid FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (booking.status !== 'pending' && booking.status !== 'review') return { ok: false, error: 'not_open' }
  if (booking.amount === null) return { ok: false, error: 'no_amount' }
  return recordPayment(db, bookingId, booking.amount - booking.paid, booking.pay_method, staffId, now, note)
}

/** Sets what a booking costs: the agreed visa price, or a group discount. A reason is required. */
export async function setBookingAmount(db: Db, bookingId: string, amount: number, staffId: string, note: string): Promise<ActionResult> {
  const reason = (note ?? '').trim()
  if (!reason || !Number.isInteger(amount) || amount < 0 || amount > 1_000_000) return { ok: false, error: 'invalid' }
  const booking = await db.first<{ amount: number | null; status: BookingStatus; paid: number }>(`SELECT b.amount, b.status, ${PAID} AS paid FROM bookings b WHERE b.id = ?`, bookingId)
  if (!booking) return { ok: false, error: 'not_found' }
  if (booking.status !== 'pending' && booking.status !== 'review') return { ok: false, error: 'not_open' }
  if (amount < booking.paid) return { ok: false, error: 'invalid' }
  const settled = booking.paid > 0 && amount === booking.paid
  const open = `EXISTS (SELECT 1 FROM bookings WHERE id = ? AND status IN ${OPEN})`
  const log = audit(staffId, 'booking.amount', bookingId, { from: booking.amount, to: amount, note: reason }, open)
  log.params.push(bookingId)
  const update: SqlStatement = {
    sql: `UPDATE bookings SET amount = ?, status = CASE WHEN ? THEN 'paid' ELSE status END WHERE id = ? AND status IN ${OPEN}`,
    params: [amount, settled ? 1 : 0, bookingId],
  }
  const results = await db.batch([log, update])
  return results[1].changes === 1 ? { ok: true } : why(db, bookingId)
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
  const update: SqlStatement = { sql: `UPDATE bookings SET status = 'cancelled', hold_until = NULL WHERE id = ? AND status IN ${OPEN}`, params: [bookingId] }
  const results = await db.batch([log, update])
  return results[1].changes === 1 ? { ok: true } : why(db, bookingId)
}

export interface TripStats { seats: number; bookings: number; people: number; paid: number; waiting: number; collected: number; due: number }

export async function tripStats(db: Db, tripId: string): Promise<TripStats> {
  const row = await db.first<TripStats>(
    `SELECT COALESCE(SUM(seats), 0) AS seats, COUNT(*) AS bookings, COALESCE(SUM(people_count), 0) AS people,
            COALESCE(SUM(status = 'paid'), 0) AS paid, COALESCE(SUM(status IN ${OPEN}), 0) AS waiting,
            COALESCE(SUM(${PAID}), 0) AS collected,
            COALESCE(SUM(CASE WHEN status IN ${OPEN} AND amount IS NOT NULL THEN amount - ${PAID} END), 0) AS due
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
export async function exportRows(db: Db, tripId: string): Promise<Record<string, string | number>[]> {
  const rows = await db.all<PilgrimRow & { number: string; service: Service; room_type: RoomType | null; status: BookingStatus; amount: number | null; pay_method: string; paid: number }>(
    `SELECT p.*, b.number, b.service, b.room_type, b.status, b.amount, b.pay_method, ${PAID} AS paid
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     WHERE b.trip_id = ? AND b.status IN ${SEAT_HOLDING} ORDER BY b.number, p.is_lead DESC, p.created_at`,
    tripId,
  )
  return rows.map((r) => ({
    'رقم الحجز': r.number, 'الخدمة': SERVICE_AR[r.service], 'الغرفة': roomLabel(r.room_type), 'حالة الحجز': STATUS_AR[r.status],
    'الصفة': r.is_lead ? 'صاحب الحجز' : r.relation ?? 'مرافق', 'الاسم بالعربية': r.name_ar, 'الاسم بالإنجليزية': r.name_en,
    'الجنسية': r.nationality, 'الجنس': r.gender === 'male' ? 'ذكر' : 'أنثى', 'تاريخ الميلاد': r.birth_date,
    'الإقامة': r.resident ? 'مقيم' : 'زائر', 'رقم البطاقة': r.qid ?? '', 'رقم الجواز': r.passport_no, 'انتهاء الجواز': r.passport_expiry,
    'تنبيه الجواز': r.passport_warning ? 'أقل من 6 أشهر' : '', 'الجوال': r.phone ?? '', 'الطوارئ': [r.emergency_name, r.emergency_phone].filter(Boolean).join(' '),
    'يحتاج مساعدة': r.needs_assistance ? 'نعم' : '', 'مقعد': r.takes_seat ? 'نعم' : 'لا', 'سعر الفرد': r.price ?? '',
    'إجمالي الحجز': r.is_lead ? r.amount ?? '' : '', 'المدفوع': r.is_lead ? r.paid : '', 'المتبقي': r.is_lead && r.amount != null ? Math.max(0, r.amount - r.paid) : '', 'طريقة الدفع': r.pay_method === 'cash' ? 'نقدًا' : 'فورًا',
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
