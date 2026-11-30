import { VISA_NAMES, type ProgressRow, type Stage } from './pipeline'

/** What narrows a stage down, so a long list becomes the few people the office is acting on. */
export type StageTag = 'missing' | 'review' | 'unclear' | 'none' | 'applied' | 'rejected' | 'upload' | 'verify' | 'mismatch' | 'unpaid' | 'part' | 'no_room' | 'no_bus'
export const TAG_NAMES: Record<StageTag, string> = {
  missing: 'مستندات ناقصة', review: 'للمراجعة', unclear: 'غير واضحة', none: 'لم تُقدَّم', applied: 'قُدِّمت', rejected: 'رُفضت',
  upload: 'صورة التأشيرة ناقصة', verify: 'بانتظار المطابقة', mismatch: 'غير مطابقة',
  unpaid: 'لم يدفع', part: 'دفع جزءًا', no_room: 'بدون غرفة', no_bus: 'بدون حافلة',
}
const ORDER: Record<Stage, StageTag[]> = {
  docs: ['missing', 'review', 'unclear'], visa: ['none', 'applied', 'rejected', 'upload', 'verify', 'mismatch'], pay: ['unpaid', 'part'], place: ['no_room', 'no_bus'], ready: [],
}

export interface StageGroup {
  booking_id: string; number: string; lead_name: string; lead_phone: string | null
  people: ProgressRow[]; tags: StageTag[]; note: string; search: string
}

/** The tags one pilgrim carries in a stage. */
export function personTags(p: ProgressRow, stage: Stage): StageTag[] {
  if (stage === 'docs') return p.docs === 'done' ? [] : [p.docs]
  if (stage === 'visa') {
    if (p.visa !== 'na' && p.visa !== 'issued') return [p.visa]
    return p.visa_doc === 'missing' ? ['upload'] : p.visa_doc === 'uploaded' ? ['verify'] : p.visa_doc === 'mismatch' ? ['mismatch'] : []
  }
  if (stage === 'pay') return [p.paid === 'part' ? 'part' : 'unpaid']
  if (stage === 'place') return [...(p.has_room ? [] : ['no_room' as const]), ...(p.has_bus ? [] : ['no_bus' as const])]
  return []
}

const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
export const normalize = (s: string) => digits(s).toLowerCase().replace(/[\s+-]+/g, ' ').trim()
const docsWord = (n: number) => (n === 1 ? 'مستند' : n === 2 ? 'مستندان' : `${n} مستندات`)

function noteFor(people: ProgressRow[], stage: Stage): string {
  if (stage === 'docs') {
    const missing = people.reduce((n, p) => n + (p.docs === 'missing' ? p.docs_missing : 0), 0)
    return [missing ? `ينقص ${docsWord(missing)}` : '', people.some((p) => p.docs === 'review') ? 'للمراجعة' : '', people.some((p) => p.docs === 'unclear') ? 'صورة غير واضحة' : '']
      .filter(Boolean).join(' · ')
  }
  if (stage === 'visa') {
    const parts = (['rejected', 'applied', 'none'] as const).map((v) => {
      const n = people.filter((p) => p.visa === v).length
      return n === 0 ? '' : n === people.length ? VISA_NAMES[v] : `${VISA_NAMES[v]} ${n}`
    })
    // Issued visas still waiting on their image or its match.
    const issued = people.filter((p) => p.visa === 'issued')
    for (const [state, tag] of [['mismatch', 'mismatch'], ['uploaded', 'verify'], ['missing', 'upload']] as const) {
      const n = issued.filter((p) => p.visa_doc === state).length
      if (n) parts.push(n === people.length ? TAG_NAMES[tag] : `${TAG_NAMES[tag]} ${n}`)
    }
    return parts.filter(Boolean).join(' · ')
  }
  if (stage === 'pay') return people.some((p) => p.paid === 'part') ? 'دفع جزءًا' : 'لم يدفع'
  if (stage === 'place') {
    const room = people.some((p) => !p.has_room), bus = people.some((p) => !p.has_bus)
    return room && bus ? 'بدون غرفة ولا حافلة' : room ? 'بدون غرفة' : 'بدون حافلة'
  }
  return 'جاهز'
}

/** One entry per booking for a stage, holding only that booking's people who are in it. */
export function stageGroups(rows: ProgressRow[], stage: Stage): StageGroup[] {
  const map = new Map<string, ProgressRow[]>()
  for (const r of rows) if (r.stage === stage) map.set(r.booking_id, [...(map.get(r.booking_id) ?? []), r])
  return [...map.values()]
    .sort((a, b) => a[0].number.localeCompare(b[0].number))
    .map((people) => {
      const first = people[0]
      const tags = ORDER[stage].filter((t) => people.some((p) => personTags(p, stage).includes(t)))
      const search = normalize([first.number, first.lead_name, first.lead_phone ?? '', ...people.map((p) => p.name_ar)].join(' '))
      return { booking_id: first.booking_id, number: first.number, lead_name: first.lead_name, lead_phone: first.lead_phone, people, tags, note: noteFor(people, stage), search: `${search} ${search.replace(/ /g, '')}` }
    })
}

/** The tags of a stage with how many of its people carry each. */
export function stageTags(rows: ProgressRow[], stage: Stage): { key: StageTag; label: string; count: number }[] {
  const people = rows.filter((r) => r.stage === stage)
  return ORDER[stage].map((key) => ({ key, label: TAG_NAMES[key], count: people.filter((p) => personTags(p, stage).includes(key)).length })).filter((t) => t.count > 0)
}
