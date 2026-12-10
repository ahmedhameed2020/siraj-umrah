import { featureState } from '@/lib/features'
import Link from 'next/link'
import { ConnectorStart } from '@/components/ConnectorStart'
import { VisaFilter } from '@/components/VisaFilter'
import { KIND_NAMES, type DocumentKind } from '@/lib/documents'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, dayMonth } from '@/lib/format'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { permissionsOf } from '@/lib/permissions'
import { tripProgress } from '@/lib/pipeline'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate } from '@/lib/trips'
import { VISA_DETAIL_NAMES, getVisaDetails, missingVisaDetails } from '@/lib/visaDetails'
import { APP_STATUS_NAMES, ERROR_NAMES, REJECT_NAMES, applicationsForTrip, attemptsOf, sweepStale } from '@/lib/visaApps'
import { SECTIONS, SECTION_NAMES, visaCentre, type Entry, type Section } from '@/lib/visaCentre'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'مركز التأشيرات' }

const DONE: Record<string, string> = {
  queued: 'أُضيفوا إلى طابور العمل.', submitted: 'سُجّل التقديم.', failed: 'سُجّل أن التقديم تعذّر، والسبب ظاهر على بطاقته. يمكن المحاولة مرة أخرى.', uncertain: 'سُجّلت النتيجة «غير مؤكد». لن يُعاد إرسالها حتى يحسمها أحد.',
  resolved: 'حُسمت النتيجة.', renewed: 'مُدّد وقت التقديم عشر دقائق.', released: 'حُرّر الطلب وعاد إلى الطابور.', issued: 'سُجّلت التأشيرة صادرة، وانتقلت إلى «بانتظار المطابقة».', rejected: 'سُجّل الرفض.', withdrawn: 'سُحب الطلب من الطابور.',
  bulk: 'سُجّلت الردود.',
}
const ERRORS: Record<string, string> = {
  none: 'اختر معتمرًا واحدًا على الأقل.', state: 'تغيّرت حالة الطلب قبل حفظك. راجع الصفحة.', locked: 'شخص آخر يقدّم هذا الطلب الآن.',
  invalid: 'راجع البيانات: رقم التأشيرة حروف وأرقام فقط.', forbidden: 'ليست لديك صلاحية هذه الخطوة.', not_found: 'الطلب غير موجود.', uncertain: 'نتيجة هذا الطلب غير مؤكدة. احسمها أولًا.',
}
/** The stages, grouped the way the office works through them, on one route. */
const GROUPS: { name: string; sections: Section[] }[] = [
  { name: 'قبل التقديم', sections: ['missing', 'ready'] },
  { name: 'عند البوابة', sections: ['processing', 'submitted'] },
  { name: 'بعد الرد', sections: ['matching', 'issued', 'rejected'] },
]
const ACTION: Partial<Record<Section, string>> = { processing: 'سجّل التقديم', submitted: 'سجّل الرد', matching: 'طابق الصورة', issued: 'التفاصيل', rejected: 'التفاصيل', missing: 'التفاصيل' }
const DAY = 86_400_000

/** How long an application has waited in its stage, with the shade that says whether that is too long. */
function age(e: Entry, now: number): { label: string; tone: 'ok' | 'wait' | 'late' } | null {
  if (!e.app) return null
  const days = Math.max(0, Math.floor((now - Date.parse(e.app.updated_at)) / DAY))
  const label = days === 0 ? 'اليوم' : days === 1 ? 'يوم' : days === 2 ? 'يومان' : `${days} أيام`
  return days >= 5 ? { label: `${label}، متأخر`, tone: 'late' } : { label, tone: days >= 3 ? 'wait' : 'ok' }
}

