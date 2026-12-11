import { LOCK_MINUTES, MAX_FAILED_LOGINS } from './auth'
import type { Db } from './db'

/** The tables that carry a failed_logins / locked_until pair. */
export type LockTable = 'staff' | 'bookings'

/**
 * Counts one attempt against an account before its secret is checked, in a single statement, so attempts sent
 * at the same moment cannot all read the same count. The attempt that reaches the limit sets the lock; every
 * later one finds the account locked and is refused without being checked. False means the account is locked.
 * A correct secret clears the count again (clearAttempts), so only wrong attempts stay counted.
 */
export async function reserveAttempt(db: Db, table: LockTable, id: string, now: Date): Promise<boolean> {
  const at = now.toISOString()
  const until = new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString()
  const { changes } = await db.run(
    `UPDATE ${table} SET
       failed_logins = CASE WHEN failed_logins + 1 >= ? THEN 0 ELSE failed_logins + 1 END,
       locked_until = CASE WHEN failed_logins + 1 >= ? THEN ? ELSE NULL END
     WHERE id = ? AND (locked_until IS NULL OR locked_until <= ?)`,
    MAX_FAILED_LOGINS, MAX_FAILED_LOGINS, until, id, at)
  return changes === 1
}

/** After a correct secret: the attempt counted by reserveAttempt, and any before it, are forgiven. */
export async function clearAttempts(db: Db, table: LockTable, id: string): Promise<void> {
  await db.run(`UPDATE ${table} SET failed_logins = 0, locked_until = NULL WHERE id = ?`, id)
}

/** Whether the account is locked now, for telling a wrong attempt from the one that locked it. */
export async function isLocked(db: Db, table: LockTable, id: string, now: Date): Promise<boolean> {
  const row = await db.first<{ locked_until: string | null }>(`SELECT locked_until FROM ${table} WHERE id = ?`, id)
  return !!row?.locked_until && row.locked_until > now.toISOString()
}
