import type { Db } from '@/lib/db'
import { VISA_STATUSES, visaStatusStatements, type VisaStatus } from '@/lib/pipeline'

/** Test fixture only: puts pilgrims straight into a visa status. The app itself goes through visaApps. */
export async function setVisaStatus(db: Db, pilgrimIds: string[], status: VisaStatus, staffId: string): Promise<{ ok: true; changed: number } | { ok: false; error: 'invalid' }> {
  if (!VISA_STATUSES.includes(status) || pilgrimIds.length === 0 || pilgrimIds.length > 200) return { ok: false, error: 'invalid' }
  const results = await db.batch(visaStatusStatements(pilgrimIds, status, staffId))
  return { ok: true, changed: results.filter((_, i) => i % 2 === 1).reduce((n, r) => n + r.changes, 0) }
}
