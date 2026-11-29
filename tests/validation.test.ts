import { describe, expect, test } from 'vitest'
import { cleanPerson, personErrors } from '@/lib/validation'
import { person } from './helpers/fixtures'

const TODAY = '2026-12-01'
const errors = (overrides: Parameters<typeof person>[0], isLead = true) => personErrors(cleanPerson(person(overrides)), isLead, TODAY)

describe('personErrors', () => {
  test('a complete lead pilgrim has no errors', () => {
    expect(errors({})).toEqual({})
  })
  test('a companion needs a relation but no phone or emergency contact', () => {
    expect(errors({ phone: '', emergency_name: '', emergency_phone: '', relation: 'ابن' }, false)).toEqual({})
    expect(errors({ relation: '' }, false)).toHaveProperty('relation')
  })
  test('a Qatari ID that is not 11 digits is refused, an empty one is fine', () => {
    expect(errors({ qid: '2848180' })).toHaveProperty('qid')
    expect(errors({ qid: '' })).toEqual({})
  })
  test('a birth date in the future or an impossible date is refused', () => {
    expect(errors({ birth_date: '2027-01-01' })).toHaveProperty('birth_date')
    expect(errors({ birth_date: '1990-02-31' })).toHaveProperty('birth_date')
  })
  test('a passport that has already expired is refused', () => {
    expect(errors({ passport_expiry: '2026-11-30' })).toHaveProperty('passport_expiry')
  })
  test('a resident must give the Qatari ID, a visitor has none', () => {
    expect(errors({ resident: true, qid: '' })).toHaveProperty('qid')
    expect(errors({ resident: false, qid: '' })).toEqual({})
  })
  test('a visitor can give a foreign number with its country code', () => {
    expect(errors({ resident: false, qid: '', phone: '+20 100 123 4567' })).toEqual({})
    expect(cleanPerson(person({ phone: '+20 100 123 4567' })).phone).toBe('+201001234567')
  })
  test('the emergency contact may be left empty, but a number given must be complete', () => {
    expect(errors({ emergency_name: '', emergency_phone: '' })).toEqual({})
    expect(errors({ emergency_phone: '555' })).toHaveProperty('emergency_phone')
  })
  test('a phone number that is too short is refused', () => {
    expect(errors({ phone: '5550' })).toHaveProperty('phone')
  })
  test('the English name must be in Latin letters', () => {
    expect(errors({ name_en: 'محمد أحمد' })).toHaveProperty('name_en')
  })
})

describe('cleanPerson', () => {
  test('an 8-digit Qatari mobile gets the country code', () => {
    expect(cleanPerson(person({ phone: '5550 0147', emergency_phone: '٥٥٥٠٠١٤٨' }))).toMatchObject({ phone: '+97455500147', emergency_phone: '+97455500148' })
  })
  test('00974 becomes +974 and the English name is upper-cased', () => {
    expect(cleanPerson(person({ phone: '0097455500147', name_en: ' mohamed  ahmed ' }))).toMatchObject({ phone: '+97455500147', name_en: 'MOHAMED AHMED' })
  })
})
