'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { rich } from '@/components/Rich'
import { useT, type UseT } from '@/i18n/client'
import { NATIONALITIES, readQid } from '@/lib/qid'
import { RELATIONS, relationKey } from '@/lib/relations'
import type { RegistrationResult } from '@/lib/registration'
import { ROOM_TYPES, ageOn, passportOk, quote, type PriceTable, type RoomType, type Service } from '@/lib/rules'
import { MAX_COMPANIONS, cleanPerson, personIssues, type PersonInput, type RegistrationInput, type ValidationCode } from '@/lib/validation'
import { DateField, emptyDate, isoDate, type DateParts } from './DateField'
import { DocumentUploads } from './DocumentUploads'
import { PassportScan } from './PassportScan'
import type { MrzRead } from '@/lib/mrz'
import { errorsFor, firstScreenWith, screensFor } from '@/lib/registerFlow'

interface PersonDraft {
  name_ar: string; name_en: string; nationality: string; gender: '' | 'male' | 'female'
  birth: DateParts; resident: boolean; qid: string; passport_no: string; expiry: DateParts
  phone: string; has_whatsapp: boolean; emergency_name: string; emergency_phone: string; needs_assistance: boolean; relation: string
  /** Fields filled from the passport photo, marked until the pilgrim edits them. */
  scanned?: string[]
}
interface Draft {
  service: Service | ''; payMethod: 'fawran' | 'cash' | ''
  lead: PersonDraft; companions: PersonDraft[]; acceptedTerms: boolean
}
interface Props {
  /** `dates` is ignored when the form formats the range itself (kept for older callers). */
  trip: { id: string; departDate: string; returnDate?: string; dates: string; holdHours: number | null }
  prices: PriceTable
  seatsLeft: number
  today: string
  initialService?: Service
  /** Proof of when this page was opened, sent back with the booking. */
  guard: string
  /** Entered by staff at the office: no pilgrim sign-in, and the finish screen hands the code over to send. */
  office?: boolean
  pay: { phone: string; cr: string; companyEn: string; channel?: string }
  /** The trip's group discount: from `min` seat-taking people, `off` riyals each. */
  group?: { min: number; off: number } | null
  /** A code from the ad's link, filled in on the review screen. */
  initialCode?: string
}
type Errors = Record<string, string>
type Done = Extract<RegistrationResult, { ok: true }> & { service: Service; holdHours: number | null; leadPhone?: string }

/** "48 hours", "3 days": the payment deadline in words. */
const holdWords = (t: UseT['t'], hours: number) => (hours % 24 === 0 && hours > 48
  ? (hours === 168 ? t('site.register.hold.week') : t('site.register.hold.days', { n: hours / 24 }))
  : t('site.register.hold.hours', { n: hours }))

/** «غرف ثنائية ورباعية» / «double / quad rooms». */
function roomsLabel({ t }: UseT, rooms: RoomType[]): string {
  const names = ROOM_TYPES.filter((r) => rooms.includes(r)).map((r) => t(`site.register.rooms.${r}`))
  return t('site.register.rooms.label', { list: names.join(t('site.register.rooms.join')) })
}

const DRAFT_STORE = 'siraj.register.v1'
const DONE_STORE = 'siraj.register.done'
const ADULT_AGE = 18
/** A stored relation (Arabic word) in the pilgrim's language; free text shows as typed. */
const relationLabel = (t: UseT['t'], stored: string) => { const key = relationKey(stored); return key ? t(`site.register.relations.${key}`) : stored }

const emptyPerson = (): PersonDraft => ({
  name_ar: '', name_en: '', nationality: '', gender: '', birth: emptyDate(), resident: true, qid: '', passport_no: '', expiry: emptyDate(),
  phone: '', has_whatsapp: true, emergency_name: '', emergency_phone: '', needs_assistance: false, relation: '',
})

const toInput = (p: PersonDraft): PersonInput => cleanPerson({
  name_ar: p.name_ar, name_en: p.name_en, nationality: p.nationality, gender: p.gender as 'male' | 'female',
  birth_date: isoDate(p.birth), resident: p.resident !== false, qid: p.resident === false ? '' : p.qid, passport_no: p.passport_no, passport_expiry: isoDate(p.expiry),
  phone: p.phone, has_whatsapp: p.has_whatsapp, emergency_name: p.emergency_name, emergency_phone: p.emergency_phone,
  needs_assistance: p.needs_assistance, relation: p.relation,
})

function store(key: string, value: unknown | null, session = false) {
  try {
    const s = session ? sessionStorage : localStorage
    if (value === null) s.removeItem(key); else s.setItem(key, JSON.stringify(value))
  } catch { /* storage unavailable: the form still works, it just cannot resume */ }
}
function load<T>(key: string, session = false): T | null {
  try { return JSON.parse((session ? sessionStorage : localStorage).getItem(key) ?? 'null') } catch { return null }
}

