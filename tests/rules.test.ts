import { describe, expect, test } from 'vitest'
import {
  bookingNumber, capacity, holdUntil, normalizeDigits, passportOk, quote, ageOn, toAsciiDigits,
  type PriceTable, type Trip,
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

describe('seats', () => {
  test('capacity is buses times seats per bus', () => {
    expect(capacity(trip)).toBe(98)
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

const table: PriceTable = {
  rooms: [
    { room_type: 'quad', price_no_visa: 575, price_with_visa: 1025 },
    { room_type: 'triple', price_no_visa: 650, price_with_visa: 1100 },
  ],
  childBands: [
    { under_age: 12, price_no_visa: 400, price_with_visa: 850, takes_seat: 1 },
    { under_age: 2, price_no_visa: 0, price_with_visa: 300, takes_seat: 0 },
  ],
}
const DEPART = '2026-12-18'
const ADULT = '1980-05-01'

describe('ageOn', () => {
  test('counts full years only', () => {
    expect(ageOn('2024-12-19', DEPART)).toBe(1)
    expect(ageOn('2024-12-18', DEPART)).toBe(2)
  })
})

describe('quote', () => {
  test('adults pay the price of the room they chose', () => {
    expect(quote(table, 'trip', 'triple', [ADULT, ADULT], DEPART)).toMatchObject({ total: 1300, seats: 2 })
  })
  test('a child pays the price of the narrowest age band, whatever the room', () => {
    const q = quote(table, 'trip_visa', 'quad', [ADULT, '2018-06-01', '2025-11-01'], DEPART)
    expect(q).toEqual({
      total: 2175, seats: 2,
      people: [{ price: 1025, takesSeat: true }, { price: 850, takesSeat: true }, { price: 300, takesSeat: false }],
    })
  })
  test('a child who reaches the band limit on departure day pays as an adult', () => {
    expect(quote(table, 'trip', 'quad', ['2014-12-18'], DEPART)?.total).toBe(575)
    expect(quote(table, 'trip', 'quad', ['2014-12-19'], DEPART)?.total).toBe(400)
  })
  test('with no age bands a child pays the room price', () => {
    expect(quote({ ...table, childBands: [] }, 'trip', 'quad', ['2020-01-01'], DEPART)).toMatchObject({ total: 575, seats: 1 })
  })
  test('a room the trip does not offer has no quote', () => {
    expect(quote(table, 'trip', 'double', [ADULT], DEPART)).toBeNull()
  })
  test('with no room chosen the price is the cheapest room for that service', () => {
    expect(quote(table, 'trip', undefined, [ADULT, ADULT], DEPART)).toMatchObject({ total: 1150, seats: 2 })
    expect(quote(table, 'trip_visa', undefined, [ADULT], DEPART)?.total).toBe(1025)
    expect(quote({ rooms: [], childBands: [] }, 'trip', undefined, [ADULT], DEPART)).toBeNull()
  })
  test('visa only has no price and takes no seats', () => {
    expect(quote(table, 'visa_only', undefined, [ADULT, ADULT], DEPART)).toMatchObject({ total: null, seats: 0 })
  })
})

describe('holdUntil with a trip deadline', () => {
  const now = new Date('2026-12-01T10:00:00Z')
  test('uses the number of hours the trip sets', () => {
    expect(holdUntil(now, 24)).toBe('2026-12-02T10:00:00.000Z')
  })
  test('a trip with no deadline gives none', () => {
    expect(holdUntil(now, null)).toBeNull()
  })
})
