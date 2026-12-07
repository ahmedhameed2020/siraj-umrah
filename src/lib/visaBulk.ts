/**
 * Reads results pasted from the visa portal, one line per pilgrim: the application's reference, then
 * either the visa number or a refusal word. Nothing here records anything: the page shows every line
 * as read, and only lines that matched one submitted application and read clearly are sent on.
 */
export interface BulkApp { id: string; reference: string | null; name_ar: string }
export type BulkLine =
  | { line: number; ref: string; appId: string; name: string; result: 'issued'; visaNo: string }
  | { line: number; ref: string; appId: string; name: string; result: 'rejected' }
  | { line: number; ref: string; appId: string | null; name: string | null; result: 'unmatched' | 'unreadable' | 'duplicate' }

const REFUSED = /^(مرفوض|مرفوضة|رفض|رُفض|رفضت|rejected|refused|denied)$/i
const key = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const western = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))

export function parseBulkResults(text: string, apps: BulkApp[]): BulkLine[] {
  const byRef = new Map(apps.filter((a) => a.reference).map((a) => [key(a.reference!), a]))
  const seen = new Set<string>()
  const out: BulkLine[] = []
  western(text).split(/\r?\n/).forEach((raw, i) => {
    const parts = raw.trim().split(/\s+/).filter(Boolean)
    if (!parts.length) return
    const line = i + 1
    // The reference is the first word; a reference written with a space ("app 20483") is joined back up.
    let ref = parts[0], rest = parts.slice(1)
    if (!byRef.has(key(ref)) && rest.length && byRef.has(key(ref + rest[0]))) { ref = `${ref} ${rest[0]}`; rest = rest.slice(1) }
    const app = byRef.get(key(ref))
    if (!app) return out.push({ line, ref, appId: null, name: null, result: 'unmatched' })
    if (seen.has(app.id)) return out.push({ line, ref, appId: app.id, name: app.name_ar, result: 'duplicate' })
    const tail = rest.join(' ').trim()
    if (rest.length === 1 && REFUSED.test(tail)) { seen.add(app.id); return out.push({ line, ref, appId: app.id, name: app.name_ar, result: 'rejected' }) }
    const visaNo = tail.replace(/\s+/g, '')
    if (/^[A-Za-z0-9-]{4,30}$/.test(visaNo) && /\d/.test(visaNo)) { seen.add(app.id); return out.push({ line, ref, appId: app.id, name: app.name_ar, result: 'issued', visaNo }) }
    out.push({ line, ref, appId: app.id, name: app.name_ar, result: 'unreadable' })
  })
  return out
}
