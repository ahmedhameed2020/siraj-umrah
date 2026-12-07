import { featureState } from '@/lib/features'
import Link from 'next/link'
import { ConnectorStart } from '@/components/ConnectorStart'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { permissionsOf } from '@/lib/permissions'
import { tripProgress } from '@/lib/pipeline'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'
import { APP_STATUS_NAMES, ERROR_NAMES, REJECT_NAMES, applicationsForTrip, sweepStale } from '@/lib/visaApps'
import { SECTIONS, SECTION_NAMES, visaCentre, type Entry, type Section } from '@/lib/visaCentre'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'مركز التأشيرات' }

const DONE: Record<string, string> = {
  queued: 'أُضيفوا إلى طابور العمل.', submitted: 'سُجّل التقديم.', failed: 'سُجّل أن التقديم تعذّر. يمكن المحاولة مرة أخرى.', uncertain: 'سُجّلت النتيجة «غير مؤكد». لن يُعاد إرسالها حتى يحسمها أحد.',
  resolved: 'حُسمت النتيجة.', renewed: 'مُدّد وقت التقديم عشر دقائق.', released: 'حُرّر الطلب وعاد إلى الطابور.', issued: 'سُجّلت التأشيرة صادرة. طابق صورتها من صفحة الحجز.', rejected: 'سُجّل الرفض.', withdrawn: 'سُحب الطلب من الطابور.',
}
const ERRORS: Record<string, string> = {
  none: 'اختر معتمرًا واحدًا على الأقل.', state: 'تغيّرت حالة الطلب قبل حفظك. راجع الصفحة.', locked: 'شخص آخر يقدّم هذا الطلب الآن.',
  invalid: 'راجع البيانات: رقم التأشيرة حروف وأرقام فقط.', forbidden: 'ليست لديك صلاحية هذه الخطوة.', not_found: 'الطلب غير موجود.', uncertain: 'نتيجة هذا الطلب غير مؤكدة. احسمها أولًا.',
}
const SKIP: Record<string, string> = { not_ready: 'غير جاهز', open: 'له طلب مفتوح', no_visa: 'بدون تأشيرة', not_found: 'غير موجود' }