export function RegisterForm({ trip, prices, seatsLeft, today, initialService, guard, pay, office, group, initialCode }: Props) {
  const tr = useT()
  const { t, fmt } = tr
  const dates = trip.returnDate ? fmt.range(trip.departDate, trip.returnDate) : trip.dates
  const DRAFT_KEY = office ? `${DRAFT_STORE}.office` : DRAFT_STORE
  const DONE_KEY = office ? `${DONE_STORE}.office` : DONE_STORE
  const full = seatsLeft <= 0
  const fresh = (): Draft => ({
    service: full ? 'visa_only' : initialService ?? '',
    payMethod: '', lead: emptyPerson(), companions: [], acceptedTerms: false,
  })
  const [draft, setDraft] = useState<Draft>(fresh)
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd')
  const [errors, setErrors] = useState<Errors>({})
  const [resumed, setResumed] = useState(false)
  const [sending, setSending] = useState(false)
  const [removed, setRemoved] = useState<PersonDraft | null>(null)
  const [problem, setProblem] = useState<{ text: string; login?: boolean; reload?: boolean } | null>(null)
  const trap = useRef<HTMLInputElement>(null)
  const [codeText, setCodeText] = useState(initialCode ?? '')
  const [coupon, setCoupon] = useState<{ code: string; amount: number; from?: string } | null>(null)
  const [codeMsg, setCodeMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [checking, setChecking] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const ready = useRef(false)
  const top = useRef<HTMLDivElement>(null)

  const screens = useMemo(() => screensFor(draft.companions.length), [draft.companions.length])
  const screen = screens[Math.min(step, screens.length - 1)]

  // Resume an unfinished form, or a finished one whose number the pilgrim has not noted down yet.
  useEffect(() => {
    const finished = load<Done>(DONE_KEY, true)
    if (finished) setDone(finished)
    const saved = load<{ tripId: string; draft: Draft; step: number; v?: number }>(DRAFT_KEY)
    if (!finished && saved?.tripId === trip.id && saved.draft?.lead) {
      setDraft({ ...saved.draft, service: full ? 'visa_only' : initialService ?? saved.draft.service, acceptedTerms: false })
      // Drafts from the old four-step form only keep their answers; start them from the first screen.
      setStep(saved.v === 2 ? Math.min(saved.step ?? 0, screensFor(saved.draft.companions?.length ?? 0).length - 2) : 0)
      setResumed(true)
    }
    ready.current = true
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (ready.current && !done) store(DRAFT_KEY, { tripId: trip.id, draft, step, v: 2 }) }, [draft, step, done, trip.id])

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const setPerson = (i: number, patch: Partial<PersonDraft>) => setDraft((d) => {
    const touched = Object.keys(patch)
    const merge = (p: PersonDraft): PersonDraft => ({ ...p, ...patch, scanned: patch.scanned ?? p.scanned?.filter((k) => !touched.includes(k)) })
    return i === 0 ? { ...d, lead: merge(d.lead) } : { ...d, companions: d.companions.map((c, n) => (n === i - 1 ? merge(c) : c)) }
  })
  const clearError = (key: string) => setErrors((e) => { if (!(key in e)) return e; const { [key]: _, ...rest } = e; return rest })

  const people = [draft.lead, ...draft.companions]
  const priced = useMemo(() => {
    if (!draft.service) return null
    const births = people.map((p) => isoDate(p.birth) || '1980-01-01')
    return quote(prices, draft.service, undefined, births, trip.departDate)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.service, JSON.stringify(people.map((p) => p.birth)), prices, trip.departDate])
  const visaOnly = draft.service === 'visa_only'
  // The larger of the group discount and a checked coupon, never both (the booking decides again on the server).
  const groupOff = priced?.total != null && group && priced.seats >= group.min ? Math.min(priced.seats * group.off, priced.total) : 0
  const couponOff = priced?.total != null && coupon ? Math.min(coupon.amount, priced.total) : 0
  const discount = couponOff > groupOff ? { kind: 'coupon' as const, amount: couponOff } : groupOff > 0 ? { kind: 'group' as const, amount: groupOff } : null
  const finalTotal = priced?.total != null ? priced.total - (discount?.amount ?? 0) : null

  async function tryCode() {
    const code = codeText.trim()
    if (!code) return
    setChecking(true); setCodeMsg(null)
    try {
      const r = await fetch('/api/coupon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tripId: trip.id, code, phone: draft.lead.phone, total: priced?.total ?? null }) })
      const out = await r.json() as { ok: boolean; code?: string; amount?: number; from?: string; blocked?: boolean; retryMinutes?: number }
      if (out.ok && out.code && out.amount) {
        setCoupon({ code: out.code, amount: out.amount, from: out.from })
        const g = priced?.total != null && group && priced.seats >= group.min ? Math.min(priced.seats * group.off, priced.total) : 0
        setCodeMsg(g >= out.amount
          ? { text: t('site.register.code.groupBetter', { group: fmt.money(g), code: fmt.money(out.amount) }) }
          : { text: out.from !== undefined
            ? t('site.register.code.invite', { name: out.from || t('site.register.code.friend'), amount: fmt.money(out.amount) })
            : t('site.register.code.applied', { code: out.code, amount: fmt.money(out.amount) }) })
      } else {
        setCoupon(null)
        setCodeMsg({ bad: true, text: out.blocked ? t('site.register.code.tooMany', { n: out.retryMinutes ?? 15 }) : t('site.register.code.bad') })
      }
    } catch {
      setCodeMsg({ bad: true, text: t('site.register.code.network') })
    } finally { setChecking(false) }
  }
  // A code that came with the ad's link is checked as soon as the pilgrim reaches the review screen.
  const autoChecked = useRef(false)
  useEffect(() => {
    if (screen.kind === 'review' && initialCode && !autoChecked.current && priced?.total != null) { autoChecked.current = true; void tryCode() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen.kind, priced?.total])
  const tooMany = !!priced && priced.seats > seatsLeft && !visaOnly
  const who = (i: number) => (i === 0 ? t('site.register.you') : people[i]?.relation ? relationLabel(t, people[i].relation) : t('site.register.companionN', { n: i }))
  const keyOf = (i: number) => (i === 0 ? '' : `companions.${i - 1}.`)

  /** Every problem in the whole form, keyed as the server keys them, in the visitor's language. */
  function allErrors(): Errors {
    const found: Errors = {}
    const say = (code: ValidationCode) => t(`site.validation.${code}`, { max: MAX_COMPANIONS })
    if (!draft.service) found.service = t('site.register.errors.chooseService')
    const lead = toInput(draft.lead)
    for (const [k, code] of Object.entries(personIssues(lead, true, today))) found[k] = say(code)
    if (!found.birth_date && ageOn(lead.birth_date, trip.departDate) < ADULT_AGE) found.birth_date = t('site.register.errors.leadAdult')
    const seen = new Set([lead.passport_no])
    draft.companions.forEach((c, i) => {
      const input = toInput(c)
      for (const [k, code] of Object.entries(personIssues(input, false, today))) found[`companions.${i}.${k}`] = say(code)
      if (input.passport_no && seen.has(input.passport_no)) found[`companions.${i}.passport_no`] = say('passportDuplicate')
      seen.add(input.passport_no)
    })
    if (tooMany) found.companions = t('site.register.errors.seatsLeft', { n: seatsLeft })
    if (!draft.payMethod) found.payMethod = say('payMethod')
    if (!draft.acceptedTerms) found.acceptedTerms = t('site.register.errors.acceptTerms')
    return found
  }

  function show(found: Errors, at: number) {
    setDir(at < step ? 'back' : 'fwd'); setErrors(found); setStep(at)
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[aria-invalid="true"], .field-error')
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (el.matches('input,select,button')) el.focus({ preventScroll: true }) }
    })
  }
  function go(to: number) {
    setDir(to < step ? 'back' : 'fwd'); setErrors({}); setProblem(null); setStep(to); setRemoved(null); setResumed(false)
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  function next() {
    const all = allErrors()
    if (screen.kind === 'review') {
      const at = firstScreenWith(screens, all)
      if (at >= 0) return show(all, at)
      return void submit()
    }
    const here = errorsFor(screen, all)
    if (Object.keys(here).length) return show(here, step)
    go(step + 1)
  }

  function setCount(n: number) {
    const want = Math.max(1, Math.min(1 + MAX_COMPANIONS, n)) - 1
    if (want > draft.companions.length) {
      const add = removed && want === draft.companions.length + 1 ? removed : { ...emptyPerson(), nationality: draft.lead.nationality }
      set({ companions: [...draft.companions, add] }); setRemoved(null)
    } else if (want < draft.companions.length) {
      const last = draft.companions[draft.companions.length - 1]
      set({ companions: draft.companions.slice(0, want) })
      setRemoved(last.name_ar || last.passport_no || last.name_en ? last : null)
    }
    clearError('companions')
  }

  /** Puts what the passport strip says into person i; returns how many fields it filled. */
  function fromPassport(i: number, r: MrzRead): number {
    const patch: Partial<PersonDraft> = {}
    if (r.passport_no) patch.passport_no = r.passport_no
    if (r.name_en) patch.name_en = r.name_en
    if (r.expiry) patch.expiry = r.expiry
    if (r.birth) patch.birth = r.birth
    if (r.gender) patch.gender = r.gender
    if (r.nationality) patch.nationality = r.nationality
    const keys = Object.keys(patch)
    if (!keys.length) return 0
    setPerson(i, { ...patch, scanned: keys })
    for (const k of ['passport_no', 'name_en', 'passport_expiry', 'birth_date', 'gender', 'nationality']) clearError(keyOf(i) + k)
    return keys.length
  }

  async function submit() {
    setSending(true); setProblem(null)
    const body: RegistrationInput = {
      tripId: trip.id, service: draft.service as Service,
      payMethod: draft.payMethod as 'fawran' | 'cash', lead: toInput(draft.lead), companions: draft.companions.map(toInput), acceptedTerms: true,
      coupon: coupon?.code ?? (codeText.trim() || undefined),
    }
    try {
      const response = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, guard, website: trap.current?.value ?? '' }) })
      const result = (await response.json()) as RegistrationResult | { ok: false; error: 'blocked'; reason: 'rate' | 'reload' | 'retry'; retryMinutes?: number }
      if (!result.ok && result.error === 'blocked') {
        setProblem(
          result.reason === 'rate' ? { text: t('site.register.errors.rate', { wait: result.retryMinutes && result.retryMinutes > 90 ? t('site.register.errors.waitHours') : t('site.register.errors.waitMinutes', { n: result.retryMinutes ?? 60 }) }) }
          : result.reason === 'retry' ? { text: t('site.register.errors.retry') }
          : { text: t('site.register.errors.reload'), reload: true })
      } else if (result.ok) {
        const finished = { ...result, service: body.service, holdHours: trip.holdHours, leadPhone: body.lead.phone ?? '' }
        store(DONE_KEY, finished, true); store(DRAFT_KEY, null)
        setDone(finished); window.scrollTo({ top: 0 })
      } else if (result.error === 'invalid') {
        const at = firstScreenWith(screens, result.fields)
        if (at < 0) setProblem({ text: t('site.register.errors.invalid') })
        else show(result.fields, at)
      } else if (result.error === 'duplicate_passport') setProblem({ text: t('site.register.errors.duplicate'), login: true })
      else if (result.error === 'trip_full') setProblem({ text: t('site.register.errors.full') })
      else setProblem({ text: t('site.register.errors.closed') })
    } catch {
      setProblem({ text: t('site.register.errors.network') })
    } finally { setSending(false) }
  }

  function restart() { store(DRAFT_KEY, null); setDraft(fresh()); setStep(0); setErrors({}); setResumed(false); setRemoved(null) }

  if (done && office) return <OfficeSuccess done={done} phone={done.leadPhone ?? draft.lead.phone} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />
  if (done) return <Success done={done} pay={pay} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />

  const perPerson = (i: number) => priced?.people[i]
  const person = 'person' in screen ? screen.person : -1
  const p = person >= 0 ? people[person] : null
  const title = screen.kind === 'service' ? t('site.register.titles.service')
    : screen.kind === 'review' ? t('site.register.titles.review')
    : screen.kind === 'contact' ? t('site.register.titles.contact')
    : screen.kind === 'passport' ? (person === 0 ? t('site.register.titles.passportYou') : t('site.register.titles.passportOf', { who: who(person) }))
    : person === 0 ? t('site.register.titles.identityYou') : t('site.register.titles.identityOf', { name: p?.name_ar.split(' ')[0] || who(person) })
  const pct = Math.round((step / (screens.length - 1)) * 100)
  const beforeReview = screens[step + 1]?.kind === 'review'

  return (
    <main className="reg" ref={top}>
      <div className="reg-top">
        <p className="reg-kicker">{t('site.register.kicker', { dates })}</p>
        <div className="reg-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('site.register.progress')}><span style={{ width: `${Math.max(4, pct)}%` }} /></div>
        {person >= 0 && people.length > 1 && (
          <div className="reg-people" aria-label={t('site.register.travellers')}>
            {people.map((_, i) => <span key={i} className={i === person ? 'on' : i < person ? 'past' : ''}>{i < person && '✓ '}{who(i)}</span>)}
          </div>
        )}
        <h1 className="h">{title}</h1>
      </div>

      {resumed && screen.kind !== 'review' && (
        <p className="reg-resume">{t('site.register.resumed')} <button type="button" onClick={restart}>{t('site.register.restart')}</button></p>
      )}

      <div className={`step ${dir}`} key={screen.id}>
        {screen.kind === 'service' && (
          <>
            {full && <p className="reg-warn" role="status">{t('site.register.full')}</p>}
            {(['trip', 'trip_visa', 'visa_only'] as Service[]).map((s) => {
              const cheapest = prices.rooms[0]
              const amount = cheapest ? fmt.money(s === 'trip' ? cheapest.price_no_visa : cheapest.price_with_visa) : ''
              const price = s === 'visa_only' ? t('site.register.priceOnContact') : cheapest ? (new Set(prices.rooms.map((r) => r.price_no_visa)).size > 1 ? t('site.register.priceFrom', { amount }) : amount) : ''
              const note = t(`site.register.serviceNotes.${s}`)
              const off = full && s !== 'visa_only'
              return (
                <button key={s} type="button" className="opt" disabled={off} aria-pressed={draft.service === s} onClick={() => { set({ service: s }); clearError('service') }}>
                  <span className="opt-row"><strong>{t(`site.register.services.${s}`)}</strong><span className="opt-price">{price}</span></span>
                  <span className="opt-note">{note}</span>
                </button>
              )
            })}
            <FieldError text={errors.service} />
            <div className="count">
              <div><strong>{visaOnly ? t('site.register.countVisa') : t('site.register.countTrip')}</strong><span>{t('site.register.countHint')}</span></div>
              <div className="stepper">
                <button type="button" aria-label={t('site.register.less')} disabled={people.length <= 1} onClick={() => setCount(people.length - 1)}>−</button>
                <output aria-live="polite">{people.length}</output>
                <button type="button" aria-label={t('site.register.more')} disabled={people.length >= 1 + MAX_COMPANIONS} onClick={() => setCount(people.length + 1)}>+</button>
              </div>
            </div>
            {removed && <p className="reg-resume">{t('site.register.removed', { name: removed.name_ar || t('site.register.companion') })} <button type="button" onClick={() => setCount(people.length + 1)}>{t('site.register.undo')}</button></p>}
            <FieldError text={errors.companions} />
            {draft.service && !visaOnly && <p className="reg-hint">{t('site.register.hintTrip', { rooms: roomsLabel(tr, prices.rooms.map((r) => r.room_type)) })}</p>}
            {visaOnly && <p className="reg-hint">{t('site.register.hintVisa')}</p>}
          </>
        )}

        {screen.kind === 'passport' && p && (
          <PassportFields person={p} index={person} onChange={(patch) => setPerson(person, patch)} errors={errors} prefix={keyOf(person)}
            departDate={trip.departDate} today={today} clearError={clearError} onScan={(r) => fromPassport(person, r)} />
        )}
        {screen.kind === 'identity' && p && (
          <IdentityFields person={p} onChange={(patch) => setPerson(person, patch)} errors={errors} prefix={keyOf(person)} isLead={person === 0} departDate={trip.departDate} clearError={clearError} />
        )}
        {screen.kind === 'contact' && (
          <ContactFields person={draft.lead} onChange={(patch) => setPerson(0, patch)} errors={errors} clearError={clearError} />
        )}

        {screen.kind === 'review' && (
          <>
            <div className="summary">
              <div><span>{t('site.register.summary.service')}</span><strong>{t(`site.register.services.${draft.service as Service}`)}</strong></div>
              {people.map((pp, i) => (
                <div key={i} className="sum-person">
                  <span><b>{pp.name_ar || who(i)}</b><small>{i === 0 ? t('site.register.summary.lead') : pp.relation ? relationLabel(t, pp.relation) : t('site.register.summary.companionN', { n: i })}{perPerson(i) && !perPerson(i)!.takesSeat && !visaOnly ? t('site.register.summary.noSeat') : ''}</small></span>
                  <strong>{perPerson(i)?.price != null ? fmt.money(perPerson(i)!.price!) : '—'}</strong>
                  <button type="button" className="linkish" onClick={() => go(screens.findIndex((s) => s.id === `passport.${i}`))}>{t('site.register.summary.edit')}</button>
                </div>
              ))}
              {discount && priced?.total != null && (
                <div className="sum-discount"><span>{discount.kind === 'group' ? t('site.register.summary.groupDiscount', { seats: priced.seats, off: group!.off }) : coupon!.from !== undefined ? t('site.register.summary.inviteDiscount') : t('site.register.summary.code', { code: coupon!.code })}</span><strong>− {fmt.money(discount.amount)}</strong></div>
              )}
              <div className="total"><span>{t('site.register.summary.total')}</span><strong className="h">{finalTotal != null ? fmt.money(finalTotal) : t('site.register.summary.confirmLater')}</strong></div>
            </div>
            {priced?.total != null && (
              <div className="reg-code">
                <label className="reg-label" htmlFor="reg-code">{t('site.register.code.label')} <small>{t('site.register.code.optional')}</small></label>
                <div className="reg-code-row">
                  <input id="reg-code" type="text" dir="ltr" inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={24}
                    value={codeText} onChange={(e) => { setCodeText(e.target.value); if (coupon) { setCoupon(null); setCodeMsg(null) } }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); tryCode() } }} />
                  <button type="button" className="back" onClick={tryCode} disabled={checking || !codeText.trim()}>{checking ? '…' : t('site.register.code.apply')}</button>
                </div>
                {codeMsg && <p className={codeMsg.bad ? 'reg-warn' : 'reg-hint'} role="status">{codeMsg.text}</p>}
              </div>
            )}
            <div className="reg-label">{t('site.register.pay.title')}</div>
            <button type="button" className="opt" aria-pressed={draft.payMethod === 'fawran'} onClick={() => { set({ payMethod: 'fawran' }); clearError('payMethod') }}>
              <strong>{t('site.register.pay.fawran')}</strong><span className="opt-note">{t('site.register.pay.fawranNote')}</span>
            </button>
            <button type="button" className="opt" aria-pressed={draft.payMethod === 'cash'} onClick={() => { set({ payMethod: 'cash' }); clearError('payMethod') }}>
              <strong>{t('site.register.pay.cash')}</strong><span className="opt-note">{visaOnly ? t('site.register.pay.cashVisa') : trip.holdHours ? t('site.register.pay.cashHold', { hold: holdWords(t, trip.holdHours) }) : t('site.register.pay.cashOffice')}</span>
            </button>
            <FieldError text={errors.payMethod} />
            <label className="check">
              <input type="checkbox" checked={draft.acceptedTerms} aria-invalid={!!errors.acceptedTerms} onChange={(e) => { set({ acceptedTerms: e.target.checked }); clearError('acceptedTerms') }} />
              <span>{t('site.register.accept')}</span>
            </label>
            <FieldError text={errors.acceptedTerms} />
            {problem && <p className="reg-warn" role="alert">{problem.text} {problem.login && <Link href="/login">{t('common.actions.myBooking')}</Link>}{problem.reload && <button type="button" className="linkish" onClick={() => location.reload()}>{t('site.register.reloadPage')}</button>}</p>}
            <div className="hp" aria-hidden="true"><label>Website<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label></div>
          </>
        )}
      </div>

      <div className="reg-actions">
        {draft.service && screen.kind !== 'review' && (
          <div className="reg-total" aria-live="polite">
            <span>{t('site.register.people', { count: people.length })}</span>
            <strong>{finalTotal != null ? fmt.money(finalTotal) : visaOnly ? t('site.register.priceOnContact') : ''}</strong>
          </div>
        )}
        <div className="reg-buttons">
          {step > 0 && <button type="button" className="back" onClick={() => go(step - 1)} disabled={sending}>{t('site.register.buttons.prev')}</button>}
          <button type="button" className="btn" onClick={next} disabled={sending}>
            {sending ? t('site.register.buttons.sending') : screen.kind === 'review' ? t('site.register.buttons.confirm') : beforeReview ? t('site.register.buttons.reviewOrder') : t('site.register.buttons.next')}
          </button>
        </div>
      </div>
    </main>
  )
}

