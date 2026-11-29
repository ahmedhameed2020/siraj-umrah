import { describe, expect, test } from 'vitest'
import { dateRange, dayLabel, dayMonth, groupIban, daysWord, money, roomsLabel, tripDays } from '@/lib/format'

describe('dayLabel', () => {
  test('names the weekday and month in Arabic', () => {
    expect(dayLabel('2026-12-18')).toBe('الجمعة 18 ديسمبر')
    expect(dayLabel('2026-12-28')).toBe('الاثنين 28 ديسمبر')
  })
})

describe('dayMonth', () => {
  test('is the day and month without the weekday', () => {
    expect(dayMonth('2026-12-18')).toBe('18 ديسمبر')
  })
})

describe('dateRange', () => {
  test('shares the month and year when both dates are in the same month', () => {
    expect(dateRange('2026-12-18', '2026-12-28')).toBe('18 – 28 ديسمبر 2026')
  })
  test('spells both ends when the trip crosses a month', () => {
    expect(dateRange('2026-12-28', '2027-01-03')).toBe('28 ديسمبر 2026 – 3 يناير 2027')
  })
})

describe('tripDays and daysWord', () => {
  test('18 to 28 December is ten days', () => {
    expect(tripDays('2026-12-18', '2026-12-28')).toBe(10)
    expect(daysWord(10)).toBe('عشرة أيام')
  })
  test('more than ten days is written with digits', () => {
    expect(daysWord(14)).toBe('14 يومًا')
  })
})

describe('money', () => {
  test('groups thousands with a comma', () => {
    expect(money(575)).toBe('575')
    expect(money(1025)).toBe('1,025')
  })
})

describe('roomsLabel', () => {
  test('lists the rooms a trip offers, largest sharing last', () => {
    expect(roomsLabel(['quint', 'quad'])).toBe('غرف رباعية وخماسية')
    expect(roomsLabel(['quad'])).toBe('غرف رباعية')
    expect(roomsLabel(['double', 'triple', 'quad'])).toBe('غرف ثنائية وثلاثية ورباعية')
  })
})

describe('groupIban', () => {
  test('splits an IBAN into groups of four for reading', () => {
    expect(groupIban('QA76QIIB000000001112199008001')).toBe('QA76 QIIB 0000 0000 1112 1990 0800 1')
  })
})
