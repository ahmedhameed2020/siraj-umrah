'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CopyButton } from '@/components/CopyButton'
import { money, roomsLabel } from '@/lib/format'
import { NATIONALITIES, readQid } from '@/lib/qid'
import type { RegistrationResult } from '@/lib/registration'
import { ageOn, passportOk, quote, type PriceTable, type Service } from '@/lib/rules'
import { MAX_COMPANIONS, cleanPerson, personErrors, type PersonInput, type RegistrationInput } from '@/lib/validation'
import { DateField, emptyDate, isoDate, type DateParts } from './DateField'
import { DocumentUploads } from './DocumentUploads'

interface PersonDraft {
  name_ar: string; name_en: string; nationality: string; gender: '' | 'male' | 'female'
  birth: DateParts; resident: boolean; qid: string; passport_no: string; expiry: DateParts
  phone: string; has_whatsapp: boolean; emergency_name: string; emergency_phone: string; needs_assistance: boolean; relation: string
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
  pay: { phone: string; cr: string; companyEn: string }
}
type Errors = Record<string, string>
type Done = Extract<RegistrationResult, { ok: true }> & { service: Service; holdHours: number | null; leadPhone?: string }

/** "48 ساعة", "3 أيام": the payment deadline in words. */
const holdWords = (hours: number) => (hours % 24 === 0 && hours > 48 ? (hours === 168 ? 'أسبوعًا' : `${hours / 24} أيام`) : `${hours} ساعة`)

const DRAFT_STORE = 'siraj.register.v1'
const DONE_STORE = 'siraj.register.done'
const ADULT_AGE = 18
const STEPS = ['اختر الخدمة', 'بياناتك', 'المرافقون', 'الدفع والتأكيد']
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