function FieldError({ text }: { text?: string }) {
  return text ? <span className="field-error" role="alert">{text}</span> : null
}

type FieldProps = { person: PersonDraft; onChange: (patch: Partial<PersonDraft>) => void; errors: Errors; prefix: string; clearError: (key: string) => void }

function useField({ person, onChange, errors, prefix, clearError }: FieldProps) {
  const err = (key: string) => errors[prefix + key]
  const field = (key: keyof PersonDraft) => ({
    value: person[key] as string, 'aria-invalid': !!err(key),
    onChange: (e: { target: { value: string } }) => { onChange({ [key]: e.target.value } as Partial<PersonDraft>); clearError(prefix + key) },
  })
  const { t } = useT()
  const scanned = (key: string) => (person.scanned?.includes(key) ? <span className="smart">{t('site.register.fields.fromPassport')}</span> : null)
  return { err, field, scanned, t }
}

function PassportFields(props: FieldProps & { index: number; departDate: string; today: string; onScan: (r: MrzRead) => number }) {
  const { person, onChange, prefix, clearError, departDate, today, onScan } = props
  const { err, field, scanned, t } = useField(props)
  const expiry = isoDate(person.expiry)
  const expiryShort = !!expiry && !passportOk(expiry, departDate)
  return (
    <div className="person">
      <PassportScan today={today} onRead={onScan} />
      <div className="or"><span>{t('site.register.fields.orType')}</span></div>
      <label className="f"><span className="lbl">{t('site.register.fields.nameEn')} {scanned('name_en')}</span>
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="FULL NAME AS IN PASSPORT" className="upper" {...field('name_en')} />
        <FieldError text={err('name_en')} />
      </label>
      <label className="f"><span className="lbl">{t('site.register.fields.passportNo')} {scanned('passport_no')}</span>
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="upper" {...field('passport_no')} />
        <FieldError text={err('passport_no')} />
      </label>
      <DateField label={t('site.register.fields.expiry')} badge={scanned('expiry')} value={person.expiry} onChange={(next) => { onChange({ expiry: next }); clearError(prefix + 'passport_expiry') }} fromYear={Number(departDate.slice(0, 4))} toYear={Number(departDate.slice(0, 4)) + 11} error={err('passport_expiry')} />
      {expiryShort
        ? <p className="reg-warn" role="alert">{t('site.register.fields.expiryShort')}</p>
        : !expiry && <p className="reg-hint">{t('site.register.fields.expiryHint')}</p>}
    </div>
  )
}

