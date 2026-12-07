import { describe, expect, test } from 'vitest'
import { readTable } from '@/lib/importList'
import { BATCH_FIELDS, checkRows, failureCounts, fromRead, toCells, type BatchRow } from '@/lib/passportBatch'

const DEPART = '2027-01-21'
const good = (over: Partial<BatchRow> = {}): BatchRow => ({
  key: 'a', source: 'a.jpg', name_ar: '', name_en: 'MOHAMED ALI', passport_no: 'A1234567', nationality: 'مصري', iso3: 'EGY', gender: 'male',
  birth_date: '1980-05-01', passport_expiry: '2031-03-01', uncertain: [], ...over,
})

describe('a passport read becomes a row to review', () => {
  test('every field the strip gave is filled; the rest are marked unsure', () => {
    const r = fromRead('k', 'p.jpg', { passport_no: 'A1234567', name_en: 'MOHAMED ALI', iso3: 'EGY', nationality: 'مصري', birth: { y: '1980', m: '05', d: '01' } })
    expect(r).toMatchObject({ passport_no: 'A1234567', birth_date: '1980-05-01', passport_expiry: '', gender: '' })
    expect(r.uncertain.sort()).toEqual(['gender', 'passport_expiry'])
  })
  test('nothing read at all is a row to type by hand', () => {
    expect(fromRead('k', 'p.pdf#2', null).uncertain).toHaveLength(6)
  })
})

describe('checking the rows', () => {
  test('finds the same passport twice in the batch, and one already on the trip', () => {
    const rows = [good({ key: '1' }), good({ key: '2' }), good({ key: '3', passport_no: 'B9999999' })]
    const c = checkRows(rows, [{ passport_no: 'B9999999', nationality: 'مصري' }], DEPART, '2026-12-06')
    expect(c.map((x) => x.flags)).toEqual([[], ['dup_batch'], ['dup_trip']])
  })
  test('the same number from another country is not a duplicate', () => {
    const c = checkRows([good({ key: '1' }), good({ key: '2', nationality: 'سوداني', iso3: 'SDN' })], [], DEPART, '2026-12-06')
    expect(c.every((x) => x.flags.length === 0)).toBe(true)
  })
  test('a passport that runs out within six months of departure is flagged; an expired one more so', () => {
    const c = checkRows([good({ key: '1', passport_expiry: '2027-05-01' }), good({ key: '2', passport_no: 'C1', passport_expiry: '2026-01-01' })], [], DEPART, '2026-12-06')
    expect(c[0].flags).toEqual(['short'])
    expect(c[1].flags).toEqual(['expired'])
  })
  test('unsure fields make the row need a look', () => {
    expect(checkRows([good({ uncertain: ['gender'] })], [], DEPART, '2026-12-06')[0].flags).toEqual(['unsure'])
  })
})

describe('saving goes through the existing list import', () => {
  test('the rows become a table the import reads back the same', () => {
    const cells = toCells([good({ name_ar: 'محمد علي' }), good({ key: 'b', passport_no: 'B7654321', name_en: 'SARA ALI', gender: 'female' })])
    const read = readTable(cells, '2026-12-06')
    if ('error' in read) throw new Error(read.error)
    expect(read.rows.map((r) => [r.name_ar, r.name_en, r.passport_no, r.gender, r.passport_expiry, r.birth_date])).toEqual([
      ['محمد علي', 'MOHAMED ALI', 'A1234567', 'male', '2031-03-01', '1980-05-01'],
      ['SARA ALI', 'SARA ALI', 'B7654321', 'female', '2031-03-01', '1980-05-01'],
    ])
  })
})

describe('passports that could not be read', () => {
  test('a file that would not open, or with no strip found, becomes a row saying why', () => {
    expect(fromRead('k', 'broken.jpg', null, 'file')).toMatchObject({ failure: 'file', uncertain: BATCH_FIELDS })
    const rows = checkRows([fromRead('k', 'x.jpg', null, 'no_strip')], [], DEPART, '2026-12-06')
    expect(rows[0].flags).toEqual(['unreadable'])
  })
  test('the reasons are counted for the pilot without any personal detail', () => {
    const rows = [fromRead('a', 'a', null, 'file'), fromRead('b', 'b', null, 'no_strip'), fromRead('c', 'c', { passport_no: 'A1' }), good()]
    expect(failureCounts(rows)).toEqual({ file: 1, no_strip: 1, partial: 1 })
  })
})