export default async function VisaCentrePage({ searchParams }: { searchParams: Promise<{ trip?: string; bus?: string; s?: string; done?: string; error?: string; skipped?: string }> }) {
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
  await sweepStale(db, new Date())
  const [rows, apps] = await Promise.all([tripProgress(db, trip.id), applicationsForTrip(db, trip.id)])
  const bus = q.bus && /^\d{1,2}$/.test(q.bus) ? Number(q.bus) : null
  const { sections, buses } = visaCentre(rows, apps, bus)
  const section: Section = SECTIONS.includes(q.s as Section) ? (q.s as Section) : 'ready'
  const link = (o: { s?: string; bus?: number | null }) => `/admin/visa?${new URLSearchParams({ trip: trip.id, ...(o.bus ?? bus) != null ? { bus: String(o.bus ?? bus) } : {}, s: o.s ?? section })}`
  const back = link({})
  const list = sections[section]
  const connector = flags.connector

  return (
    <main className="adm-main visa-centre">
      <header className="adm-top"><div><h1 className="h">مركز التأشيرات</h1><p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p></div>
        <div className="adm-top-acts">
          {(staff.role === 'admin' || staff.role === 'booking') && <Link className="back" href={`/admin/passports?trip=${trip.id}`}>قراءة جوازات دفعة واحدة</Link>}
          <Link className="back" href="/admin/pilot">ملاحظات التجربة</Link>
          {staff.role === 'admin' && <form method="post" action="/admin/do/feature-visa"><input type="hidden" name="on" value="0" /><button className="back">إيقاف المركز مؤقتًا</button></form>}
        </div></header>
      {q.done && DONE[q.done] && <p className="adm-ok" role="status">{DONE[q.done]}{q.skipped ? ` لم يُضف ${q.skipped}.` : ''}</p>}
      {q.error && ERRORS[q.error] && <p className="reg-warn" role="alert">{ERRORS[q.error]}</p>}

      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin/visa?trip=${t.id}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      {buses.length > 0 && (
        <nav className="adm-trips" aria-label="الحافلة">
          <Link href={`/admin/visa?${new URLSearchParams({ trip: trip.id, s: section })}`} className="chip" aria-current={bus == null ? 'true' : undefined}>كل الحافلات</Link>
          {buses.map((b) => <Link key={b} href={link({ bus: b })} className="chip" aria-current={bus === b ? 'true' : undefined}>حافلة {b}</Link>)}
        </nav>
      )}

      <nav className="visa-tabs" aria-label="القسم">
        {SECTIONS.map((s) => (
          <Link key={s} href={link({ s })} replace scroll={false} aria-current={s === section ? 'page' : undefined} className={`vt vt-${s}`}>
            <b>{sections[s].length}</b><span>{SECTION_NAMES[s]}</span>
          </Link>
        ))}
      </nav>

      {list.length === 0 && <p className="adm-empty">لا أحد في «{SECTION_NAMES[section]}».</p>}

      {section === 'ready' && list.length > 0 && (
        <form method="post" action="/admin/visa/do" className="visa-queue">
          <input type="hidden" name="op" value="prepare" /><input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="back" value={back} />
          <ul className="visa-list">
            {list.map((e) => (
              <li key={e.row.pilgrim_id}>
                <label className="visa-pick"><input type="checkbox" name="pilgrim" value={e.row.pilgrim_id} defaultChecked disabled={!perms.has('visa.prepare')} />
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
        <ul className="visa-list">
          {list.map((e) => (
            <li key={e.row.pilgrim_id}>
              <Person e={e} />
              <Actions e={e} section={section} back={back} perms={perms} meId={staff.id} connector={connector} />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}

function Person({ e }: { e: Entry }) {
  const a = e.app
  return (
    <span className="visa-person">
      <b>{e.row.name_ar}</b>
      <small>
        <Link href={`/admin/bookings/${e.row.booking_id}?tab=docs`}>{e.row.number}</Link>
        {e.row.bus_no != null && ` · حافلة ${e.row.bus_no}`}
        {a && ` · ${APP_STATUS_NAMES[a.status]}`}
        {a?.batch_name && ` · ${a.batch_name}`}
        {a?.reference && <> · مرجع <span dir="ltr">{a.reference}</span></>}
        {a?.visa_no && <> · تأشيرة <span dir="ltr">{a.visa_no}</span></>}
        {a?.status === 'submitting' && a.lock_name && ` · يقدّمه ${a.lock_name}`}
        {a?.status === 'failed' && a.error_category && ` · ${ERROR_NAMES[a.error_category as keyof typeof ERROR_NAMES] ?? ''}`}
        {a?.status === 'rejected' && a.error_category && ` · ${REJECT_NAMES[a.error_category as keyof typeof REJECT_NAMES] ?? ''}`}
        {e.why && ` · ${e.why}`}
      </small>
      {a?.error_note && <small className="visa-note">{a.error_note}</small>}
    </span>
  )
}

function Hidden({ op, id, back }: { op: string; id: string; back: string }) {
  return <><input type="hidden" name="op" value={op} /><input type="hidden" name="appId" value={id} /><input type="hidden" name="back" value={back} /></>
}

function Actions({ e, section, back, perms, meId, connector }: { e: Entry; section: Section; back: string; perms: Set<string>; meId: string; connector: boolean }) {
  const a = e.app
  if (section === 'matching') return <Link className="back sm" href={`/admin/bookings/${e.row.booking_id}?tab=docs`}>طابق الصورة</Link>
  if (!a) return null
  const submit = perms.has('visa.submit'), verify = perms.has('visa.verify'), prepare = perms.has('visa.prepare')
  if ((a.status === 'queued' || a.status === 'failed' || (a.status === 'submitting' && a.lock_by === meId)) && submit) {
    return (
      <details className="visa-act">
        <summary className="back sm">سجّل نتيجة التقديم</summary>
        {connector && a.status !== 'submitting' && <ConnectorStart appId={a.id} />}
        {a.status === 'submitting' && (
          <div className="visa-lock">
            <small>تقدّمه أنت حتى {a.lock_until ? new Date(a.lock_until).toLocaleTimeString('ar-QA-u-nu-latn', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Qatar' }) : ''}. إن لم تُرسل شيئًا بعد، حرّره ليعود إلى الطابور.</small>
            <form method="post" action="/admin/visa/lock"><input type="hidden" name="op" value="renew" /><input type="hidden" name="appId" value={a.id} /><input type="hidden" name="back" value={back} /><button className="back sm" type="submit">مدّد الوقت</button></form>
            <form method="post" action="/admin/visa/lock"><input type="hidden" name="op" value="release" /><input type="hidden" name="appId" value={a.id} /><input type="hidden" name="back" value={back} /><button className="back sm" type="submit">لم أرسل شيئًا، حرّره</button></form>
          </div>
        )}
        <form method="post" action="/admin/visa/do">
          <Hidden op="submitted" id={a.id} back={back} />
          <label className="f">رقم الطلب في البوابة <small>إن ظهر</small><input name="reference" type="text" dir="ltr" maxLength={60} /></label>
          <button className="btn" type="submit">قُدِّم الطلب</button>
        </form>
        <form method="post" action="/admin/visa/do">
          <Hidden op="failed" id={a.id} back={back} />
          <label className="f">تعذّر التقديم قبل الإرسال
            <select name="category" defaultValue="data">{Object.entries(ERROR_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <input name="note" type="text" maxLength={300} placeholder="ملاحظة قصيرة، بلا أرقام جوازات" aria-label="ملاحظة" />
          <button className="back" type="submit">تعذّر</button>
        </form>
        <form method="post" action="/admin/visa/do">
          <Hidden op="uncertain" id={a.id} back={back} />
          <button className="back" type="submit">لا أعرف إن وصل الطلب</button>
        </form>
        {prepare && a.status !== 'submitting' && (
          <form method="post" action="/admin/visa/do"><Hidden op="withdraw" id={a.id} back={back} /><button className="back danger sm" type="submit">اسحبه من الطابور</button></form>
        )}
      </details>
    )
  }
  if ((a.status === 'queued' || a.status === 'failed') && prepare) {
    // Someone who prepares but does not submit can still take a mistaken entry out of the queue.
    return <form method="post" action="/admin/visa/do" className="visa-act"><Hidden op="withdraw" id={a.id} back={back} /><button className="back danger sm" type="submit">اسحبه من الطابور</button></form>
  }
  if (a.status === 'uncertain' && submit) {
    return (
      <details className="visa-act" open>
        <summary className="back sm">احسم النتيجة</summary>
        <p className="reg-hint">افتح البوابة وتأكد بنفسك قبل الحسم. لن يُرسل الطلب مرة أخرى إلا إذا اخترت «لم يصل».</p>
        <form method="post" action="/admin/visa/do">
          <Hidden op="resolve-submitted" id={a.id} back={back} />
          <input name="reference" type="text" dir="ltr" maxLength={60} placeholder="رقم الطلب إن وجد" aria-label="رقم الطلب" />
          <button className="btn" type="submit">وصل الطلب</button>
        </form>
        <form method="post" action="/admin/visa/do"><Hidden op="resolve-not" id={a.id} back={back} /><button className="back" type="submit">لم يصل، أعده إلى الطابور</button></form>
      </details>
    )
  }
  if (a.status === 'submitted' && verify) {
    return (
      <details className="visa-act">
        <summary className="back sm">سجّل الرد</summary>
        <form method="post" action="/admin/visa/do">
          <Hidden op="issued" id={a.id} back={back} />
          <label className="f">رقم التأشيرة<input name="visaNo" type="text" dir="ltr" maxLength={30} required /></label>
          <button className="btn" type="submit">صدرت التأشيرة</button>
        </form>
        <form method="post" action="/admin/visa/do">
          <Hidden op="rejected" id={a.id} back={back} />
          <label className="f">سبب الرفض<select name="category" defaultValue="documents">{Object.entries(REJECT_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <input name="note" type="text" maxLength={300} placeholder="ملاحظة قصيرة" aria-label="ملاحظة" />
          <button className="back danger" type="submit">رُفضت</button>
        </form>
      </details>
    )
  }
  return null
}
