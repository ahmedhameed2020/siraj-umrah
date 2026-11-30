export type Service = 'trip' | 'trip_visa' | 'visa_only'

export interface Trip {
  id: string
  depart_date: string
  buses: number
  seats_per_bus: number
  /** All seats on the trip's buses, when a bus has its own size; else every bus has `seats_per_bus`. */
  seat_total?: number
  price_no_visa: number
  price_with_visa: number
}

const ARABIC_INDIC_ZERO = 0x0660
const PERSIAN_ZERO = 0x06f0

/** Arabic-Indic and Persian digits become ASCII; everything else is kept. */
export function toAsciiDigits(s: string): string {
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0)!
    if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) out += String(code - ARABIC_INDIC_ZERO)
    else if (code >= PERSIAN_ZERO && code <= PERSIAN_ZERO + 9) out += String(code - PERSIAN_ZERO)
    else out += ch
  }
  return out
}

/** For identifiers: digits become ASCII, spaces and dashes are removed. */
export function normalizeDigits(s: string): string {
  return toAsciiDigits(s).replace(/[\s-]/g, '')
}

export type RoomType = 'double' | 'triple' | 'quad' | 'quint'
export const ROOM_TYPES: RoomType[] = ['double', 'triple', 'quad', 'quint']

export interface RoomPrice { room_type: RoomType; price_no_visa: number; price_with_visa: number }
/** A child younger than under_age (full years on departure day) pays this band's price. */
export interface ChildBand { under_age: number; price_no_visa: number; price_with_visa: number; takes_seat: number }
export interface PriceTable { rooms: RoomPrice[]; childBands: ChildBand[] }

export interface Quote {
  /** Total in QAR, or null when the price is set by staff ("visa only"). */
  total: number | null
  seats: number
  people: { price: number | null; takesSeat: boolean }[]
}

/** Age in full years on a given date; both dates are YYYY-MM-DD. */
export function ageOn(birthDate: string, onDate: string): number {
  const years = Number(onDate.slice(0, 4)) - Number(birthDate.slice(0, 4))
  return onDate.slice(5) < birthDate.slice(5) ? years - 1 : years
}

/**
 * Prices every person on a booking. With no room chosen (the office assigns it later) the price is the
 * cheapest room for the service. Null when the trip does not offer the room, or has no prices at all.
 */
export function quote(
  table: PriceTable, service: Service, roomType: RoomType | undefined, birthDates: string[], departDate: string,
): Quote | null {
  if (service === 'visa_only') {
    return { total: null, seats: 0, people: birthDates.map(() => ({ price: null, takesSeat: false })) }
  }
  const pick = (p: { price_no_visa: number; price_with_visa: number }) => (service === 'trip_visa' ? p.price_with_visa : p.price_no_visa)
  const room = roomType
    ? table.rooms.find((r) => r.room_type === roomType)
    : [...table.rooms].sort((x, y) => pick(x) - pick(y))[0]
  if (!room) return null
  const bands = [...table.childBands].sort((x, y) => x.under_age - y.under_age)
  const people = birthDates.map((birth) => {
    const band = bands.find((b) => ageOn(birth, departDate) < b.under_age)
    return band ? { price: pick(band), takesSeat: band.takes_seat !== 0 } : { price: pick(room), takesSeat: true }
  })
  return {
    total: people.reduce((sum, p) => sum + p.price, 0),
    seats: people.filter((p) => p.takesSeat).length,
    people,
  }
}

export function capacity(trip: Trip): number {
  return trip.seat_total ?? trip.buses * trip.seats_per_bus
}

/** A passport must stay valid for six months from the departure date. */
export function passportOk(expiry: string, departDate: string): boolean {
  const [y, m, d] = departDate.split('-').map(Number)
  const targetMonth = m - 1 + 6
  const lastDay = new Date(Date.UTC(y, targetMonth + 1, 0)).getUTCDate()
  const limit = new Date(Date.UTC(y, targetMonth, Math.min(d, lastDay)))
  return expiry >= limit.toISOString().slice(0, 10)
}

export function bookingNumber(service: Service, departDate: string, seq: number): string {
  const prefix = service === 'visa_only' ? 'VS' : 'SH'
  const [, month, day] = departDate.split('-')
  return `${prefix}-${month}${day}-${String(seq).padStart(3, '0')}`
}

export const DEFAULT_HOLD_HOURS = 48

/** When an unpaid booking stops holding its seat. Null when the trip sets no payment deadline. */
export function holdUntil(now: Date, hours: number | null = DEFAULT_HOLD_HOURS): string | null {
  return hours ? new Date(now.getTime() + hours * 3600_000).toISOString() : null
}
