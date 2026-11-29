import { describe, expect, test } from 'vitest'
import { hashSecret, newAccessCode, readSession, signSession, verifySecret } from '@/lib/auth'

const KEY = 'test-session-secret'

describe('newAccessCode', () => {
  test('is six ASCII digits', () => {
    for (let i = 0; i < 50; i++) expect(newAccessCode()).toMatch(/^\d{6}$/)
  })
  test('is not constant', () => {
    const codes = new Set(Array.from({ length: 30 }, () => newAccessCode()))
    expect(codes.size).toBeGreaterThan(1)
  })
})

describe('hashSecret / verifySecret', () => {
  test('accepts the right secret', async () => {
    const { hash, salt } = await hashSecret('482916')
    expect(await verifySecret('482916', hash, salt)).toBe(true)
  })
  test('rejects a wrong secret', async () => {
    const { hash, salt } = await hashSecret('482916')
    expect(await verifySecret('482917', hash, salt)).toBe(false)
  })
  test('does not store the secret itself', async () => {
    const { hash } = await hashSecret('482916')
    expect(hash).not.toContain('482916')
  })
  test('two hashes of the same secret differ because the salt differs', async () => {
    const a = await hashSecret('482916')
    const b = await hashSecret('482916')
    expect(a.hash).not.toBe(b.hash)
  })
})

describe('sessions', () => {
  const payload = { kind: 'pilgrim' as const, id: 'b1', exp: 2_000_000_000_000 }

  test('a signed token reads back as its payload', async () => {
    const token = await signSession(payload, KEY)
    expect(await readSession(token, KEY, 1_900_000_000_000)).toEqual(payload)
  })
  test('a token with one changed character reads as null', async () => {
    const token = await signSession(payload, KEY)
    const i = 5
    const tampered = token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1)
    expect(await readSession(tampered, KEY, 1_900_000_000_000)).toBeNull()
  })
  test('a token signed with another key reads as null', async () => {
    const token = await signSession(payload, 'other-key')
    expect(await readSession(token, KEY, 1_900_000_000_000)).toBeNull()
  })
  test('a token past its expiry reads as null', async () => {
    const token = await signSession(payload, KEY)
    expect(await readSession(token, KEY, 2_000_000_000_001)).toBeNull()
  })
  test('garbage reads as null', async () => {
    expect(await readSession('not-a-token', KEY)).toBeNull()
  })
})