export function RegisterForm({ trip, prices, seatsLeft, today, initialService, guard, pay, office }: Props) {
  const DRAFT_KEY = office ? `${DRAFT_STORE}.office` : DRAFT_STORE
  const DONE_KEY = office ? `${DONE_STORE}.office` : DONE_STORE
  const full = seatsLeft <= 0
  const fresh = (): Draft => ({
    service: full ? 'visa_only' : initialService ?? '',
    payMethod: '', lead: emptyPerson(), companions: [], acceptedTerms: false,
  })
  const [draft, setDraft] = useState<Draft>(fresh)
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Errors>({})
  const [editing, setEditing] = useState<number | null>(null)
  const [resumed, setResumed] = useState(false)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<{ text: string; login?: boolean; reload?: boolean } | null>(null)
  const trap = useRef<HTMLInputElement>(null)
  const [done, setDone] = useState<Done | null>(null)
  const ready = useRef(false)
  const top = useRef<HTMLDivElement>(null)

  // Resume an unfinished form, or a finished one whose code the pilgrim has not noted down yet.
  useEffect(() => {
    const finished = load<Done>(DONE_KEY, true)
    if (finished) setDone(finished)
    const saved = load<{ tripId: string; draft: Draft; step: number }>(DRAFT_KEY)
    if (!finished && saved?.tripId === trip.id && saved.draft?.lead) {
      setDraft({ ...saved.draft, service: full ? 'visa_only' : initialService ?? saved.draft.service, acceptedTerms: false })
      setStep(Math.min(saved.step ?? 0, 2))
      setResumed(true)
    }
    ready.current = true
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { if (ready.current && !done) store(DRAFT_KEY, { tripId: trip.id, draft, step }) }, [draft, step, done, trip.id])

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const setLead = (patch: Partial<PersonDraft>) => setDraft((d) => ({ ...d, lead: { ...d.lead, ...patch } }))
  const setCompanion = (i: number, patch: Partial<PersonDraft>) =>
    setDraft((d) => ({ ...d, companions: d.companions.map((c, n) => (n === i ? { ...c, ...patch } : c)) }))
  const clearError = (key: string) => setErrors((e) => { if (!(key in e)) return e; const { [key]: _, ...rest } = e; return rest })

  const people = [draft.lead, ...draft.companions]
  const priced = useMemo(() => {
    if (!draft.service) return null
    const births = people.map((p) => isoDate(p.birth) || '1980-01-01')
    return quote(prices, draft.service, undefined, births, trip.departDate)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.service, JSON.stringify(people.map((p) => p.birth)), prices, trip.departDate])
  const tooMany = !!priced && priced.seats > seatsLeft && draft.service !== 'visa_only'

  function stepErrors(n: number): Errors {
    const found: Errors = {}
    if (n === 0) {
      if (!draft.service) found.service = 'اختر الخدمة التي تريدها'
    }
    if (n === 1) {
      const lead = toInput(draft.lead)
      Object.assign(found, personErrors(lead, true, today))
      if (!found.birth_date && ageOn(lead.birth_date, trip.departDate) < ADULT_AGE) found.birth_date = 'صاحب الحجز لازم يكون 18 سنة أو أكثر. سجّل باسم وليّ الأمر وأضف الصغير كمرافق.'
    }
    if (n === 2) {
      const seen = new Set([toInput(draft.lead).passport_no])
      draft.companions.forEach((c, i) => {
        const input = toInput(c)
        for (const [k, v] of Object.entries(personErrors(input, false, today))) found[`companions.${i}.${k}`] = v
        if (input.passport_no && seen.has(input.passport_no)) found[`companions.${i}.passport_no`] = 'رقم الجواز مكرر في هذا الطلب'
        seen.add(input.passport_no)
      })
      if (tooMany) found.companions = `المتبقي في الرحلة ${seatsLeft} مقعد فقط. اتصل بنا لنرتّب لكم.`
    }
    if (n === 3) {
      if (!draft.payMethod) found.payMethod = 'اختر طريقة الدفع'
      if (!draft.acceptedTerms) found.acceptedTerms = 'يلزم الموافقة على الشروط لإتمام التسجيل'
    }
    return found
  }

  function show(found: Errors, at: number) {
    setErrors(found); setStep(at)
    const first = Object.keys(found)[0]
    const companion = /^companions\.(\d+)\./.exec(first ?? '')
    if (companion) setEditing(Number(companion[1]))
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>('[aria-invalid="true"], .field-error')
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (el.matches('input,select,button')) el.focus({ preventScroll: true }) }
    })
  }
  function go(to: number) {
    setErrors({}); setProblem(null); setStep(to); setEditing(null)
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  function next() {
    const found = stepErrors(step)
    if (Object.keys(found).length) return show(found, step)
    if (step < 3) return go(step + 1)
    void submit()
  }

  async function submit() {
    setSending(true); setProblem(null)
    const body: RegistrationInput = {
      tripId: trip.id, service: draft.service as Service,
      payMethod: draft.payMethod as 'fawran' | 'cash', lead: toInput(draft.lead), companions: draft.companions.map(toInput), acceptedTerms: true,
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
        const keys = Object.keys(result.fields)
        if (!keys.length) setProblem({ text: 'تعذّر إرسال الطلب. راجع البيانات وحاول مرة أخرى.' })
        else show(result.fields, keys.some((k) => k.startsWith('companions.')) ? 2 : keys.some((k) => ['service', 'roomType'].includes(k)) ? 0 : keys.some((k) => ['payMethod', 'acceptedTerms'].includes(k)) ? 3 : 1)
      } else if (result.error === 'duplicate_passport') setProblem({ text: 'أحد أرقام الجوازات مسجّل في هذه الرحلة من قبل. إن كان حجزك، ادخل لمتابعته.', login: true })
      else if (result.error === 'trip_full') setProblem({ text: 'اكتملت مقاعد هذه الرحلة قبل إتمام حجزك. اتصل بنا لنرى ما يمكن ترتيبه.' })
      else setProblem({ text: 'أُغلق التسجيل في هذه الرحلة. اتصل بنا للاستفسار.' })
    } catch {
      setProblem({ text: 'لم نستطع الوصول إلى الخادم. تأكد من الإنترنت ثم اضغط «تأكيد الحجز» مرة أخرى؛ بياناتك محفوظة.' })
    } finally { setSending(false) }
  }

  function restart() { store(DRAFT_KEY, null); setDraft(fresh()); setStep(0); setErrors({}); setResumed(false); setEditing(null) }

  if (done && office) return <OfficeSuccess done={done} phone={done.leadPhone ?? draft.lead.phone} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />
  if (done) return <Success done={done} pay={pay} onNew={() => { store(DONE_KEY, null, true); setDone(null); restart() }} />

  const perPerson = (i: number) => priced?.people[i]
  const visaOnly = draft.service === 'visa_only'

  return (
    <main className="reg" ref={top}>
      <p className="reg-kicker">رحلة {trip.dates} · الخطوة {step + 1} من {STEPS.length}</p>
      <h1 className="h">{STEPS[step]}</h1>
      <div className="reg-bars" aria-hidden>{STEPS.map((_, i) => <span key={i} className={i <= step ? 'on' : ''} />)}</div>

      {resumed && step < 3 && (
        <p className="reg-resume">أكملنا من حيث توقفت. <button type="button" onClick={restart}>ابدأ من جديد</button></p>
      )}

      {step === 0 && (
        <div className="step" key="s0">
          {full && <p className="reg-warn" role="status">اكتملت مقاعد هذه الرحلة. يمكنك طلب «تأشيرة فقط»، أو الاتصال بنا.</p>}
          {(['trip', 'trip_visa', 'visa_only'] as Service[]).map((s) => {
            const cheapest = prices.rooms[0]
            const price = s === 'visa_only' ? 'أرخص وأسرع' : cheapest ? `${new Set(prices.rooms.map((r) => r.price_no_visa)).size > 1 ? 'من ' : ''}${money(s === 'trip' ? cheapest.price_no_visa : cheapest.price_with_visa)} ريال` : ''
            const note = s === 'trip' ? 'للمواطنين ومن لديه تأشيرة سارية' : s === 'trip_visa' ? 'للمقيمين، والحملة تتولى استخراج التأشيرة' : 'لمن يسافر بسيارته أو بترتيبه الخاص'
            const off = full && s !== 'visa_only'
            return (
              <button key={s} type="button" className="opt" disabled={off} aria-pressed={draft.service === s} onClick={() => { set({ service: s }); clearError('service') }}>
                <span className="opt-row"><strong>{SERVICE_NAMES[s]}</strong><strong className="opt-price">{price}</strong></span>
                <span className="opt-note">{note}</span>
              </button>
            )
          })}
          <FieldError text={errors.service} />
          {draft.service && !visaOnly && <p className="reg-hint">السعر شامل النقل والسكن. السكن في {roomsLabel(prices.rooms.map((r) => r.room_type))} مشتركة، ويحدد مكتب الحملة غرفتك.</p>}
          {visaOnly && <p className="reg-hint">خدمة التأشيرة فقط لا تشمل الحافلة ولا السكن. نستخرج لك تأشيرة العمرة ونرسلها على واتساب، والسعر نؤكده لك عند التواصل.</p>}
        </div>
      )}

      {step === 1 && (
        <div className="step" key="s1">
          <PersonFields person={draft.lead} onChange={setLead} errors={errors} prefix="" isLead departDate={trip.departDate} clearError={clearError} />
        </div>
      )}

      {step === 2 && (
        <div className="step" key="s2">
          <p className="reg-hint">هل يسافر معك أحد من أهلك؟ أضف كل مرافق هنا ليكون معك في الحافلة والغرفة نفسها. وإن كنت وحدك اضغط «التالي».</p>
          {draft.companions.map((c, i) => {
            const open = editing === i
            const cost = perPerson(i + 1)
            const hasError = Object.keys(errors).some((k) => k.startsWith(`companions.${i}.`))
            return (
              <div key={i} className={`comp${hasError ? ' bad' : ''}`}>
                <div className="comp-head">
                  <div>
                    <strong>{c.name_ar || `مرافق ${i + 1}`}</strong>
                    <span>{[c.relation, cost?.price != null ? `${money(cost.price)} ريال` : null, cost && !cost.takesSeat && !visaOnly ? 'بدون مقعد' : null].filter(Boolean).join(' · ')}</span>
                  </div>
                  <div className="comp-actions">
                    <button type="button" onClick={() => setEditing(open ? null : i)}>{open ? 'تم' : 'تعديل'}</button>
                    <button type="button" className="danger" onClick={() => { set({ companions: draft.companions.filter((_, n) => n !== i) }); setEditing(null); setErrors({}) }}>حذف</button>
                  </div>
                </div>
                {open && <PersonFields person={c} onChange={(patch) => setCompanion(i, patch)} errors={errors} prefix={`companions.${i}.`} departDate={trip.departDate} clearError={clearError} />}
              </div>
            )
          })}
          {draft.companions.length < MAX_COMPANIONS && (
            <button type="button" className="back add" onClick={() => {
              set({ companions: [...draft.companions, { ...emptyPerson(), nationality: draft.lead.nationality }] })
              setEditing(draft.companions.length)
            }}>+ إضافة مرافق</button>
          )}
          <FieldError text={errors.companions} />
          <p className="reg-hint">الأطفال يُسجَّلون كمرافقين أيضًا.</p>
        </div>
      )}

      {step === 3 && (
        <div className="step" key="s3">
          <div className="summary">
            <div><span>الخدمة</span><strong>{SERVICE_NAMES[draft.service as Service]}</strong></div>
            {!visaOnly && <div><span>السكن</span><strong>شامل · يحدده المكتب</strong></div>}
            {people.map((p, i) => (
              <div key={i}><span>{p.name_ar || (i === 0 ? 'أنت' : `مرافق ${i}`)}</span><strong>{perPerson(i)?.price != null ? `${money(perPerson(i)!.price!)} ريال` : '—'}</strong></div>
            ))}
            <div className="total"><span>الإجمالي</span><strong className="h">{priced?.total != null ? `${money(priced.total)} ريال` : 'يُؤكَّد عند التواصل'}</strong></div>
          </div>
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
            <span>قرأت <Link href="/terms" target="_blank">شروط الحملة وسياسة الإلغاء</Link> وأوافق عليها.</span>
          </label>
          <FieldError text={errors.acceptedTerms} />
          {problem && <p className="reg-warn" role="alert">{problem.text} {problem.login && <Link href="/login">متابعة حجزي</Link>}{problem.reload && <button type="button" className="linkish" onClick={() => location.reload()}>تحديث الصفحة</button>}</p>}
          <div className="hp" aria-hidden="true"><label>Website<input ref={trap} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label></div>
        </div>
      )}

      <div className="reg-actions">
        {draft.service && step > 0 && step < 3 && (
          <div className="reg-total" aria-live="polite">
            <span>{people.length > 1 ? `${people.length} أفراد` : 'فرد واحد'}</span>
            <strong>{priced?.total != null ? `${money(priced.total)} ريال` : visaOnly ? 'السعر عند التواصل' : ''}</strong>
          </div>
        )}
        <div className="reg-buttons">
          {step > 0 && <button type="button" className="back" onClick={() => go(step - 1)} disabled={sending}>السابق</button>}
          <button type="button" className="btn" onClick={next} disabled={sending}>{sending ? 'جارٍ الإرسال…' : step === 3 ? 'تأكيد الحجز' : 'التالي'}</button>
        </div>
      </div>
    </main>
  )
}

