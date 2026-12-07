/**
 * Reading the e-visa portal's own lists (the staff member's «الطلبات» and «التأشيرات» on ksavisa.sa, fetched
 * by the extension) against the platform: what was submitted, issued or refused there and not yet here.
 * Nothing changes until staff approve the proposals; each then goes through the visa centre's usual rules.
 */
import type { Db } from './db'
import type { StaffMember } from './staff'
import { applyVisaStatus } from './visaApps'

export interface PortalApplication { applicationNumber?: string | number; passportNumber?: string; applicationStatus?: string; isPaid?: boolean }
export interface PortalVisa { visaNumber?: string | number; passportNumber?: string; printUrl?: string; visaExpiryDate?: string }
export type SyncAction = 'submitted' | 'issued' | 'rejected' | 'unpaid'
export interface Proposal { pilgrim_id: string; name_ar: string; number: string; action: SyncAction; reference?: string; visa_no?: string; print_url?: string }

const key = (s: unknown) => String(s ?? '').replace(/\s+/g, '').toUpperCase()
const REJECTED = /reject|cancel/i

export async function planSync(db: Db, portal: { applications: PortalApplication[]; visas: PortalVisa[] }): Promise<Proposal[]> {
  const passports = [...new Set([...portal.applications, ...portal.visas].map((x) => key(x.passportNumber)).filter(Boolean))].slice(0, 500)
  if (!passports.length) return []
  const ours = await db.all<{ pilgrim_id: string; name_ar: string; number: string; passport: string; status: string | null; reference: string | null; visa_no: string | null }>(
    `SELECT p.id AS pilgrim_id, p.name_ar, b.number, UPPER(REPLACE(p.passport_no, ' ', '')) AS passport, a.status, a.reference, a.visa_no
     FROM pilgrims p JOIN bookings b ON b.id = p.booking_id
     LEFT JOIN visa_applications a ON a.pilgrim_id = p.id AND a.trip_id = b.trip_id AND a.status NOT IN ('withdrawn')
     WHERE b.service IN ('trip_visa', 'visa_only') AND b.status NOT IN ('cancelled', 'expired')
       AND UPPER(REPLACE(p.passport_no, ' ', '')) IN (${passports.map(() => '?').join(', ')})
     ORDER BY a.created_at DESC`, ...passports)
  const out: Proposal[] = []
  const seen = new Set<string>()
  for (const o of ours) {
    if (seen.has(o.pilgrim_id)) continue
    seen.add(o.pilgrim_id)
    const base = { pilgrim_id: o.pilgrim_id, name_ar: o.name_ar, number: o.number }
    const visa = portal.visas.find((v) => key(v.passportNumber) === o.passport && key(v.visaNumber))
    if (visa && o.status !== 'issued') {
      out.push({ ...base, action: 'issued', visa_no: key(visa.visaNumber), ...(visa.printUrl ? { print_url: String(visa.printUrl) } : {}) })
      continue
    }
    const apps = portal.applications.filter((a) => key(a.passportNumber) === o.passport && key(a.applicationNumber))
    const live = apps.find((a) => !REJECTED.test(String(a.applicationStatus ?? '')))
    const refused = apps.find((a) => REJECTED.test(String(a.applicationStatus ?? '')) && /reject/i.test(String(a.applicationStatus)))
    if (o.status === 'submitted' && refused && !live) { out.push({ ...base, action: 'rejected', reference: key(refused.applicationNumber) }); continue }
    if (!live || o.status === 'submitted' || o.status === 'issued' || o.status === 'rejected') continue
    const paid = live.isPaid === true || /paid|process|print/i.test(String(live.applicationStatus ?? ''))
    out.push({ ...base, action: paid ? 'submitted' : 'unpaid', reference: key(live.applicationNumber) })
  }
  return out
}

export async function applySync(
  db: Db, staff: StaffMember, items: { pilgrim_id: string; action: SyncAction; reference?: string; visa_no?: string }[], now: Date,
): Promise<{ pilgrim_id: string; action: string; ok: boolean; error?: string }[]> {
  const results: { pilgrim_id: string; action: string; ok: boolean; error?: string }[] = []
  for (const it of items.slice(0, 200)) {
    const status = it.action === 'submitted' ? 'applied' : it.action === 'issued' ? 'issued' : it.action === 'rejected' ? 'rejected' : null
    if (!status) { results.push({ pilgrim_id: it.pilgrim_id, action: it.action, ok: false, error: 'invalid' }); continue }
    const r = await applyVisaStatus(db, [it.pilgrim_id], status, staff,
      { reference: it.reference, visaNo: it.visa_no, category: 'other', note: it.action === 'rejected' ? `مرفوض في البوابة${it.reference ? ` (${it.reference})` : ''}` : undefined }, now)
    const ok = r.ok && r.changed > 0
    results.push({ pilgrim_id: it.pilgrim_id, action: it.action, ok, ...(ok ? {} : { error: r.ok ? (r.refused[0]?.error ?? 'unchanged') : r.error }) })
  }
  return results
}
