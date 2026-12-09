'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { money, roomsLabel } from '@/lib/format'
import { NATIONALITIES, readQid } from '@/lib/qid'
import type { RegistrationResult } from '@/lib/registration'
import { ageOn, passportOk, quote, type PriceTable, type Service } from '@/lib/rules'
import { MAX_COMPANIONS, cleanPerson, personErrors, type PersonInput, type RegistrationInput } from '@/lib/validation'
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
  trip: { id: string; departDate: string; dates: string; holdHours: number | null }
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

/** "48 ساعة", "3 أيام": the payment deadline in words. */
const holdWords = (hours: number) => (hours % 24 === 0 && hours > 48 ? (hours === 168 ? 'أسبوعًا' : `${hours / 24} أيام`) : `${hours} ساعة`)

const DRAFT_STORE = 'siraj.register.v1'
const DONE_STORE = 'siraj.register.done'
const ADULT_AGE = 18
const RELATIONS: { label: string; gender: 'male' | 'female' }[] = [
  { label: 'زوجة', gender: 'female' }, { label: 'زوج', gender: 'male' }, { label: 'ابن', gender: 'male' }, { label: 'ابنة', gender: 'female' },
  { label: 'أب', gender: 'male' }, { label: 'أم', gender: 'female' }, { label: 'أخ', gender: 'male' }, { label: 'أخت', gender: 'female' },
  { label: 'قريب', gender: 'male' }, { label: 'صديق', gender: 'male' },
]
const SERVICE_NAMES: Record<Service, string> = { trip: 'الرحلة بدون تأشيرة', trip_visa: 'الرحلة شاملة التأشيرة', visa_only: 'تأشيرة فقط' }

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
          ? { text: `خصم المجموعة (${money(g)} ريال) يوفّر لك أكثر من الكود (${money(out.amount)} ريال)، فأبقيناه.` }
          : { text: out.from !== undefined ? `دعوة من ${out.from || 'صديقك'}: خصم ${money(out.amount)} ريال.` : `طُبّق الكود ${out.code}: خصم ${money(out.amount)} ريال.` })
      } else {
        setCoupon(null)
        setCodeMsg({ bad: true, text: out.blocked ? `جرّبت أكوادًا كثيرة. حاول بعد ${out.retryMinutes ?? 15} دقيقة.` : 'الكود غير صالح لهذا الحجز.' })
      }
    } catch {
      setCodeMsg({ bad: true, text: 'تعذّر التحقق من الكود. تأكد من الإنترنت وحاول مرة أخرى.' })
    } finally { setChecking(false) }
  }
  // A code that came with the ad's link is checked as soon as the pilgrim reaches the review screen.
  const autoChecked = useRef(false)
  useEffect(() => {
    if (screen.kind === 'review' && initialCode && !autoChecked.current && priced?.total != null) { autoChecked.current = true; void tryCode() }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen.kind, priced?.total])
  const tooMany = !!priced && priced.seats > seatsLeft && !visaOnly
  const who = (i: number) => (i === 0 ? 'أنت' : people[i]?.relation || `المرافق ${i}`)
  const keyOf = (i: number) => (i === 0 ? '' : `companions.${i - 1}.`)

  /** Every problem in the whole form, keyed as the server keys them. */
  function allErrors(): Errors {
    const found: Errors = {}
    if (!draft.service) found.service = 'اختر الخدمة التي تريدها'
    const lead = toInput(draft.lead)
    Object.assign(found, personErrors(lead, true, today))
    if (!found.birth_date && ageOn(lead.birth_date, trip.departDate) < ADULT_AGE) found.birth_date = 'صاحب الحجز لازم يكون 18 سنة أو أكثر. سجّل باسم وليّ الأمر وأضف الصغير كمرافق.'
    const seen = new Set([lead.passport_no])
    draft.companions.forEach((c, i) => {
      const input = toInput(c)
      for (const [k, v] of Object.entries(personErrors(input, false, today))) found[`companions.${i}.${k}`] = v
      if (input.passport_no && seen.has(input.passport_no)) found[`companions.${i}.passport_no`] = 'رقم الجواز مكرر في هذا الطلب'
      seen.add(input.passport_no)
    })
    if (tooMany) found.companions = `المتبقي في الرحلة ${seatsLeft} مقعد فقط. اتصل بنا لنرتّب لكم.`
    if (!draft.payMethod) found.payMethod = 'اختر طريقة الدفع'
    if (!draft.acceptedTerms) found.acceptedTerms = 'يلزم الموافقة على الشروط لإتمام التسجيل'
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
          result.reason === 'rate' ? { text: `سُجّلت عدة حجوزات من هذا الجهاز خلال وقت قصير. حاول بعد ${result.retryMinutes && result.retryMinutes > 90 ? 'عدة ساعات' : `${result.retryMinutes ?? 60} دقيقة`}، أو اتصل بنا لنسجّل لك.` }
          : result.reason === 'retry' ? { text: 'لحظة من فضلك، ثم اضغط «تأكيد الحجز» مرة أخرى.' }
          : { text: 'مرّ وقت طويل على فتح الصفحة. حدّثها ثم أكّد الحجز؛ بياناتك محفوظة.', reload: true })
      } else if (result.ok) {
        const finished = { ...result, service: body.service, holdHours: trip.holdHours, leadPhone: body.lead.phone ?? '' }
        store(DONE_KEY, finished, true); store(DRAFT_KEY, null)
        setDone(finished); window.scrollTo({ top: 0 })
      } else if (result.error === 'invalid') {
        const at = firstScreenWith(screens, result.fields)
        if (at < 0) setProblem({ text: 'تعذّر إرسال الطلب. راجع البيانات وحاول مرة أخرى.' })
        else show(result.fields, at)
      } else if (result.error === 'duplicate_passport') setProblem({ text: 'أحد أرقام الجوازات مسجّل في هذه الرحلة من قبل. إن كان حجزك، ادخل لمتابعته.', login: true })
      else if (result.error === 'trip_full') setProblem({ text: 'اكتملت مقاعد هذه الرحلة قبل إتمام حجزك. اتصل بنا لنرى ما يمكن ترتيبه.' })
      else setProblem({ text: 'أُغلق التسجيل في هذه الرحلة. اتصل بنا للاستفسار.' })
    } catch {
      setProblem({ text: 'لم نستطع الوصول إلى الخادم. تأكد من الإنترنت ثم اضغط «تأكيد الحجز» مرة أخرى؛ بياناتك محفوظة.' })
    } finally { setSending(false) }
  }

  function restart() { store(DRAFT_KEY, null); setDraft(fresh()); setStep(0); setErrors({}); setResumed(false); setRemoved(null) }

  if (done && office) return <OfficeSuccess done={done} phone={done.leadPhone ?? draft.lead.phone} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />
  if (done) return <Success done={done} pay={pay} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />

  const perPerson = (i: number) => priced?.people[i]
  const person = 'person' in screen ? screen.person : -1
  const p = person >= 0 ? people[person] : null
  const title = screen.kind === 'service' ? 'اختر خدمتك'
    : screen.kind === 'review' ? 'راجع وأكّد'
    : screen.kind === 'contact' ? 'كيف نتواصل معك؟'
    : screen.kind === 'passport' ? (person === 0 ? 'جواز سفرك' : `جواز ${who(person)}`)
    : person === 0 ? 'بياناتك' : `بيانات ${p?.name_ar.split(' ')[0] || who(person)}`
  const pct = Math.round((step / (screens.length - 1)) * 100)
  const beforeReview = screens[step + 1]?.kind === 'review'

  return (
    <main className="reg" ref={top}>
      <div className="reg-top">
        <p className="reg-kicker">رحلة {trip.dates}</p>
        <div className="reg-progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدّم التسجيل"><span style={{ width: `${Math.max(4, pct)}%` }} /></div>
        {person >= 0 && people.length > 1 && (
          <div className="reg-people" aria-label="المسافرون">
            {people.map((_, i) => <span key={i} className={i === person ? 'on' : i < person ? 'past' : ''}>{i < person && '✓ '}{who(i)}</span>)}
          </div>
        )}
        <h1 className="h">{title}</h1>
      </div>

      {resumed && screen.kind !== 'review' && (
        <p className="reg-resume">أكملنا من حيث توقفت. <button type="button" onClick={restart}>ابدأ من جديد</button></p>
      )}

      <div className={`step ${dir}`} key={screen.id}>
        {screen.kind === 'service' && (
          <>
            {full && <p className="reg-warn" role="status">اكتملت مقاعد هذه الرحلة. يمكنك طلب «تأشيرة فقط»، أو الاتصال بنا.</p>}
            {(['trip', 'trip_visa', 'visa_only'] as Service[]).map((s) => {
              const cheapest = prices.rooms[0]
              const price = s === 'visa_only' ? 'السعر عند التواصل' : cheapest ? `${new Set(prices.rooms.map((r) => r.price_no_visa)).size > 1 ? 'من ' : ''}${money(s === 'trip' ? cheapest.price_no_visa : cheapest.price_with_visa)} ريال` : ''
              const note = s === 'trip' ? 'الحافلة والسكن، لمن معه تأشيرة أو لا يحتاجها' : s === 'trip_visa' ? 'الحافلة والسكن، ونستخرج لك التأشيرة' : 'نستخرج لك التأشيرة فقط: عمرة أو سياحة أو زيارة'
              const off = full && s !== 'visa_only'
              return (
                <button key={s} type="button" className="opt" disabled={off} aria-pressed={draft.service === s} onClick={() => { set({ service: s }); clearError('service') }}>
                  <span className="opt-row"><strong>{SERVICE_NAMES[s]}</strong><span className="opt-price">{price}</span></span>
                  <span className="opt-note">{note}</span>
                </button>
              )
            })}
            <FieldError text={errors.service} />
            <div className="count">
              <div><strong>{visaOnly ? 'كم شخصًا يحتاج التأشيرة؟' : 'كم شخصًا سيسافر؟'}</strong><span>أنت ومن معك من أهلك، والأطفال أيضًا</span></div>
              <div className="stepper">
                <button type="button" aria-label="أقل" disabled={people.length <= 1} onClick={() => setCount(people.length - 1)}>−</button>
                <output aria-live="polite">{people.length}</output>
                <button type="button" aria-label="أكثر" disabled={people.length >= 1 + MAX_COMPANIONS} onClick={() => setCount(people.length + 1)}>+</button>
              </div>
            </div>
            {removed && <p className="reg-resume">حذفنا بيانات {removed.name_ar || 'المرافق'}. <button type="button" onClick={() => setCount(people.length + 1)}>تراجع</button></p>}
            <FieldError text={errors.companions} />
            {draft.service && !visaOnly && <p className="reg-hint">السعر شامل الحافلة والسكن في {roomsLabel(prices.rooms.map((r) => r.room_type))} مشتركة، ويحدد مكتب الحملة غرفتك. الأطفال لهم سعر خاص.</p>}
            {visaOnly && <p className="reg-hint">لا تشمل الحافلة ولا السكن. نرسل لك التأشيرة على واتساب، ونؤكد السعر عند التواصل.</p>}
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
              <div><span>الخدمة</span><strong>{SERVICE_NAMES[draft.service as Service]}</strong></div>
              {people.map((pp, i) => (
                <div key={i} className="sum-person">
                  <span><b>{pp.name_ar || who(i)}</b><small>{i === 0 ? 'صاحب الحجز' : pp.relation || `مرافق ${i}`}{perPerson(i) && !perPerson(i)!.takesSeat && !visaOnly ? ' · بدون مقعد' : ''}</small></span>
                  <strong>{perPerson(i)?.price != null ? `${money(perPerson(i)!.price!)} ريال` : '—'}</strong>
                  <button type="button" className="linkish" onClick={() => go(screens.findIndex((s) => s.id === `passport.${i}`))}>تعديل</button>
                </div>
              ))}
              {discount && priced?.total != null && (
                <div className="sum-discount"><span>{discount.kind === 'group' ? `خصم المجموعة (${priced.seats} × ${group!.off})` : coupon!.from !== undefined ? `خصم الدعوة` : `كود ${coupon!.code}`}</span><strong>− {money(discount.amount)} ريال</strong></div>
              )}
              <div className="total"><span>الإجمالي</span><strong className="h">{finalTotal != null ? `${money(finalTotal)} ريال` : 'يُؤكَّد عند التواصل'}</strong></div>
            </div>
            {priced?.total != null && (
              <div className="reg-code">
                <label className="reg-label" htmlFor="reg-code">عندك كود خصم؟ <small>اختياري</small></label>
                <div className="reg-code-row">
                  <input id="reg-code" type="text" dir="ltr" inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={24}
                    value={codeText} onChange={(e) => { setCodeText(e.target.value); if (coupon) { setCoupon(null); setCodeMsg(null) } }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); tryCode() } }} />
                  <button type="button" className="back" onClick={tryCode} disabled={checking || !codeText.trim()}>{checking ? '…' : 'تطبيق'}</button>
                </div>
                {codeMsg && <p className={codeMsg.bad ? 'reg-warn' : 'reg-hint'} role="status">{codeMsg.text}</p>}
              </div>
            )}
            <div className="reg-label">طريقة الدفع</div>
            <button type="button" className="opt" aria-pressed={draft.payMethod === 'fawran'} onClick={() => { set({ payMethod: 'fawran' }); clearError('payMethod') }}>
              <strong>تحويل «فورًا»</strong><span className="opt-note">من تطبيق بنكك، ثم أرسل صورة الإيصال</span>
            </button>
            <button type="button" className="opt" aria-pressed={draft.payMethod === 'cash'} onClick={() => { set({ payMethod: 'cash' }); clearError('payMethod') }}>
              <strong>نقدًا في مكتب الحملة</strong><span className="opt-note">{visaOnly ? 'تدفع عند تأكيد السعر' : trip.holdHours ? `نحجز مقعدك ${holdWords(trip.holdHours)} حتى تدفع` : 'تدفع في المكتب، وننسّق معك الموعد'}</span>
            </button>
            <FieldError text={errors.payMethod} />
            <label className="check">
              <input type="checkbox" checked={draft.acceptedTerms} aria-invalid={!!errors.acceptedTerms} onChange={(e) => { set({ acceptedTerms: e.target.checked }); clearError('acceptedTerms') }} />
              <span>أقرّ بصحة بياناتي، وأعلم أن شروط الإلغاء والاسترداد يبلّغني بها مكتب الحملة وتُكتب في عقد الرحلة.</span>
            </label>
            <FieldError text={errors.acceptedTerms} />
            {problem && <p className="reg-warn" role="alert">{problem.text} {problem.login && <Link href="/login">متابعة حجزي</Link>}{problem.reload && <button type="button" className="linkish" onClick={() => location.reload()}>تحديث الصفحة</button>}</p>}
            <div className="hp" aria-hidden="true"><label>Website<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label></div>
          </>
        )}
      </div>

      <div className="reg-actions">
        {draft.service && screen.kind !== 'review' && (
          <div className="reg-total" aria-live="polite">
            <span>{people.length > 1 ? `${people.length} أشخاص` : 'شخص واحد'}</span>
            <strong>{finalTotal != null ? `${money(finalTotal)} ريال` : visaOnly ? 'السعر عند التواصل' : ''}</strong>
          </div>
        )}
        <div className="reg-buttons">
          {step > 0 && <button type="button" className="back" onClick={() => go(step - 1)} disabled={sending}>السابق</button>}
          <button type="button" className="btn" onClick={next} disabled={sending}>
            {sending ? 'جارٍ الإرسال…' : screen.kind === 'review' ? 'تأكيد الحجز' : beforeReview ? 'راجع الطلب' : 'التالي'}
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
  const scanned = (key: string) => (person.scanned?.includes(key) ? <span className="smart">✓ من الجواز</span> : null)
  return { err, field, scanned }
}

