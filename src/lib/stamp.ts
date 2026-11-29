import type { Db } from './db'

/**
 * A short fingerprint of the secret a session was opened with. It goes into the cookie, and a cookie whose
 * fingerprint no longer matches is refused: a new access code or a new password signs every other device out.
 * The hash's own random salt makes it change on every new secret; the fingerprint reveals nothing usable.
 */
export async function sessionStamp(db: Db, kind: 'pilgrim' | 'staff', id: string): Promise<string | null> {
  const row = kind === 'pilgrim'
    ? await db.first<{ salt: string }>('SELECT code_salt AS salt FROM bookings WHERE id = ?', id)
    : await db.first<{ salt: string }>('SELECT pass_salt AS salt FROM staff WHERE id = ?', id)
  return row ? row.salt.slice(0, 12) : null
}
