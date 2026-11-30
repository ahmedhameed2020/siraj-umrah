import { describe, expect, test } from 'vitest'
import { errorsFor, firstScreenWith, screensFor } from '@/lib/registerFlow'

describe('screensFor', () => {
  test('one traveller: service, passport, identity, contact, review', () => {
    expect(screensFor(0).map((s) => s.id)).toEqual(['service', 'passport.0', 'identity.0', 'contact.0', 'review'])
  })
  test('each companion adds a passport and an identity screen, no contact screen', () => {
    expect(screensFor(2).map((s) => s.id)).toEqual([
      'service', 'passport.0', 'identity.0', 'contact.0', 'passport.1', 'identity.1', 'passport.2', 'identity.2', 'review',
    ])
  })
})

describe('errorsFor', () => {
  const screens = screensFor(1)
  const all = { name_en: 'a', name_ar: 'b', phone: 'c', 'companions.0.passport_no': 'd', 'companions.0.name_ar': 'e', service: 'f', acceptedTerms: 'g' }
  test('keeps only the lead fields that live on a screen', () => {
    expect(errorsFor(screens[1], all)).toEqual({ name_en: 'a' })
    expect(errorsFor(screens[2], all)).toEqual({ name_ar: 'b' })
    expect(errorsFor(screens[3], all)).toEqual({ phone: 'c' })
  })
  test('a companion screen keeps that companion’s prefixed fields', () => {
    expect(errorsFor(screens[4], all)).toEqual({ 'companions.0.passport_no': 'd' })
    expect(errorsFor(screens[5], all)).toEqual({ 'companions.0.name_ar': 'e' })
  })
  test('service and review fields', () => {
    expect(errorsFor(screens[0], all)).toEqual({ service: 'f' })
    expect(errorsFor(screens[6], all)).toEqual({ acceptedTerms: 'g' })
  })
  test('an unknown person field goes to that person’s identity screen', () => {
    expect(errorsFor(screens[2], { needs_assistance: 'x' })).toEqual({ needs_assistance: 'x' })
  })
})

describe('firstScreenWith', () => {
  test('finds the earliest screen holding any of the errors', () => {
    const screens = screensFor(1)
    expect(firstScreenWith(screens, { 'companions.0.name_en': 'x', acceptedTerms: 'y' })).toBe(4)
    expect(firstScreenWith(screens, { companions: 'full' })).toBe(0)
    expect(firstScreenWith(screens, {})).toBe(-1)
  })
})
