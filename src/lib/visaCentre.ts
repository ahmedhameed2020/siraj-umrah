/**
 * The visa centre's view of a trip. It decides nothing about where a pilgrim stands: that comes from the
 * pipeline (tripProgress) and the applications. It only sorts the people the campaign gets visas for into
 * the sections the office works through, optionally for one bus.
 */
import type { ProgressRow } from './pipeline'
import type { ApplicationRow } from './visaApps'

export type Section = 'ready' | 'missing' | 'processing' | 'submitted' | 'matching' | 'issued' | 'rejected'
export const SECTIONS: Section[] = ['ready', 'missing', 'processing', 'submitted', 'matching', 'issued', 'rejected']
export const SECTION_NAMES: Record<Section, string> = {
  ready: 'جاهز للتقديم', missing: 'ناقص', processing: 'قيد المعالجة', submitted: 'مقدَّم', matching: 'بانتظار المطابقة',
  issued: 'صدرت', rejected: 'مرفوض',
}

export interface Entry { row: ProgressRow; app: ApplicationRow | null; why: string }

const OPEN = new Set(['queued', 'submitting', 'failed', 'uncertain'])

export function visaCentre(rows: ProgressRow[], apps: ApplicationRow[], bus?: number | null): { sections: Record<Section, Entry[]>; buses: number[] } {
  // The latest application per pilgrim is the one that counts.
  const latest = new Map<string, ApplicationRow>()
  for (const a of apps) latest.set(a.pilgrim_id, a)
  const mine = rows.filter((r) => r.visa !== 'na')
  const sections = Object.fromEntries(SECTIONS.map((s) => [s, [] as Entry[]])) as Record<Section, Entry[]>
  for (const row of mine) {
    if (bus != null && row.bus_no !== bus) continue
    const app = latest.get(row.pilgrim_id) ?? null
    const put = (s: Section, why = '') => sections[s].push({ row, app, why })
    if (app && OPEN.has(app.status)) put('processing')
    else if (row.visa === 'applied') put('submitted')
    else if (row.visa === 'issued') put(row.visa_doc === 'match' ? 'issued' : 'matching', row.visa_doc === 'missing' ? 'صورة التأشيرة ناقصة' : row.visa_doc === 'mismatch' ? 'غير مطابقة' : row.visa_doc === 'uploaded' ? 'الصورة بانتظار المطابقة' : '')
    else if (row.visa === 'rejected') put('rejected')
    else if (row.stage === 'docs') put('missing', row.docs === 'missing' ? `ينقص ${row.docs_missing} من المستندات` : row.docs === 'unclear' ? 'صورة غير واضحة' : 'مستندات للمراجعة')
    else if (row.stage === 'pay') put('missing', 'بانتظار الدفع')
    else put('ready')
  }
  const buses = [...new Set(mine.map((r) => r.bus_no).filter((n): n is number => n != null))].sort((a, b) => a - b)
  return { sections, buses }
}
