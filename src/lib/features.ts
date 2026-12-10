import type { Db } from './db'
import type { StaffMember } from './staff'

/**
 * Switches the owner can flip without touching the rest of the system.
 * The visa centre is off until the owner turns it on. The connector also needs its own switch,
 * which the app never turns on: it stays off until the official portal is known.
 */
export function features(settings: Record<string, string>): { visaCentre: boolean; connector: boolean } {
  const visaCentre = settings.visa_centre_enabled === '1'
  return { visaCentre, connector: visaCentre && settings.connector_enabled === '1' }
}

export async function featureState(db: Db) {
  const rows = await db.all<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key IN ('visa_centre_enabled', 'connector_enabled')`)
  return features(Object.fromEntries(rows.map((r) => [r.key, r.value])))
}

/** Owner switches: the visa centre, and each automatic reminder (ADR-013, on unless switched off). */
export const FEATURE_KEYS = ['visa_centre_enabled', 'remind_7d', 'remind_3d', 'remind_bus'] as const
export type FeatureKey = (typeof FEATURE_KEYS)[number]

export async function setFeature(db: Db, key: FeatureKey, on: boolean, actor: StaffMember): Promise<{ ok: true } | { ok: false; error: 'forbidden' | 'invalid' }> {
  if (actor.role !== 'admin') return { ok: false, error: 'forbidden' }
  if (!(FEATURE_KEYS as readonly string[]).includes(key)) return { ok: false, error: 'invalid' }
  await db.batch([
    { sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', params: [key, on ? '1' : '0'] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'feature', 'settings', ?, ?)`,
      params: [crypto.randomUUID(), actor.id, key, JSON.stringify({ on })] },
  ])
  return { ok: true }
}