function PassportFields(props: FieldProps & { index: number; departDate: string; today: string; onScan: (r: MrzRead) => number }) {
  const { person, onChange, prefix, clearError, departDate, today, onScan } = props
  const { err, field, scanned } = useField(props)
  const expiry = isoDate(person.expiry)
  const expiryShort = !!expiry && !passportOk(expiry, departDate)
  return (
    <div className="person">
      <PassportScan today={today} onRead={onScan} />
      <div className="or"><span>أو اكتب البيانات</span></div>
      <label className="f"><span className="lbl">الاسم بالإنجليزية كما في الجواز {scanned('name_en')}</span>
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="FULL NAME AS IN PASSPORT" className="upper" {...field('name_en')} />
        <FieldError text={err('name_en')} />
      </label>
      <label className="f"><span className="lbl">رقم الجواز {scanned('passport_no')}</span>
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="upper" {...field('passport_no')} />
        <FieldError text={err('passport_no')} />
      </label>
      <DateField label="تاريخ انتهاء الجواز" badge={scanned('expiry')} value={person.expiry} onChange={(next) => { onChange({ expiry: next }); clearError(prefix + 'passport_expiry') }} fromYear={Number(departDate.slice(0, 4))} toYear={Number(departDate.slice(0, 4)) + 11} error={err('passport_expiry')} />
      {expiryShort
        ? <p className="reg-warn" role="alert">هذا الجواز ينتهي قبل مرور 6 أشهر على موعد السفر، وقد لا تُقبل به تأشيرة العمرة. جدّد الجواز أولًا، أو أكمل التسجيل وسنتواصل معك.</p>
        : !expiry && <p className="reg-hint">يجب أن يكون الجواز ساريًا 6 أشهر على الأقل من تاريخ السفر.</p>}
    </div>
  )
}

