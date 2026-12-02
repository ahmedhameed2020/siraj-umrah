import { describe, expect, test } from 'vitest'
import { genderLabel, missingFields } from '@/lib/format'

describe('pilgrims saved incomplete', () => {
  test('genderLabel shows a dash when gender is not known yet', () => {
    expect(genderLabel('male')).toBe('ذكر')
    expect(genderLabel('female')).toBe('أنثى')
    expect(genderLabel('')).toBe('—')
  })
  test('missingFields names what is still empty', () => {
    const full = { name_en: 'A B', nationality: 'مصري', gender: 'male', birth_date: '1980-01-01', passport_no: 'A1', passport_expiry: '2030-01-01' }
    expect(missingFields(full)).toEqual([])
    expect(missingFields({ ...full, gender: '', passport_no: '', birth_date: '' })).toEqual(['الجنس', 'تاريخ الميلاد', 'رقم الجواز'])
  })
})

describe('showPhone', () => {
  test('writes Qatari numbers one way, whatever was typed', async () => {
    const { showPhone } = await import('@/lib/format')
    expect(showPhone('6612 3456')).toBe('+974 6612 3456')
    expect(showPhone('+974 66123456')).toBe('+974 6612 3456')
    expect(showPhone('97466123456')).toBe('+974 6612 3456')
    expect(showPhone('+20 100 123 4567')).toBe('+20 100 123 4567')
  })
})
