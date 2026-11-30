import { describe, expect, test } from 'vitest'
import { askForReview } from '@/lib/portal'

describe('askForReview', () => {
  const base = { status: 'paid' as const, returnDate: '2026-12-28', reviewUrl: 'https://maps.app.goo.gl/x' }
  test('asks once the trip is back', () => {
    expect(askForReview({ ...base, today: '2026-12-29' })).toBe(true)
    expect(askForReview({ ...base, today: '2026-12-28' })).toBe(true)
  })
  test('not before or during the trip', () => {
    expect(askForReview({ ...base, today: '2026-12-27' })).toBe(false)
  })
  test('not for a cancelled or expired booking, nor without a link', () => {
    expect(askForReview({ ...base, status: 'cancelled', today: '2027-01-05' })).toBe(false)
    expect(askForReview({ ...base, status: 'expired', today: '2027-01-05' })).toBe(false)
    expect(askForReview({ ...base, reviewUrl: '', today: '2027-01-05' })).toBe(false)
  })
})