function IdentityFields(props: FieldProps & { isLead: boolean; departDate: string }) {
  const { person, onChange, prefix, clearError, isLead, departDate } = props
  const { err, field, scanned, t } = useField(props)
  const [fromQid, setFromQid] = useState<string | null>(null)
  const visitor = person.resident === false

  // The ID number already says when and where its holder was born: fill what is still empty.
  function onQid(value: string) {
    onChange({ qid: value }); clearError(prefix + 'qid')
    const read = readQid(value)
    if (!read) return setFromQid(null)
    const patch: Partial<PersonDraft> = {}
    const filled: string[] = []
    if (!person.birth.y) { patch.birth = { ...person.birth, y: String(read.birthYear) }; filled.push(t('site.register.fields.bornIn', { year: String(read.birthYear) })) }
    if (read.nationality && !person.nationality) { patch.nationality = read.nationality; filled.push(read.nationality) }
    if (filled.length) { onChange({ qid: value, ...patch }); setFromQid(filled.join(' · ')); clearError(prefix + 'nationality') }
  }

  return (
    <div className="person">
      {!isLead && (
        <div className="f" role="group" aria-label={t('site.register.fields.relation')}>
          {t('site.register.fields.relation')}
          <div className="chips">
            {RELATIONS.map((r) => (
              <button key={r.key} type="button" className="chip" aria-pressed={person.relation === r.ar}
                onClick={() => { onChange({ relation: r.ar, gender: r.gender }); clearError(prefix + 'relation'); clearError(prefix + 'gender') }}>{t(`site.register.relations.${r.key}`)}</button>
            ))}
          </div>
          <FieldError text={err('relation')} />
        </div>
      )}
      <label className="f">{t('site.register.fields.nameAr')}
        <input type="text" autoComplete={isLead ? 'name' : 'off'} placeholder={t('site.register.fields.nameArPlaceholder')} {...field('name_ar')} />
        <FieldError text={err('name_ar')} />
      </label>
      <div className="f" role="group" aria-label={t('site.register.fields.residence')}>
        <div className="seg">
          <button type="button" aria-pressed={!visitor} onClick={() => onChange({ resident: true })}>{t('site.register.fields.resident')}</button>
          <button type="button" aria-pressed={visitor} onClick={() => { onChange({ resident: false, qid: '' }); clearError(prefix + 'qid'); setFromQid(null) }}>{t('site.register.fields.visitor')}</button>
        </div>
      </div>
      {!visitor && (
        <label className="f">{t('site.register.fields.qid')}
          <input type="text" inputMode="numeric" dir="ltr" autoComplete="off" maxLength={14} placeholder={t('site.register.fields.qidPlaceholder')} value={person.qid} aria-invalid={!!err('qid')} onChange={(e) => onQid(e.target.value)} />
          {fromQid && <span className="smart" role="status">{t('site.register.fields.qidRead', { what: fromQid })}</span>}
          <FieldError text={err('qid')} />
        </label>
      )}
      <div className="pair">
        <label className="f"><span className="lbl">{t('site.register.fields.nationality')} {scanned('nationality')}</span>
          <input type="text" list="nationalities" autoComplete="off" placeholder={t('site.register.fields.nationalityPlaceholder')} {...field('nationality')} />
          <FieldError text={err('nationality')} />
        </label>
        <div className="f" role="group" aria-label={t('site.register.fields.gender')}>{t('site.register.fields.gender')}
          <div className="seg">
            <button type="button" aria-pressed={person.gender === 'male'} onClick={() => { onChange({ gender: 'male' }); clearError(prefix + 'gender') }}>{t('site.register.fields.male')}</button>
            <button type="button" aria-pressed={person.gender === 'female'} onClick={() => { onChange({ gender: 'female' }); clearError(prefix + 'gender') }}>{t('site.register.fields.female')}</button>
          </div>
          <FieldError text={err('gender')} />
        </div>
      </div>
      <datalist id="nationalities">{NATIONALITIES.map((n) => <option key={n} value={n} />)}</datalist>
      <DateField label={t('site.register.fields.birth')} badge={scanned('birth')} value={person.birth} onChange={(birth) => { onChange({ birth }); clearError(prefix + 'birth_date') }} fromYear={1930} toYear={Number(departDate.slice(0, 4))} newestFirst error={err('birth_date')} />
      <label className="check"><input type="checkbox" checked={person.needs_assistance} onChange={(e) => onChange({ needs_assistance: e.target.checked })} /><span>{isLead ? t('site.register.fields.assistLead') : t('site.register.fields.assistOther')}</span></label>
    </div>
  )
}

