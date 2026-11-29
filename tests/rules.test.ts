import { describe, expect, test } from 'vitest'
import {
  bookingNumber, capacity, holdUntil, normalizeDigits, passportOk, priceFor, seatsNeeded, toAsciiDigits,
  type Trip,
} from '@/lib/rules'

const trip: Trip = {
  id: 't1', depart_date: '2026-12-18', buses: 2, seats_per_bus: 49,
  price_no_visa: 575, price_with_visa: 1025,
}

describe('normalizeDigits', () => {
  test('converts Arabic-Indic digits and strips spaces and dashes', () => {
    expect(normalizeDigits(' ٢٨٤-٠١٢ ')).toBe('284012')
  })
  test('converts Persian digits', () => {
    expect(normalizeDigits('۱۲۳')).toBe('123')
  })
  test('keeps Latin letters of a passport number', () => {
    expect(normalizeDigits('A١٢٣ 456')).toBe('A123456')
  })
})

describe('toAsciiDigits', () => {
  test('converts digits but keeps the dashes of a date', () => {
    expect(toAsciiDigits('٢٠٣١-٠٣-٠١')).toBe('2031-03-01')
  })
})

describe('priceFor', () => {
  test('trip without visa is 575 per person', () => {
    expect(priceFor(trip, 'trip', 3)).toBe(1725)
  })
  test('trip with visa is 1025 per person', () => {
    expect(priceFor(trip, 'trip_visa', 2)).toBe(2050)
  })
  test('visa only has no fixed price', () => {
    expect(priceFor(trip, 'visa_only', 2)).toBeNull()
  })
})

describe('seats', () => {
  test('capacity is buses times seats per bus', () => {
    expect(capacity(trip)).toBe(98)
  })
  test('visa only takes no seats', () => {
    expect(seatsNeeded('visa_only', 4)).toBe(0)
  })
  test('a trip booking takes one seat per person', () => {
    expect(seatsNeeded('trip', 4)).toBe(4)
  })
})

describe('passportOk', () => {
  test('exactly six months after departure is valid', () => {
    expect(passportOk('2027-06-18', '2026-12-18')).toBe(true)
  })
  test('one day short of six months is not valid', () => {
    expect(passportOk('2027-06-17', '2026-12-18')).toBe(false)
  })
  test('end-of-month departure clamps to the last day of the target month', () => {
    expect(passportOk('2027-02-28', '2026-08-31')).toBe(true)
    expect(passportOk('2027-02-27', '2026-08-31')).toBe(false)
  })
})

describe('bookingNumber', () => {
  test('trip services use the SH prefix with the departure month and day', () => {
    expect(bookingNumber('trip_visa', '2026-12-18', 47)).toBe('SH-1218-047')
  })
  test('visa only uses the VS prefix', () => {
    expect(bookingNumber('visa_only', '2026-12-18', 6)).toBe('VS-1218-006')
  })
})

describe('holdUntil', () => {
  test('is 48 hours after now in UTC', () => {
    expect(holdUntil(new Date('2026-12-01T10:00:00Z'))).toBe('2026-12-03T10:00:00.000Z')
  })
})
