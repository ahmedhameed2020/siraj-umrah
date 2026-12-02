import { describe, expect, test } from 'vitest'
import { normalizeNationality, readTable, splitPasted } from '@/lib/importList'

const TODAY = '2026-12-02'
// Made-up people in the layout the office already uses (copied from a Word table).
const WORD = [
  ['', 'الجنسية', 'رقم الهاتف', 'جواز السفر', 'البطاقة القطرية', 'الاسم', 'م'],
  ['', 'مصري', '33001122', 'A12345678', '28581800123', 'خالد سمير عبد الله', '1'],
  ['أم / فلان', 'مصرية', '+974 66001122', 'A1234567', '29081800456', 'هدى كمال حسن', '2'],
  ['', 'مصر', '', '', '123', 'سامي فؤاد', '3'],
  ['', '', '‏55001122', '28581800999', '', 'أحمد علي', '4'],
  ['', 'Bangladeshi', '-77001122', 'B998877', '', 'Rahim Uddin', '5'],
  ['', '', '', '', '', '', ''],
]

describe('splitPasted', () => {
  test('tabs split cells and line breaks split rows; empty trailing lines go', () => {
    expect(splitPasted('a\tb\r\nc\td\n\n')).toEqual([['a', 'b'], ['c', 'd']])
  })
})

describe('normalizeNationality', () => {
  test('folds the ways people write a nationality into one, and reads gender from it when it can', () => {
    expect(normalizeNationality('مصرية')).toEqual({ nationality: 'مصري', gender: 'female' })
    expect(normalizeNationality('مصريه')).toEqual({ nationality: 'مصري', gender: 'female' })
    expect(normalizeNationality('مصرى')).toEqual({ nationality: 'مصري', gender: 'male' })
    expect(normalizeNationality('مصر')).toEqual({ nationality: 'مصري', gender: '' })
    expect(normalizeNationality('الاردنية')).toEqual({ nationality: 'أردني', gender: 'female' })
    expect(normalizeNationality('السودان')).toEqual({ nationality: 'سوداني', gender: '' })
    expect(normalizeNationality('Bangladeshi')).toEqual({ nationality: 'بنغلاديشي', gender: '' })
    expect(normalizeNationality('')).toEqual({ nationality: '', gender: '' })
  })
})

describe('readTable', () => {
  const result = readTable(WORD, TODAY)
  if ('error' in result) throw new Error(result.error)
  const [a, b, c, d, e] = result.rows

  test('finds the columns by their headers, in any order, and skips empty rows', () => {
    expect(result.rows).toHaveLength(5)
    expect(a).toMatchObject({ name_ar: 'خالد سمير عبد الله', qid: '28581800123', passport_no: 'A12345678', phone: '+97433001122', nationality: 'مصري', gender: 'male' })
    expect(b.note).toBe('أم / فلان')
    expect(b.phone).toBe('+97466001122')
  })

  test('lists what is missing, so the booking can be saved and completed later', () => {
    expect(a.missing).toEqual(['الاسم بالإنجليزية', 'تاريخ الميلاد', 'انتهاء الجواز'])
    expect(c.missing).toEqual(expect.arrayContaining(['الجنس', 'رقم الجواز', 'الجوال']))
  })

  test('a broken ID number is dropped with a note; a good one gives the nationality when it is missing', () => {
    expect(c.qid).toBe('')
    expect(c.problems).toContain('رقم البطاقة غير صحيح')
    expect(d.problems).toContain('رقم الجواز يشبه رقم بطاقة')
    expect(d.passport_no).toBe('')
  })

  test('phones written with marks or dashes still read', () => {
    expect(d.phone).toBe('+97455001122')
    expect(e.phone).toBe('+97477001122')
    expect(e.nationality).toBe('بنغلاديشي')
  })

  test('the same passport or ID twice in the list is flagged on the second', () => {
    const twice = readTable([WORD[0], WORD[1], WORD[1]], TODAY)
    if ('error' in twice) throw new Error(twice.error)
    expect(twice.rows[1].problems).toContain('مكرر في القائمة')
  })

  test('the template columns read too, with dates in either order', () => {
    const t = readTable([
      ['الاسم بالعربية', 'الاسم بالإنجليزية', 'الجنس', 'تاريخ الميلاد', 'رقم الجواز', 'انتهاء الجواز', 'الجنسية', 'الجوال'],
      ['منى فهد', 'mona fahd', 'أنثى', '07/03/1985', 'a5544332', '2031-06-05', 'سوري', '33445566'],
    ], TODAY)
    if ('error' in t) throw new Error(t.error)
    expect(t.rows[0]).toMatchObject({ name_en: 'MONA FAHD', gender: 'female', birth_date: '1985-03-07', passport_no: 'A5544332', passport_expiry: '2031-06-05', missing: [] })
  })

  test('invisible direction marks from Word do not spoil numbers', () => {
    const t = readTable([['الاسم', 'جواز السفر'], ['علي', '\u200fA1234567\u200e']], TODAY)
    if ('error' in t) throw new Error(t.error)
    expect(t.rows[0].passport_no).toBe('A1234567')
  })

  test('an expired passport is a problem', () => {
    const t = readTable([['الاسم', 'انتهاء الجواز'], ['علي', '2025-01-01']], TODAY)
    if ('error' in t) throw new Error(t.error)
    expect(t.rows[0].problems).toContain('الجواز منتهي')
  })

  test('without a name column there is nothing to import', () => {
    expect(readTable([['رقم', 'هاتف'], ['1', '2']], TODAY)).toEqual({ error: 'لم نجد عمود «الاسم» في أول صف. انسخ الجدول مع صف العناوين.' })
  })
})