function ContactFields(props: Omit<FieldProps, 'prefix'>) {
  const { person, onChange } = props
  const { err, field, t } = useField({ ...props, prefix: '' })
  const visitor = person.resident === false
  return (
    <div className="person">
      <label className="f">{visitor ? t('site.register.fields.phoneVisitor') : t('site.register.fields.phone')}
        {visitor
          ? <input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="+20 100 123 4567" {...field('phone')} />
          : <span className="tel"><input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="5550 0147" {...field('phone')} /><i dir="ltr">+974</i></span>}
        <span className="reg-hint">{visitor ? t('site.register.fields.phoneVisitorHint') : t('site.register.fields.phoneHint')}</span>
        <FieldError text={err('phone')} />
      </label>
      <label className="check"><input type="checkbox" checked={person.has_whatsapp} onChange={(e) => onChange({ has_whatsapp: e.target.checked })} /><span>{t('site.register.fields.whatsapp')}</span></label>
      <div className="reg-label">{t('site.register.fields.emergency')} <small>{t('site.register.fields.optional')}</small></div>
      <label className="f">{t('site.register.fields.emergencyName')}
        <input type="text" autoComplete="off" placeholder={t('site.register.fields.emergencyNamePlaceholder')} {...field('emergency_name')} />
        <FieldError text={err('emergency_name')} />
      </label>
      <label className="f">{t('site.register.fields.emergencyPhone')}
        <span className="tel"><input type="tel" dir="ltr" inputMode="tel" autoComplete="off" placeholder="5550 0148" {...field('emergency_phone')} /><i dir="ltr">+974</i></span>
        <FieldError text={err('emergency_phone')} />
      </label>
    </div>
  )
}

