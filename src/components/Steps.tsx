import type { ProgressRow } from '@/lib/pipeline'

/** Small marks for the four things a pilgrim needs before travelling. */
export function Steps({ p }: { p: ProgressRow }) {
  const marks: [string, 'yes' | 'no' | 'warn' | 'skip'][] = [
    ['مستندات', p.docs === 'done' ? 'yes' : p.docs === 'unclear' ? 'warn' : 'no'],
    ['تأشيرة', p.visa_need === 'none' ? 'skip' : p.visa === 'rejected' || p.visa_doc === 'mismatch' ? 'warn' : (p.visa === 'na' || p.visa === 'issued') && p.visa_doc === 'match' ? 'yes' : 'no'],
    ['دفع', p.paid === 'full' ? 'yes' : 'no'],
    ['تسكين', p.service === 'visa_only' ? 'skip' : p.placed ? 'yes' : 'no'],
  ]
  return <span className="steps-mini">{marks.filter(([, m]) => m !== 'skip').map(([label, m]) => <i key={label} className={m}>{label}</i>)}</span>
}