function IdentityFields(props: FieldProps & { isLead: boolean; departDate: string }) {
  const { person, onChange, prefix, clearError, isLead, departDate } = props
  const { err, field, scanned } = useField(props)
  const [fromQid, setFromQid] = useState<string | null>(null)
  const visitor = person.resident === false

  // The ID number already says when and where its holder was born: fill what is still empty.
  function onQid(value: string) {
    onChange({ qid: value }); clearError(prefix + 'qid')
    const read = readQid(value)
    if (!read) return setFromQid(null)
    const patch: Partial<PersonDraft> = {}
    const filled: string[] = []
    if (!person.birth.y) { patch.birth = { ...person.birth, y: String(read.birthYear) }; filled.push(`مواليد ${read.birthYear}`) }
    if (read.nationality && !person.nationality) { patch.nationality = read.nationality; filled.push(read.nationality) }
    if (filled.length) { onChange({ qid: value, ...patch }); setFromQid(filled.join(' · ')); clearError(prefix + 'nationality') }
  }

  return (
    <div className="person">
      {!isLead && (
        <div className="f" role="group" aria-label="صلة القرابة">
          صلة القرابة
          <div className="chips">
            {RELATIONS.map((r) => (
              <button key={r.label} type="button" className="chip" aria-pressed={person.relation === r.label}
                onClick={() => { onChange({ relation: r.label, gender: r.gender }); clearError(prefix + 'relation'); clearError(prefix + 'gender') }}>{r.label}</button>
            ))}
          </div>
          <FieldError text={err('relation')} />
        </div>
      )}
      <label className="f">الاسم الكامل بالعربية
        <input type="text" autoComplete={isLead ? 'name' : 'off'} placeholder="كما في البطاقة الشخصية" {...field('name_ar')} />
        <FieldError text={err('name_ar')} />
      </label>
      <div className="f" role="group" aria-label="الإقامة">
        <div className="seg">
          <button type="button" aria-pressed={!visitor} onClick={() => onChange({ resident: true })}>مقيم في قطر</button>
          <button type="button" aria-pressed={visitor} onClick={() => { onChange({ resident: false, qid: '' }); clearError(prefix + 'qid'); setFromQid(null) }}>زائر بدون إقامة</button>
        </div>
      </div>
      {!visitor && (
        <label className="f">رقم البطاقة الشخصية القطرية
          <input type="text" inputMode="numeric" dir="ltr" autoComplete="off" maxLength={14} placeholder="11 رقمًا" value={person.qid} aria-invalid={!!err('qid')} onChange={(e) => onQid(e.target.value)} />
          {fromQid && <span className="smart" role="status">✓ قرأنا من رقم البطاقة: {fromQid}</span>}
          <FieldError text={err('qid')} />
        </label>
      )}
      <div className="pair">
        <label className="f"><span className="lbl">الجنسية {scanned('nationality')}</span>
          <input type="text" list="nationalities" autoComplete="off" placeholder="اكتب أو اختر" {...field('nationality')} />
          <FieldError text={err('nationality')} />
        </label>
        <div className="f" role="group" aria-label="الجنس">الجنس
          <div className="seg">
            <button type="button" aria-pressed={person.gender === 'male'} onClick={() => { onChange({ gender: 'male' }); clearError(prefix + 'gender') }}>ذكر</button>
            <button type="button" aria-pressed={person.gender === 'female'} onClick={() => { onChange({ gender: 'female' }); clearError(prefix + 'gender') }}>أنثى</button>
          </div>
          <FieldError text={err('gender')} />
        </div>
      </div>
      <datalist id="nationalities">{NATIONALITIES.map((n) => <option key={n} value={n} />)}</datalist>
      <DateField label="تاريخ الميلاد" badge={scanned('birth')} value={person.birth} onChange={(birth) => { onChange({ birth }); clearError(prefix + 'birth_date') }} fromYear={1930} toYear={Number(departDate.slice(0, 4))} newestFirst error={err('birth_date')} />
      <label className="check"><input type="checkbox" checked={person.needs_assistance} onChange={(e) => onChange({ needs_assistance: e.target.checked })} /><span>{isLead ? 'أحتاج' : 'يحتاج'} كرسيًّا متحركًا أو مساعدة في التنقل</span></label>
    </div>
  )
}

