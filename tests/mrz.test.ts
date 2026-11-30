import { describe, expect, test } from 'vitest'
import { checkDigit, parseMrz } from '@/lib/mrz'

// The ICAO 9303 specimen passport, plus an Egyptian one built with valid check digits.
const ICAO = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<\nL898902C36UTO7408122F1204159ZE184226B<<<<<10'
const EGY = 'P<EGYMOHAMED<<AHMED<ABDELHAMID<<<<<<<<<<<<<<\nA123456784EGY8503079M3011205<<<<<<<<<<<<<<02'

describe('checkDigit', () => {
  test('weights 7-3-1 and counts < as zero', () => {
    expect(checkDigit('L898902C3')).toBe(6)
    expect(checkDigit('740812')).toBe(2)
    expect(checkDigit('120415')).toBe(9)
    expect(checkDigit('<<<<')).toBe(0)
  })
})

describe('parseMrz', () => {
  test('reads every field of a clean passport', () => {
    const r = parseMrz(EGY, '2026-11-30')!
    expect(r.passport_no).toBe('A12345678')
    expect(r.name_en).toBe('AHMED ABDELHAMID MOHAMED')
    expect(r.nationality).toBe('مصري')
    expect(r.gender).toBe('male')
    expect(r.birth).toEqual({ y: '1985', m: '3', d: '7' })
    expect(r.expiry).toEqual({ y: '2030', m: '11', d: '20' })
  })

  test('finds the two lines inside noisy OCR text', () => {
    const r = parseMrz(`PASSPORT  جواز سفر\nsome words\n${ICAO.replace('\n', '\n  ')}  \n`, '2026-11-30')!
    expect(r.passport_no).toBe('L898902C3')
    expect(r.gender).toBe('female')
    expect(r.birth).toEqual({ y: '1974', m: '8', d: '12' })
  })

  test('fixes letters read in place of digits inside number fields', () => {
    const noisy = EGY.replace('8503079', '85O3O79').replace('3011205', '3O112O5')
    const r = parseMrz(noisy, '2026-11-30')!
    expect(r.birth).toEqual({ y: '1985', m: '3', d: '7' })
    expect(r.expiry).toEqual({ y: '2030', m: '11', d: '20' })
  })

  test('drops a field whose check digit fails, keeps the rest', () => {
    const r = parseMrz(EGY.replace('A123456784', 'A123456794'), '2026-11-30')!
    expect(r.passport_no).toBeUndefined()
    expect(r.birth).toEqual({ y: '1985', m: '3', d: '7' })
  })

  test('a child born after 2000 gets the right century', () => {
    const line2 = `A123456784EGY1501010F3011205<<<<<<<<<<<<<<06`
    const r = parseMrz(`P<EGYALI<<SARA<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<\n${line2}`, '2026-11-30')!
    expect(r.birth).toEqual({ y: '2015', m: '1', d: '1' })
  })

  test('an unknown country keeps its code but no Arabic nationality', () => {
    const r = parseMrz(ICAO, '2026-11-30')!
    expect(r.iso3).toBe('UTO')
    expect(r.nationality).toBeUndefined()
  })

  test('returns null when there is no passport strip', () => {
    expect(parseMrz('hello world', '2026-11-30')).toBeNull()
    expect(parseMrz('', '2026-11-30')).toBeNull()
  })
})
