import { getDb } from '@/lib/env'
import { createBooking, type RegistrationInput } from '@/lib/registration'
import { startPilgrimSession } from '@/lib/session'

const MAX_BODY_BYTES = 64_000
const STATUS = { invalid: 422, trip_closed: 409, trip_full: 409, duplicate_passport: 409 } as const

export async function POST(request: Request) {
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return Response.json({ ok: false, error: 'invalid', fields: {} }, { status: 413 })
  let input: RegistrationInput
  try {
    input = JSON.parse(text)
    if (!input || typeof input !== 'object' || !input.lead || typeof input.lead !== 'object') throw new Error('shape')
    if (input.companions !== undefined && !Array.isArray(input.companions)) throw new Error('shape')
  } catch {
    return Response.json({ ok: false, error: 'invalid', fields: {} }, { status: 400 })
  }
  const db = await getDb()
  const result = await createBooking(db, input, new Date())
  if (result.ok) await startPilgrimSession(db, result.bookingId)
  return Response.json(result, { status: result.ok ? 201 : STATUS[result.error], headers: { 'Cache-Control': 'no-store' } })
}
