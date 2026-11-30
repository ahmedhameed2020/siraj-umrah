'use client'

import type { ReactNode } from 'react'

export interface DateParts { y: string; m: string; d: string }
export const emptyDate = (): DateParts => ({ y: '', m: '', d: '' })

/** YYYY-MM-DD once all three parts are chosen, otherwise an empty string. */
export function isoDate(p: DateParts): string {
  return p.y && p.m && p.d ? `${p.y}-${p.m.padStart(2, '0')}-${p.d.padStart(2, '0')}` : ''
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']

/** Day / month / year pickers: quicker and clearer on a phone than a calendar for dates decades away. */
export function DateField({ label, badge, value, onChange, fromYear, toYear, newestFirst = false, error }: {
  label: string; badge?: ReactNode; value: DateParts; onChange: (next: DateParts) => void; fromYear: number; toYear: number; newestFirst?: boolean; error?: string
}) {
  const years = Array.from({ length: toYear - fromYear + 1 }, (_, i) => (newestFirst ? toYear - i : fromYear + i))
  const days = value.y && value.m ? new Date(Number(value.y), Number(value.m), 0).getDate() : 31
  const set = (patch: Partial<DateParts>) => {
    const next = { ...value, ...patch }
    const max = next.y && next.m ? new Date(Number(next.y), Number(next.m), 0).getDate() : 31
    onChange(next.d && Number(next.d) > max ? { ...next, d: String(max) } : next)
  }
  return (
    <div className="f" role="group" aria-label={label}>
      <span>{label} {badge}</span>
      <div className="date">
        <select aria-label="اليوم" value={value.d} aria-invalid={!!error} onChange={(e) => set({ d: e.target.value })}>
          <option value="">اليوم</option>
          {Array.from({ length: days }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select aria-label="الشهر" value={value.m} aria-invalid={!!error} onChange={(e) => set({ m: e.target.value })}>
          <option value="">الشهر</option>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{i + 1} · {name}</option>)}
        </select>
        <select aria-label="السنة" value={value.y} aria-invalid={!!error} onChange={(e) => set({ y: e.target.value })}>
          <option value="">السنة</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  )
}