function ContactFields(props: Omit<FieldProps, 'prefix'>) {
  const { person, onChange } = props
  const { err, field } = useField({ ...props, prefix: '' })
  const visitor = person.resident === false
  return (
    <div className="person">
      <label className="f">{visitor ? 'رقم للتواصل' : 'رقم الجوال'}
        {visitor
          ? <input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="+20 100 123 4567" {...field('phone')} />
          : <span className="tel"><input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="5550 0147" {...field('phone')} /><i dir="ltr">+974</i></span>}
        {visitor ? <span className="reg-hint">رقمك مع مفتاح الدولة، أو رقم قريبك في قطر (8 أرقام).</span> : <span className="reg-hint">به وبرقم بطاقتك أو جوازك تتابع حجزك لاحقًا.</span>}
        <FieldError text={err('phone')} />
      </label>
      <label className="check"><input type="checkbox" checked={person.has_whatsapp} onChange={(e) => onChange({ has_whatsapp: e.target.checked })} /><span>هذا الرقم عليه واتساب</span></label>
      <div className="reg-label">شخص نتصل به عند الطوارئ <small>اختياري</small></div>
      <label className="f">اسمه وصلة القرابة
        <input type="text" autoComplete="off" placeholder="مثال: أحمد (أخي)" {...field('emergency_name')} />
        <FieldError text={err('emergency_name')} />
      </label>
      <label className="f">رقم جواله
        <span className="tel"><input type="tel" dir="ltr" inputMode="tel" autoComplete="off" placeholder="5550 0148" {...field('emergency_phone')} /><i dir="ltr">+974</i></span>
        <FieldError text={err('emergency_phone')} />
      </label>
    </div>
  )
}