function FieldError({ text }: { text?: string }) {
  return text ? <span className="field-error" role="alert">{text}</span> : null
}

function PersonFields({ person, onChange, errors, prefix, isLead = false, departDate, clearError }: {
  person: PersonDraft; onChange: (patch: Partial<PersonDraft>) => void; errors: Errors; prefix: string; isLead?: boolean; departDate: string; clearError: (key: string) => void
}) {
  const [fromQid, setFromQid] = useState<string | null>(null)
  const err = (key: string) => errors[prefix + key]
  const field = (key: keyof PersonDraft) => ({
    value: person[key] as string, 'aria-invalid': !!err(key),
    onChange: (e: { target: { value: string } }) => { onChange({ [key]: e.target.value } as Partial<PersonDraft>); clearError(prefix + key) },
  })
  const expiry = isoDate(person.expiry)
  const expiryShort = !!expiry && !passportOk(expiry, departDate)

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

  const visitor = person.resident === false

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
      <div className="f" role="group" aria-label="الإقامة">
        <div className="seg">
          <button type="button" aria-pressed={!visitor} onClick={() => onChange({ resident: true })}>مقيم في قطر</button>
          <button type="button" aria-pressed={visitor} onClick={() => { onChange({ resident: false, qid: '' }); clearError(prefix + 'qid'); setFromQid(null) }}>زائر بدون إقامة</button>
        </div>
        {visitor && <span className="reg-hint">تمام، يكفي جواز السفر. سجّل بياناتك كما في الجواز.</span>}
      </div>
      <label className="f">الاسم الكامل بالعربية
        <input type="text" autoComplete={isLead ? 'name' : 'off'} placeholder="كما في البطاقة الشخصية" {...field('name_ar')} />
        <FieldError text={err('name_ar')} />
      </label>
      <label className="f">الاسم بالإنجليزية كما في الجواز
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="FULL NAME AS IN PASSPORT" className="upper" {...field('name_en')} />
        <FieldError text={err('name_en')} />
      </label>
      {!visitor && (
        <label className="f">رقم البطاقة الشخصية القطرية
          <input type="text" inputMode="numeric" dir="ltr" autoComplete="off" maxLength={14} placeholder="11 رقمًا" value={person.qid} aria-invalid={!!err('qid')} onChange={(e) => onQid(e.target.value)} />
          {fromQid && <span className="smart" role="status">✓ قرأنا من رقم البطاقة: {fromQid}</span>}
          <FieldError text={err('qid')} />
        </label>
      )}
      <div className="pair">
        <label className="f">الجنسية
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
      <DateField label="تاريخ الميلاد" value={person.birth} onChange={(birth) => { onChange({ birth }); clearError(prefix + 'birth_date') }} fromYear={1930} toYear={Number(departDate.slice(0, 4))} newestFirst error={err('birth_date')} />
      <label className="f">رقم الجواز
        <input type="text" dir="ltr" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="upper" {...field('passport_no')} />
        <FieldError text={err('passport_no')} />
      </label>
      <DateField label="تاريخ انتهاء الجواز" value={person.expiry} onChange={(expiry) => { onChange({ expiry }); clearError(prefix + 'passport_expiry') }} fromYear={Number(departDate.slice(0, 4))} toYear={Number(departDate.slice(0, 4)) + 11} error={err('passport_expiry')} />
      {expiryShort
        ? <p className="reg-warn" role="alert">هذا الجواز ينتهي قبل مرور 6 أشهر على موعد السفر، وقد لا تُقبل به تأشيرة العمرة. جدّد الجواز أولًا، أو أكمل التسجيل وسنتواصل معك.</p>
        : !expiry && <p className="reg-hint">يجب أن يكون الجواز ساريًا 6 أشهر على الأقل من تاريخ السفر.</p>}
      {isLead && (
        <>
          <label className="f">{visitor ? 'رقم للتواصل' : 'رقم الجوال'}
            {visitor
              ? <input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="+20 100 123 4567" {...field('phone')} />
              : <span className="tel"><input type="tel" dir="ltr" inputMode="tel" autoComplete="tel" placeholder="5550 0147" {...field('phone')} /><i dir="ltr">+974</i></span>}
            {visitor && <span className="reg-hint">رقمك مع مفتاح الدولة، أو رقم قريبك في قطر (8 أرقام).</span>}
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
        </>
      )}
      <label className="check"><input type="checkbox" checked={person.needs_assistance} onChange={(e) => onChange({ needs_assistance: e.target.checked })} /><span>{isLead ? 'أحتاج' : 'يحتاج'} كرسيًّا متحركًا أو مساعدة في التنقل</span></label>
    </div>
  )
}

