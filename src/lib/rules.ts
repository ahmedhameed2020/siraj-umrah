export type Service = 'trip' | 'trip_visa' | 'visa_only'

export interface Trip {
  id: string
  depart_date: string
  buses: number
  seats_per_bus: number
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

/** Total in QAR, or null when the price is set by staff ("visa only"). */
export function priceFor(trip: Trip, service: Service, people: number): number | null {
  if (service === 'visa_only') return null
  const each = service === 'trip_visa' ? trip.price_with_visa : trip.price_no_visa
  return each * people
}

export function capacity(trip: Trip): number {
  return trip.buses * trip.seats_per_bus
}

export function seatsNeeded(service: Service, people: number): number {
  return service === 'visa_only' ? 0 : people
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

const HOLD_HOURS = 48

export function holdUntil(now: Date): string {
  return new Date(now.getTime() + HOLD_HOURS * 3600_000).toISOString()
}