function Success({ done, pay, onNew }: { done: Done; pay: Props['pay']; onNew: () => void }) {
  const wa = `https://wa.me/${pay.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`السلام عليكم، سجّلت في حملة سراج الحرمين. رقم الحجز: ${done.number}`)}`
  return (
    <main className="reg done step">
      <div className="done-head">
        <span className="done-tick" aria-hidden><svg width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 23l7 7 14-16" /></svg></span>
        <h1 className="h">تقبّل الله منك</h1>
        <p>حجزك مسجّل، ورقمه</p>
        <div className="h done-number" dir="ltr">{done.number}</div>
        {done.discount && <p className="reg-hint">{done.discount.kind === 'group' ? 'طُبّق خصم المجموعة' : 'طُبّق كود الخصم'}: {money(done.discount.amount)} ريال.</p>}
        {done.coupon === 'refused' && <p className="reg-hint">لم يُطبَّق كود الخصم على هذا الحجز.</p>}
        {!!done.credit && <p className="reg-hint">خُصم من رصيد «ادعُ أهلك»: {money(done.credit)} ريال.</p>}
      </div>
      {done.amount != null ? (
        <div className="next-card">
          <small>خطوتك التالية</small>
          <strong className="h">ادفع لتثبيت مقعدك</strong>
          <ol>
            <li>افتح «فورًا» في تطبيق بنكك واختر <b>الأعمال أو الشركات</b>.</li>
            <li>حوّل <b>{money(done.amount)} ريال</b> إلى السجل التجاري <b dir="ltr">{pay.cr}</b>.</li>
            <li>تأكد أن الاسم الظاهر: <b dir="ltr">{pay.companyEn}</b></li>
            <li>أرسل صورة الإيصال مع رقم الحجز على واتساب.</li>
          </ol>
          <p>أو ادفع نقدًا في مكتب الحملة. {done.holdHours ? `المقعد محجوز لك ${holdWords(done.holdHours)}، ودفع عربون يثبّته.` : 'سنتواصل معك لتنسيق موعد الدفع.'}</p>
          <Link className="btn gold" href="/pay">كل طرق الدفع</Link>
        </div>
      ) : (
        <div className="next-card"><small>خطوتك التالية</small><strong className="h">ننتظر تواصلنا معك</strong><p>سنتواصل معك على واتساب لتأكيد سعر التأشيرة وموعد استلامها.</p></div>
      )}
      <div className="done-pair">
        {done.pilgrims?.length ? <a className="back" href="#docs">ارفع المستندات</a> : null}
        <Link className="back" href="/portal">متابعة حجزي</Link>
      </div>
      <Link className="back wide" href="/portal/papers/confirmation">تأكيد الحجز للطباعة أو الحفظ</Link>
      <a className="back wide" href={wa}>أرسل رقم الحجز على واتساب</a>
      {pay.channel && <a className="channel-link" href={pay.channel} target="_blank" rel="noopener noreferrer">تابع قناتنا على واتساب لمواعيد الرحلات القادمة</a>}
      <p className="reg-hint center">تتابع حجزك في أي وقت برقم بطاقتك أو جوازك مع رقم جوالك، بلا أي رمز. صوّر هذه الشاشة لتحتفظ برقم الحجز.</p>
      {done.pilgrims?.length ? <div id="docs"><DocumentUploads bookingId={done.bookingId} accessCode={done.accessCode} pilgrims={done.pilgrims} /></div> : null}
      <button type="button" className="linkish" onClick={onNew}>تسجيل حجز آخر</button>
    </main>
  )
}

