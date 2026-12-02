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