function Success({ done, pay, onNew }: { done: Done; pay: Props['pay']; onNew: () => void }) {
  const { t, fmt } = useT()
  const wa = `https://wa.me/${pay.phone.replace(/\D/g, '')}?text=${encodeURIComponent(t('site.register.done.waText', { number: done.number }))}`
  return (
    <main className="reg done step">
      <div className="done-head">
        <span className="done-tick" aria-hidden><svg width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 23l7 7 14-16" /></svg></span>
        <h1 className="h">{t('site.register.done.title')}</h1>
        <p>{t('site.register.done.numberIs')}</p>
        <div className="h done-number" dir="ltr">{done.number}</div>
        {done.discount && <p className="reg-hint">{t(done.discount.kind === 'group' ? 'site.register.done.groupApplied' : 'site.register.done.codeApplied', { amount: fmt.money(done.discount.amount) })}</p>}
        {done.coupon === 'refused' && <p className="reg-hint">{t('site.register.done.codeRefused')}</p>}
        {!!done.credit && <p className="reg-hint">{t('site.register.done.credit', { amount: fmt.money(done.credit) })}</p>}
      </div>
      {done.amount != null ? (
        <div className="next-card">
          <small>{t('site.register.done.next')}</small>
          <strong className="h">{t('site.register.done.payToHold')}</strong>
          <ol>
            <li>{rich(t('site.register.done.step1'))}</li>
            <li>{rich(t('site.register.done.step2', { amount: fmt.money(done.amount), cr: pay.cr }))}</li>
            <li>{rich(t('site.register.done.step3', { company: pay.companyEn }))}</li>
            <li>{t('site.register.done.step4')}</li>
          </ol>
          <p>{t('site.register.done.orCash')} {done.holdHours ? t('site.register.done.held', { hold: holdWords(t, done.holdHours) }) : t('site.register.done.coordinate')}</p>
          <Link className="btn gold" href="/pay">{t('site.register.done.allPay')}</Link>
        </div>
      ) : (
        <div className="next-card"><small>{t('site.register.done.next')}</small><strong className="h">{t('site.register.done.waitTitle')}</strong><p>{t('site.register.done.waitText')}</p></div>
      )}
      <div className="done-pair">
        {done.pilgrims?.length ? <a className="back" href="#docs">{t('site.register.done.uploadDocs')}</a> : null}
        <Link className="back" href="/portal">{t('common.actions.myBooking')}</Link>
      </div>
      <Link className="back wide" href="/portal/papers/confirmation">{t('site.register.done.confirmPrint')}</Link>
      <a className="back wide" href={wa}>{t('site.register.done.sendNumber')}</a>
      {pay.channel && <a className="channel-link" href={pay.channel} target="_blank" rel="noopener noreferrer">{t('site.register.done.channel')}</a>}
      <p className="reg-hint center">{t('site.register.done.followHint')}</p>
      {done.pilgrims?.length ? <div id="docs"><DocumentUploads bookingId={done.bookingId} accessCode={done.accessCode} pilgrims={done.pilgrims} /></div> : null}
      <button type="button" className="linkish" onClick={onNew}>{t('site.register.done.another')}</button>
    </main>
  )
}

