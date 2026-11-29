import { describe, expect, test } from 'vitest'
import { readQid } from '@/lib/qid'

describe('readQid', () => {
  test('reads the birth year and nationality out of a Qatari ID number', () => {
    expect(readQid('28481800123')).toEqual({ birthYear: 1984, nationality: 'مصري' })
  })
  test('a number starting with 3 is from the 2000s, and Arabic digits are understood', () => {
    expect(readQid('٣١٢٦٣٤٠٠٠٤٥')).toEqual({ birthYear: 2012, nationality: 'قطري' })
  })
  test('an unknown country code still gives the birth year', () => {
    expect(readQid('29099900001')).toEqual({ birthYear: 1990, nationality: undefined })
  })
  test('anything that is not a complete ID number gives nothing', () => {
    expect(readQid('2848180012')).toBeNull()
    expect(readQid('58481800123')).toBeNull()
    expect(readQid('')).toBeNull()
  })
})