/** What staff see after entering a booking at the office: the number to pass on, and where to go next. */
function OfficeSuccess({ done, phone, onNew }: { done: Done; phone: string; onNew: () => void }) {
  const raw = (phone ?? '').replace(/\D/g, '')
  const digits = raw.length === 8 ? `974${raw}` : raw
  const text = `السلام عليكم، تم تسجيل حجزكم في حملة سراج الحرمين.\nرقم الحجز: ${done.number}\nتابعوا حجزكم من sirajumrah.com/login برقم البطاقة أو الجواز مع رقم الجوال.${done.amount != null ? `\nالمبلغ: ${money(done.amount)} ريال.` : ''}`
  return (
    <main className="reg done step">
      <div className="done-head">
        <svg aria-hidden width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#14402F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="32" r="28" /><path d="M20 33l8 8 16-18" /></svg>
        <h1 className="h">تم تسجيل الحجز</h1>
        <div className="h done-number" dir="ltr">{done.number}</div>
      </div>
      <p className="reg-hint center">يتابع المعتمر حجزه برقم بطاقته أو جوازه مع رقم جواله، من غير أي رمز.</p>
      {digits && <a className="btn wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">أرسل رقم الحجز على واتساب</a>}
      <Link className="back wide" href={`/admin/papers/${done.bookingId}/confirmation`}>اطبع تأكيد الحجز</Link>
      <Link className="back wide" href={`/admin/bookings/${done.bookingId}`}>افتح الحجز</Link>
      <button type="button" className="back wide" onClick={onNew}>تسجيل حجز آخر</button>
    </main>
  )
}
