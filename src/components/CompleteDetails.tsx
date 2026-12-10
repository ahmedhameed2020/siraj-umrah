'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { DateField, type DateParts } from '@/components/register/DateField'
import { PassportScan } from '@/components/register/PassportScan'
import { useT } from '@/i18n/client'
import type { Fillable } from '@/lib/complete'
import type { MrzRead } from '@/lib/mrz'
import { NATIONALITIES } from '@/lib/qid'

const EMPTY: DateParts = { y: '', m: '', d: '' }
const iso = (p: DateParts) => (p.y && p.m && p.d ? `${p.y}-${p.m.padStart(2, '0')}-${p.d.padStart(2, '0')}` : '')

/** One person on the booking whose details the office could not fill: photograph the passport, check, save. */
export function CompleteDetails({ pilgrim, today, departYear }: { pilgrim: { id: string; name_ar: string; gaps: Fillable[] }; today: string; departYear: number }) {
  const router = useRouter()
  const { t } = useT()
  const need = new Set(pilgrim.gaps)
  const [text, setText] = useState<Partial<Record<Fillable, string>>>({})
  const [birth, setBirth] = useState<DateParts>(EMPTY)
  const [expiry, setExpiry] = useState<DateParts>(EMPTY)
  const [scanned, setScanned] = useState<string[]>([])
  const [errors, setErrors] = useState<Partial<Record<Fillable, string>>>({})
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')

  function fromPassport(r: MrzRead): number {
    const got: string[] = []
    const next = { ...text }
    if (need.has('name_en') && r.name_en) { next.name_en = r.name_en; got.push('name_en') }
    if (need.has('passport_no') && r.passport_no) { next.passport_no = r.passport_no; got.push('passport_no') }
    if (need.has('gender') && r.gender) { next.gender = r.gender; got.push('gender') }
    if (need.has('nationality') && r.nationality) { next.nationality = r.nationality; got.push('nationality') }
    if (need.has('birth_date') && r.birth) { setBirth(r.birth); got.push('birth_date') }
    if (need.has('passport_expiry') && r.expiry) { setExpiry(r.expiry); got.push('passport_expiry') }
    setText(next); setScanned(got); setErrors({})
    return got.length
  }
  const mark = (k: Fillable) => (scanned.includes(k) ? <span className="smart">{t('portal.complete.fromPassport')}</span> : null)
  const edit = (k: Fillable, v: string) => { setText((t) => ({ ...t, [k]: v })); setScanned((s) => s.filter((x) => x !== k)); setErrors((e) => ({ ...e, [k]: undefined })) }

  async function save() {
    setState('saving')
    const fields = { ...text, birth_date: iso(birth), passport_expiry: iso(expiry) }
    try {
      const r = await fetch('/portal/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pilgrimId: pilgrim.id, fields }) })
      const result = await r.json() as { ok: boolean; filled?: Fillable[]; errors?: Partial<Record<Fillable, string>> }
      if (!result.ok) return setState('failed')
      setErrors(result.errors ?? {})
      setState(result.errors ? 'idle' : 'saved')
      if (result.filled?.length) router.refresh()
    } catch { setState('failed') }
  }

  if (state === 'saved') return <p className="cd-saved" role="status">{t('portal.complete.saved', { name: pilgrim.name_ar })}</p>
  return (
    <div className="cd person">
      <h3>{pilgrim.name_ar}</h3>
      <PassportScan today={today} onRead={fromPassport} />
      <div className="or"><span>{t('portal.complete.orType')}</span></div>
      {need.has('name_en') && (
        <label className="f"><span className="lbl">{t('portal.complete.nameEn')} {mark('name_en')}</span>
          <input type="text" dir="ltr" className="upper" autoCapitalize="characters" value={text.name_en ?? ''} aria-invalid={!!errors.name_en} onChange={(e) => edit('name_en', e.target.value)} />
          {errors.name_en && <span className="field-error">{errors.name_en}</span>}
        </label>
      )}
      {need.has('passport_no') && (
        <label className="f"><span className="lbl">{t('portal.complete.passportNo')} {mark('passport_no')}</span>
          <input type="text" dir="ltr" className="upper" autoCapitalize="characters" value={text.passport_no ?? ''} aria-invalid={!!errors.passport_no} onChange={(e) => edit('passport_no', e.target.value)} />
          {errors.passport_no && <span className="field-error">{errors.passport_no}</span>}
        </label>
      )}
      {need.has('passport_expiry') && <DateField label={t('portal.complete.expiry')} badge={mark('passport_expiry')} value={expiry} onChange={(v) => { setExpiry(v); setScanned((s) => s.filter((x) => x !== 'passport_expiry')) }} fromYear={departYear} toYear={departYear + 11} error={errors.passport_expiry} />}
      {need.has('birth_date') && <DateField label={t('portal.complete.birth')} badge={mark('birth_date')} value={birth} onChange={(v) => { setBirth(v); setScanned((s) => s.filter((x) => x !== 'birth_date')) }} fromYear={1930} toYear={departYear} newestFirst error={errors.birth_date} />}
      {need.has('nationality') && (
        <label className="f"><span className="lbl">{t('portal.complete.nationality')} {mark('nationality')}</span>
          <input type="text" list="cd-nat" value={text.nationality ?? ''} aria-invalid={!!errors.nationality} onChange={(e) => edit('nationality', e.target.value)} />
          <datalist id="cd-nat">{NATIONALITIES.map((n) => <option key={n} value={n} />)}</datalist>
          {errors.nationality && <span className="field-error">{errors.nationality}</span>}
        </label>
      )}
      {need.has('gender') && (
        <div className="f" role="group" aria-label={t('portal.complete.gender')}><span className="lbl">{t('portal.complete.gender')} {mark('gender')}</span>
          <div className="seg">
            <button type="button" aria-pressed={text.gender === 'male'} onClick={() => edit('gender', 'male')}>{t('portal.complete.male')}</button>
            <button type="button" aria-pressed={text.gender === 'female'} onClick={() => edit('gender', 'female')}>{t('portal.complete.female')}</button>
          </div>
          {errors.gender && <span className="field-error">{errors.gender}</span>}
        </div>
      )}
      {state === 'failed' && <p className="reg-warn" role="alert">{t('portal.complete.failed')}</p>}
      <button type="button" className="btn" disabled={state === 'saving'} onClick={save}>{state === 'saving' ? t('portal.complete.saving') : t('portal.complete.save')}</button>
    </div>
  )
}