/** What staff see after entering a booking at the office: the number to pass on, and where to go next. */
function OfficeSuccess({ done, phone, onNew }: { done: Done; phone: string; onNew: () => void }) {
  const { t, fmt } = useT()
  const raw = (phone ?? '').replace(/\D/g, '')
  const digits = raw.length === 8 ? `974${raw}` : raw
  const text = t('site.register.office.text', { number: done.number }) + (done.amount != null ? t('site.register.office.amount', { amount: fmt.money(done.amount) }) : '')
  return (
    <main className="reg done step">
      <div className="done-head">
        <svg aria-hidden width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#14402F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="32" r="28" /><path d="M20 33l8 8 16-18" /></svg>
        <h1 className="h">{t('site.register.office.title')}</h1>
        <div className="h done-number" dir="ltr">{done.number}</div>
      </div>
      <p className="reg-hint center">{t('site.register.office.hint')}</p>
      {digits && <a className="btn wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">{t('site.register.office.send')}</a>}
      <Link className="back wide" href={`/admin/papers/${done.bookingId}/confirmation`}>{t('site.register.office.print')}</Link>
      <Link className="back wide" href={`/admin/bookings/${done.bookingId}`}>{t('site.register.office.open')}</Link>
      <button type="button" className="back wide" onClick={onNew}>{t('site.register.done.another')}</button>
    </main>
  )
}