function Success({ done, pay, onNew }: { done: Done; pay: Props['pay']; onNew: () => void }) {
  const code = `${done.accessCode.slice(0, 3)} ${done.accessCode.slice(3)}`
  const wa = `https://wa.me/${pay.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`السلام عليكم، سجّلت في حملة سراج الحرمين. رقم الحجز: ${done.number}`)}`
  return (
    <main className="reg done step">
      <div className="done-head">
        <svg aria-hidden width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#14402F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="32" r="28" /><path d="M20 33l8 8 16-18" /></svg>
        <h1 className="h">تم تسجيلك، تقبّل الله منك</h1>
        <p>رقم حجزك</p>
        <div className="h done-number" dir="ltr">{done.number}</div>
      </div>
      <div className="done-code">
        <div><strong>رمز الدخول لمتابعة حجزك</strong><span>احتفظ به. يظهر مرة واحدة، وتدخل به مع رقم بطاقتك أو جوازك.</span></div>
        <div className="code-row"><b dir="ltr">{code}</b><CopyButton value={done.accessCode} /></div>
      </div>
      {done.amount != null ? (
        <div className="done-box">
          <strong>لإتمام الحجز عبر «فورًا»</strong>
          <ol>
            <li>افتح «فورًا» في تطبيق بنكك واختر <strong>الأعمال أو الشركات</strong>.</li>
            <li>حوّل <strong>{money(done.amount)} ريال</strong> إلى السجل التجاري <strong dir="ltr">{pay.cr}</strong>.</li>
            <li>تأكد أن الاسم الظاهر: <strong dir="ltr">{pay.companyEn}</strong></li>
            <li>أرسل صورة الإيصال مع رقم الحجز على واتساب.</li>
          </ol>
          <p>أو ادفع نقدًا في مكتب الحملة. {done.holdHours ? `المقعد محجوز لك ${holdWords(done.holdHours)}، ودفع عربون يثبّته.` : 'سنتواصل معك لتنسيق موعد الدفع.'} <Link href="/pay">كل طرق الدفع</Link></p>
        </div>
      ) : (
        <div className="done-box"><strong>الخطوة التالية</strong><p>سنتواصل معك على واتساب لتأكيد سعر التأشيرة وموعد استلامها.</p></div>
      )}
      {done.pilgrims?.length ? <DocumentUploads bookingId={done.bookingId} accessCode={done.accessCode} pilgrims={done.pilgrims} /> : null}
      <a className="btn wide" href={wa}>أرسل رقم الحجز على واتساب</a>
      <Link className="back wide" href="/portal">متابعة حجزي</Link>
      <p className="reg-hint center">صوّر هذه الشاشة الآن لتحتفظ برقم الحجز ورمز الدخول.</p>
      <button type="button" className="linkish" onClick={onNew}>تسجيل حجز آخر</button>
    </main>
  )
}

