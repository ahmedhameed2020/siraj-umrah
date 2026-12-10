'use client'

import { useMemo, type ReactNode } from 'react'
import { useT } from '@/i18n/client'

export interface DateParts { y: string; m: string; d: string }
export const emptyDate = (): DateParts => ({ y: '', m: '', d: '' })

/** YYYY-MM-DD once all three parts are chosen, otherwise an empty string. */
export function isoDate(p: DateParts): string {
  return p.y && p.m && p.d ? `${p.y}-${p.m.padStart(2, '0')}-${p.d.padStart(2, '0')}` : ''
}

/** Day / month / year pickers: quicker and clearer on a phone than a calendar for dates decades away. */
export function DateField({ label, badge, value, onChange, fromYear, toYear, newestFirst = false, error }: {
  label: string; badge?: ReactNode; value: DateParts; onChange: (next: DateParts) => void; fromYear: number; toYear: number; newestFirst?: boolean; error?: string
}) {
  const { t, fmt } = useT()
  // Month names in the visitor's language (Intl), January to December.
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => fmt.date(new Date(Date.UTC(2000, i, 15, 12)), { month: 'long' })), [fmt])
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
        <select aria-label={t('site.register.date.day')} value={value.d} aria-invalid={!!error} onChange={(e) => set({ d: e.target.value })}>
          <option value="">{t('site.register.date.day')}</option>
          {Array.from({ length: days }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
        <select aria-label={t('site.register.date.month')} value={value.m} aria-invalid={!!error} onChange={(e) => set({ m: e.target.value })}>
          <option value="">{t('site.register.date.month')}</option>
          {months.map((name, i) => <option key={i} value={i + 1}>{i + 1} · {name}</option>)}
        </select>
        <select aria-label={t('site.register.date.year')} value={value.y} aria-invalid={!!error} onChange={(e) => set({ y: e.target.value })}>
          <option value="">{t('site.register.date.year')}</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      {error && <span className="field-error" role="alert">{error}</span>}
    </div>
  )
}