export default async function VisaCentrePage({ searchParams }: { searchParams: Promise<{ trip?: string; bus?: string; s?: string; open?: string; done?: string; error?: string; skipped?: string; n?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const perms = await permissionsOf(db, staff)
  const flags = await featureState(db)
  if (!flags.visaCentre) return (
    <main className="adm-main"><header className="adm-top"><div><h1 className="h">مركز التأشيرات</h1></div></header>
      <p className="adm-empty">مركز التأشيرات غير مفعّل. أزرار التأشيرة في صفحة كل حجز تعمل كالمعتاد.</p>
      {staff.role === 'admin' && <form method="post" action="/admin/do/feature-visa"><input type="hidden" name="on" value="1" /><button className="btn">تفعيل مركز التأشيرات</button></form>}
    </main>)
  if (!perms.has('visa.view')) return <main className="adm-main"><p className="adm-empty">ليست لديك صلاحية مركز التأشيرات.</p></main>
  const q = await searchParams
  const [trip, trips] = await Promise.all([pickTrip(db, qatarDate(new Date()), q.trip), listTrips(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">مركز التأشيرات</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const now = new Date()
  await sweepStale(db, now)
  const [rows, apps] = await Promise.all([tripProgress(db, trip.id), applicationsForTrip(db, trip.id)])
  const bus = q.bus && /^\d{1,2}$/.test(q.bus) ? Number(q.bus) : null
  const { sections, buses } = visaCentre(rows, apps, bus)
  const total = SECTIONS.reduce((n, s) => n + sections[s].length, 0)
  const firstWithPeople = SECTIONS.find((s) => sections[s].length > 0) ?? 'ready'
  const section: Section = SECTIONS.includes(q.s as Section) ? (q.s as Section) : firstWithPeople
  const link = (o: { s?: string; bus?: number | null; open?: string | null }) => {
    const p = new URLSearchParams({ trip: trip.id, ...(o.bus ?? bus) != null ? { bus: String(o.bus ?? bus) } : {}, s: o.s ?? section })
    if (o.open) p.set('open', o.open)
    return `/admin/visa?${p}`
  }
  const back = link({})
  const uncertainCount = sections.processing.filter((e) => e.app?.status === 'uncertain').length
  const stamp = now.getTime()
  // Within a stage: anything unclear first, then whoever has waited longest.
  const list = [...sections[section]].sort((a, b) =>
    Number(b.app?.status === 'uncertain') - Number(a.app?.status === 'uncertain') || (a.app?.updated_at ?? '').localeCompare(b.app?.updated_at ?? ''))
  const issued = sections.issued.length + sections.matching.length
  const gone = sections.submitted.length + issued + sections.rejected.length
  const progress = total ? Math.round((gone / total) * 100) : 0
  const batches = [...new Set(list.map((e) => e.app?.batch_name).filter((b): b is string => !!b))]
  const verify = perms.has('visa.verify')
  const bulkReady = verify && sections.submitted.some((e) => e.app?.reference)
  const [templates, settings] = await Promise.all([getTemplates(db), getSettings(db)])
  const tpl = (k: string) => templates.find((t) => t.key === k)?.body
  /** The WhatsApp message this pilgrim's family should get at this stage, ready to send from the office phone. */
  const message = (e: Entry): { label: string; href: string } | null => {
    if (!e.row.lead_phone) return null
    const key = e.row.visa === 'issued' ? 'visa_issued' : e.row.docs === 'unclear' ? 'doc_unclear' : e.row.docs === 'missing' ? 'docs_missing' : null
    const body = key && tpl(key)
    if (!body) return null
    const text = renderTemplate(body, { 'الاسم': e.row.lead_name, 'رقم_الحجز': e.row.number, 'الرحلة': trip.name, 'تاريخ_السفر': dayLabel(trip.depart_date), 'رقم_المكتب': settings.phone ?? '', 'مكان_التجمع': settings.meeting_point ?? '' })
    return { label: key === 'visa_issued' ? 'بشّره على واتساب' : 'اطلب المستند على واتساب', href: whatsappLink(e.row.lead_phone, text) }
  }
  const open = q.open ? Object.values(sections).flat().find((e) => e.row.pilgrim_id === q.open) ?? null : null

  return (
    <main className="adm-main visa-centre">
      <header className="adm-top visa-head">
        <div><h1 className="h">مركز التأشيرات</h1><p>{trip.name}، {dateRange(trip.depart_date, trip.return_date)}</p></div>
        <div className="adm-top-acts">
          {(staff.role === 'admin' || staff.role === 'booking') && <Link className={bulkReady || total === 0 ? 'back' : 'btn'} href={`/admin/passports?trip=${trip.id}`}>قراءة جوازات دفعة واحدة</Link>}
          <Link className="back" href={`/admin/visa/report?trip=${trip.id}`}>الدفعات والأرقام</Link>
          {bulkReady && <Link className="btn" href={`/admin/visa/bulk?trip=${trip.id}`}>سجّل الردود دفعة واحدة</Link>}
          <details className="visa-more">
            <summary className="back" aria-label="خيارات المركز"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg></summary>
            <div>
              <Link href="/admin/pilot">ملاحظات التجربة</Link>
              {staff.role === 'admin' && <form method="post" action="/admin/do/feature-visa"><input type="hidden" name="on" value="0" /><button type="submit">إيقاف المركز مؤقتًا</button></form>}
            </div>
          </details>
        </div>
      </header>
      {q.done && DONE[q.done] && <p className="adm-ok" role="status">{q.done === 'bulk' && q.n ? `سُجّل ${q.n} من الردود.` : DONE[q.done]}{q.skipped ? ` لم يُسجَّل ${q.skipped}.` : ''}</p>}
      {q.error && ERRORS[q.error] && <p className="reg-warn" role="alert">{ERRORS[q.error]}</p>}

      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin/visa?trip=${t.id}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name}، {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      {buses.length > 0 && (
        <nav className="adm-trips" aria-label="الحافلة">
          <Link href={`/admin/visa?${new URLSearchParams({ trip: trip.id, s: section })}`} className="chip" aria-current={bus == null ? 'true' : undefined}>كل الحافلات</Link>
          {buses.map((b) => <Link key={b} href={link({ bus: b })} className="chip" aria-current={bus === b ? 'true' : undefined}>حافلة {b}</Link>)}
        </nav>
      )}

      {total === 0 ? (
        <section className="visa-empty">
          <svg width="220" height="34" viewBox="0 0 260 40" aria-hidden="true"><path d="M10 20 C 70 4, 120 36, 180 18 S 240 14, 250 20" fill="none" stroke="#E2CF9A" strokeWidth="2" strokeDasharray="4 6" /><circle cx="250" cy="20" r="7" fill="#fff" stroke="#A8842C" strokeWidth="2" /><circle cx="130" cy="20" r="6" fill="#fff" stroke="#E2CF9A" strokeWidth="2" /><circle cx="10" cy="20" r="6" fill="#fff" stroke="#E2CF9A" strokeWidth="2" /></svg>
          <h2>لا أحد في هذه الرحلة طلب التأشيرة بعد</h2>
          <p>كل الحجوزات الحالية في الرحلة بدون تأشيرة. أي حجز يشمل التأشيرة يظهر هنا تلقائيًا، ويبدأ من «ناقص» حتى تكتمل مستنداته.</p>
          {(staff.role === 'admin' || staff.role === 'booking') && <Link className="btn" href={`/admin/passports?trip=${trip.id}`}>اقرأ جوازات دفعة واحدة</Link>}
        </section>
      ) : (
        <>
          <section className="visa-route" aria-label="مسار الطلبات">
            <div className="visa-route-head">
              <p>صدرت <b>{issued}</b> من {total} تأشيرات</p>
            </div>
            <div className="visa-thread" aria-hidden="true"><i style={{ width: `${progress}%` }} /></div>
            <div className="visa-groups">
              {GROUPS.map((g) => (
                <div key={g.name} className="visa-group" style={{ flexGrow: g.sections.length }}>
                  <span className={`visa-station${g.sections.some((s) => sections[s].length) ? ' on' : ''}`} aria-hidden="true" />
                  <small>{g.name}</small>
                  <nav className="visa-tabs" aria-label={g.name}>
                    {g.sections.map((s) => (
                      <Link key={s} href={link({ s })} replace scroll={false} aria-current={s === section ? 'page' : undefined} className={`vt vt-${s}${sections[s].length ? '' : ' zero'}`}>
                        <b>{sections[s].length}</b><span>{SECTION_NAMES[s]}</span>
                      </Link>
                    ))}
                  </nav>
                </div>
              ))}
            </div>
          </section>

          {uncertainCount > 0 && (
            <p className="visa-alert" role="status">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
              <span>{uncertainCount === 1 ? 'طلب واحد تقديمه غير مؤكد' : `${uncertainCount} طلبات تقديمها غير مؤكد`}. ابحث عنه في البوابة قبل إعادة التقديم حتى لا يتكرر.</span>
              <Link href={link({ s: 'processing' })}>راجعه الآن</Link>
            </p>
          )}

          <div className={`visa-work${open ? ' with-open' : ''}`}>
            <section className="visa-panel" aria-label={SECTION_NAMES[section]}>
              <div className="visa-panel-head">
                <h2>{SECTION_NAMES[section]} <small>{list.length} معتمرين</small></h2>
                {list.length > 3 && <VisaFilter batches={batches} />}
              </div>
              {list.length === 0 && <p className="visa-none">لا أحد في «{SECTION_NAMES[section]}» الآن.</p>}

              {section === 'ready' && list.length > 0 && (
                <form method="post" action="/admin/visa/do" className="visa-queue">
                  <input type="hidden" name="op" value="prepare" /><input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="back" value={back} />
                  <ul className="visa-list" id="visa-rows">
                    {list.map((e) => (
                      <li key={e.row.pilgrim_id} data-row data-q={`${e.row.name_ar} ${e.row.number}`} data-batch="">
                        <label className="visa-pick"><input type="checkbox" name="pilgrim" value={e.row.pilgrim_id} defaultChecked disabled={!perms.has('visa.prepare')} aria-label={`حدد ${e.row.name_ar}`} />
                          <Person e={e} /></label>
                      </li>
                    ))}
                  </ul>
                  {perms.has('visa.prepare') && (
                    <div className="visa-bar">
                      <label className="f">اسم الدفعة <small>اختياري، مثل: دفعة الأحد صباحًا</small><input name="batch" type="text" maxLength={80} /></label>
                      <button className="btn" type="submit">أضف المحددين إلى طابور العمل</button>
                    </div>
                  )}
                </form>
              )}

              {section !== 'ready' && list.length > 0 && (
                <ul className="visa-list visa-rows" id="visa-rows">
                  {list.map((e) => {
                    const ag = age(e, stamp)
                    const isOpen = open?.row.pilgrim_id === e.row.pilgrim_id
                    return (
                      <li key={e.row.pilgrim_id} data-row data-q={`${e.row.name_ar} ${e.row.number} ${e.app?.reference ?? ''}`} data-batch={e.app?.batch_name ?? ''} className={`${isOpen ? 'open' : ''}${e.app?.status === 'uncertain' ? ' warn' : ''}`}>
                        <Link className="visa-name" href={`${link({ open: e.row.pilgrim_id })}#visa-open`} scroll={false}><Person e={e} /></Link>
                        {ag ? <span className={`visa-age ${ag.tone}`}>{ag.label}</span> : (() => { const m = message(e); return m ? <a className="visa-wa" href={m.href} target="_blank" rel="noreferrer" aria-label={`${m.label}: ${e.row.lead_name}`}><WaIcon />{m.label}</a> : <span /> })()}
                        {section === 'matching'
                          ? <Link className="back sm" href={`/admin/bookings/${e.row.booking_id}?tab=docs`}>طابق الصورة</Link>
                          : <Link className="back sm" href={`${link({ open: e.row.pilgrim_id })}#visa-open`} scroll={false}>{e.app?.status === 'uncertain' ? 'احسم الحالة' : ACTION[section] ?? 'التفاصيل'}</Link>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {open && <Drawer e={open} msg={message(open)} close={link({})} back={`${link({ open: open.row.pilgrim_id })}`} perms={perms} meId={staff.id} connector={flags.connector} />}
          </div>
        </>
      )}
    </main>
  )
}

function Person({ e }: { e: Entry }) {
  const a = e.app
  const lastError = a && (a.status === 'failed' || a.status === 'queued') && a.error_category && a.error_category in ERROR_NAMES
  return (
    <span className="visa-person">
      <b>{e.row.name_ar}</b>
      <small>
        {e.row.number}
        {e.row.bus_no != null && `، حافلة ${e.row.bus_no}`}
        {a && `، ${APP_STATUS_NAMES[a.status]}`}
        {a?.batch_name && `، ${a.batch_name}`}
        {a?.reference && <>، مرجع <span dir="ltr">{a.reference}</span></>}
        {a?.visa_no && <>، تأشيرة <span dir="ltr">{a.visa_no}</span></>}
        {a?.status === 'submitting' && a.lock_name && `، يقدّمه ${a.lock_name}`}
        {a?.status === 'rejected' && a.error_category && `، ${REJECT_NAMES[a.error_category as keyof typeof REJECT_NAMES] ?? ''}`}
        {e.why && `، ${e.why}`}
      </small>
      {lastError && <small className="visa-note">تعذّر التقديم: {ERROR_NAMES[a.error_category as keyof typeof ERROR_NAMES]}{a.error_note ? `، ${a.error_note}` : ''}</small>}
      {a?.status !== 'failed' && a?.status !== 'queued' && a?.error_note && <small className="visa-note">{a.error_note}</small>}
    </span>
  )
}

const EVENTS: Record<string, string> = {
  queued: 'أُضيف إلى طابور العمل', claimed: 'بدأ تقديمه', renewed: 'مُدّد وقت التقديم', released: 'حُرّر وعاد إلى الطابور', submitted: 'قُدِّم في البوابة',
  uncertain: 'سُجّل «غير مؤكد»', failed: 'تعذّر التقديم', resolved_submitted: 'حُسم: وصل الطلب', resolved_not_submitted: 'حُسم: لم يصل', issued: 'صدرت التأشيرة',
  rejected: 'رُفضت', withdrawn: 'سُحب من الطابور', expired: 'انتهى وقت التقديم', late_result: 'وصلت نتيجة متأخرة',
}
const when = (iso: string) => new Date(iso).toLocaleString('ar-QA-u-nu-latn', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Qatar' })

async function Drawer({ e, msg, close, back, perms, meId, connector }: { e: Entry; msg: { label: string; href: string } | null; close: string; back: string; perms: Set<string>; meId: string; connector: boolean }) {
  const db = await getDb()
  const [p, docs, log, vd] = await Promise.all([
    db.first<{ name_en: string; passport_no: string; passport_expiry: string; nationality: string }>('SELECT name_en, passport_no, passport_expiry, nationality FROM pilgrims WHERE id = ?', e.row.pilgrim_id),
    db.all<{ id: string; kind: DocumentKind; status: string }>("SELECT id, kind, status FROM documents WHERE pilgrim_id = ? AND kind IN ('passport', 'photo', 'visa') ORDER BY CASE kind WHEN 'passport' THEN 0 WHEN 'photo' THEN 1 ELSE 2 END", e.row.pilgrim_id),
    e.app ? attemptsOf(db, e.app.id) : Promise.resolve([]),
    getVisaDetails(db, e.row.pilgrim_id),
  ])
  const vdMissing = missingVisaDetails(vd)
  const STATUS: Record<string, string> = { uploaded: 'للمراجعة', accepted: 'مقبول', unclear: 'غير واضح' }
  return (
    <aside className="visa-drawer" id="visa-open" aria-label={`تفاصيل ${e.row.name_ar}`}>
      <div className="visa-drawer-head">
        <div><h2>{e.row.name_ar}</h2><p>{p?.name_en}، <Link href={`/admin/bookings/${e.row.booking_id}`}>حجز {e.row.number}</Link></p></div>
        <Link className="visa-close" href={close} scroll={false} aria-label="أغلق التفاصيل"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg></Link>
      </div>
      {docs.length > 0 && (
        <div className="visa-docs">
          {docs.map((d) => (
            <a key={d.id} href={`/admin/documents/${d.id}`} target="_blank" rel="noopener">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/admin/documents/${d.id}`} alt={KIND_NAMES[d.kind]} loading="lazy" />
              <span>{KIND_NAMES[d.kind].replace('صورة ', '')}<small className={d.status}>{STATUS[d.status] ?? d.status}</small></span>
            </a>
          ))}
        </div>
      )}
      <dl className="visa-facts">
        <dt>الجواز</dt><dd dir="ltr">{p?.passport_no || 'ناقص'}{p?.passport_expiry ? `، ${p.passport_expiry}` : ''}</dd>
        <dt>الجنسية</dt><dd>{p?.nationality || 'ناقصة'}</dd>
        {e.app?.reference && <><dt>المرجع</dt><dd dir="ltr">{e.app.reference}</dd></>}
        {e.app?.visa_no && <><dt>التأشيرة</dt><dd dir="ltr">{e.app.visa_no}</dd></>}
        {e.why && <><dt>الملاحظة</dt><dd>{e.why}</dd></>}
        <dt>بيانات النموذج</dt>
        <dd><Link href={`/admin/pilgrims/${e.row.pilgrim_id}#visa-details`}>{vdMissing.length ? `ناقص ${vdMissing.length}: ${vdMissing.slice(0, 3).map((f) => VISA_DETAIL_NAMES[f]).join('، ')}${vdMissing.length > 3 ? '…' : ''}` : 'مكتملة'}</Link></dd>
      </dl>
      {msg && <a className="visa-wa big" href={msg.href} target="_blank" rel="noreferrer"><WaIcon />{msg.label}<small>إلى {e.row.lead_name}</small></a>}
      <Actions e={e} back={back} perms={perms} meId={meId} connector={connector} />
      {log.length > 0 && (
        <div className="visa-log">
          <h3>ما حدث</h3>
          <ol>
            {[...log].reverse().map((t, i) => <li key={i}><span>{EVENTS[t.event] ?? t.event}</span><small>{when(t.created_at)}{t.staff_name ? `، ${t.staff_name}` : t.source === 'connector' ? '، الموصل' : ''}</small></li>)}
          </ol>
        </div>
      )}
    </aside>
  )
}

function Hidden({ op, id, back }: { op: string; id: string; back: string }) {
  return <><input type="hidden" name="op" value={op} /><input type="hidden" name="appId" value={id} /><input type="hidden" name="back" value={back} /></>
}

function Actions({ e, back, perms, meId, connector }: { e: Entry; back: string; perms: Set<string>; meId: string; connector: boolean }) {
  const a = e.app
  if (e.row.visa === 'issued') return <Link className="back" href={`/admin/bookings/${e.row.booking_id}?tab=docs`}>طابق صورة التأشيرة</Link>
  if (!a) return null
  const submit = perms.has('visa.submit'), verify = perms.has('visa.verify'), prepare = perms.has('visa.prepare')
  if ((a.status === 'queued' || a.status === 'failed' || (a.status === 'submitting' && a.lock_by === meId)) && submit) {
    return (
      <fieldset className="visa-decide">
        <legend>نتيجة التقديم</legend>
        {connector && a.status !== 'submitting' && <ConnectorStart appId={a.id} />}
        {a.status === 'submitting' && (
          <div className="visa-lock">
            <small>تقدّمه أنت حتى {a.lock_until ? new Date(a.lock_until).toLocaleTimeString('ar-QA-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Qatar' }) : ''}. إن لم تُرسل شيئًا بعد، حرّره ليعود إلى الطابور.</small>
            <form method="post" action="/admin/visa/lock"><input type="hidden" name="op" value="renew" /><input type="hidden" name="appId" value={a.id} /><input type="hidden" name="back" value={back} /><button className="back sm" type="submit">مدّد الوقت</button></form>
            <form method="post" action="/admin/visa/lock"><input type="hidden" name="op" value="release" /><input type="hidden" name="appId" value={a.id} /><input type="hidden" name="back" value={back} /><button className="back sm" type="submit">لم أرسل شيئًا، حرّره</button></form>
          </div>
        )}
        <details name="visa-choice" open>
          <summary>تم التقديم</summary>
          <form method="post" action="/admin/visa/do">
            <Hidden op="submitted" id={a.id} back={back} />
            <label className="f">رقم الطلب في البوابة <small>إن ظهر</small><input name="reference" type="text" dir="ltr" maxLength={60} /></label>
            <button className="btn" type="submit">سجّل التقديم</button>
          </form>
        </details>
        <details name="visa-choice">
          <summary>تعذّر قبل الإرسال</summary>
          <form method="post" action="/admin/visa/do">
            <Hidden op="failed" id={a.id} back={back} />
            <label className="f">السبب<select name="category" defaultValue="data">{Object.entries(ERROR_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="f">ملاحظة <small>قصيرة، بلا أرقام جوازات</small><input name="note" type="text" maxLength={300} /></label>
            <button className="back" type="submit">سجّل التعذّر</button>
          </form>
        </details>
        <details name="visa-choice">
          <summary>لا أعرف إن وصل</summary>
          <form method="post" action="/admin/visa/do">
            <Hidden op="uncertain" id={a.id} back={back} />
            <p className="reg-hint">يُعلَّم «غير مؤكد» ولا يُرسل مرة أخرى حتى يتأكد أحد من البوابة.</p>
            <button className="back" type="submit">سجّل «غير مؤكد»</button>
          </form>
        </details>
        {prepare && a.status !== 'submitting' && (
          <form method="post" action="/admin/visa/do" className="visa-withdraw"><Hidden op="withdraw" id={a.id} back={back} /><button className="adm-link danger" type="submit">اسحبه من الطابور</button></form>
        )}
      </fieldset>
    )
  }
  if ((a.status === 'queued' || a.status === 'failed') && prepare) {
    // Someone who prepares but does not submit can still take a mistaken entry out of the queue.
    return <form method="post" action="/admin/visa/do" className="visa-withdraw"><Hidden op="withdraw" id={a.id} back={back} /><button className="adm-link danger" type="submit">اسحبه من الطابور</button></form>
  }
  if (a.status === 'uncertain' && submit) {
    return (
      <fieldset className="visa-decide warn">
        <legend>احسم النتيجة</legend>
        <p className="reg-hint">افتح البوابة وتأكد بنفسك قبل الحسم. لن يُرسل الطلب مرة أخرى إلا إذا اخترت «لم يصل».</p>
        <form method="post" action="/admin/visa/do">
          <Hidden op="resolve-submitted" id={a.id} back={back} />
          <label className="f">رقم الطلب <small>إن وجد</small><input name="reference" type="text" dir="ltr" maxLength={60} /></label>
          <button className="btn" type="submit">وصل الطلب</button>
        </form>
        <form method="post" action="/admin/visa/do"><Hidden op="resolve-not" id={a.id} back={back} /><button className="back" type="submit">لم يصل، أعده إلى الطابور</button></form>
      </fieldset>
    )
  }
  if (a.status === 'submitted' && verify) {
    return (
      <fieldset className="visa-decide">
        <legend>رد البوابة</legend>
        <details name="visa-choice" open>
          <summary>صدرت</summary>
          <form method="post" action="/admin/visa/do">
            <Hidden op="issued" id={a.id} back={back} />
            <label className="f">رقم التأشيرة<input name="visaNo" type="text" dir="ltr" maxLength={30} required /></label>
            <button className="btn" type="submit">سجّل التأشيرة صادرة</button>
          </form>
        </details>
        <details name="visa-choice">
          <summary>رُفضت</summary>
          <form method="post" action="/admin/visa/do">
            <Hidden op="rejected" id={a.id} back={back} />
            <label className="f">سبب الرفض<select name="category" defaultValue="documents">{Object.entries(REJECT_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="f">ملاحظة<input name="note" type="text" maxLength={300} /></label>
            <button className="back danger" type="submit">سجّل الرفض</button>
          </form>
        </details>
      </fieldset>
    )
  }
  return null
}

function WaIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5.1 5.1 0 0 0 1.1 2.7 11.6 11.6 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .2-1.2c-.1-.1-.3-.2-.5-.3Z" /></svg>
}