/** What staff see after entering a booking at the office: the number, the pilgrim's code to pass on, and where to go next. */
function OfficeSuccess({ done, phone, onNew }: { done: Done; phone: string; onNew: () => void }) {
  const code = `${done.accessCode.slice(0, 3)} ${done.accessCode.slice(3)}`
  const raw = (phone ?? '').replace(/\D/g, '')
  const digits = raw.length === 8 ? `974${raw}` : raw
  const text = `السلام عليكم، تم تسجيل حجزكم في حملة سراج الحرمين.\nرقم الحجز: ${done.number}\nرمز الدخول: ${done.accessCode}\nتابعوا حجزكم من sirajumrah.com/login برقم البطاقة أو الجواز مع الرمز.${done.amount != null ? `\nالمبلغ: ${money(done.amount)} ريال.` : ''}`
  return (
    <main className="reg done step">
      <div className="done-head">
        <svg aria-hidden width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="#14402F" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="32" r="28" /><path d="M20 33l8 8 16-18" /></svg>
        <h1 className="h">تم تسجيل الحجز</h1>
        <div className="h done-number" dir="ltr">{done.number}</div>
      </div>
      <div className="done-code">
        <div><strong>رمز دخول المعتمر</strong><span>يظهر الآن فقط. أرسله له ليتابع حجزه ويرفع مستنداته.</span></div>
        <div className="code-row"><b dir="ltr">{code}</b><CopyButton value={done.accessCode} /></div>
      </div>
      {digits && <a className="btn wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">أرسل الرقم والرمز على واتساب</a>}
      <Link className="back wide" href={`/admin/bookings/${done.bookingId}`}>افتح الحجز</Link>
      <button type="button" className="back wide" onClick={onNew}>تسجيل حجز آخر</button>
    </main>
  )
}
