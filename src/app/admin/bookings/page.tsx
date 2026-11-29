import Link from 'next/link'
import { listBookings, type BookingSort, serviceLabel, statusLabel, tripStats, type BookingStatus } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth, money } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { Steps } from '@/components/Steps'
import { SelectAll } from '@/components/SelectAll'
import { STAGE_NAMES, VISA_NAMES, stageOrder, tripProgress, type ProgressRow, type Stage } from '@/lib/pipeline'
import type { PayTiming } from '@/lib/trips'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const FILTERS: { key: BookingStatus | ''; label: string }[] = [
  { key: '', label: 'الكل' }, { key: 'pending', label: 'بانتظار الدفع' }, { key: 'paid', label: 'مدفوع' }, { key: 'cancelled', label: 'ملغي' }, { key: 'expired', label: 'انتهت المهلة' },
]

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; done?: string; error?: string; trip?: string; view?: string; stage?: string; placed?: string; left?: string; sort?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const params = await searchParams
  const [trip, trips] = await Promise.all([pickTrip(db, qatarDate(new Date()), params.trip), listTrips(db)])
  // Only a trip other than the default one is carried in links.
  const tripParam: Record<string, string> = trip && params.trip === trip.id ? { trip: trip.id } : {}
  const status = FILTERS.find((f) => f.key && f.key === params.status)?.key as BookingStatus | undefined
  const q = (params.q ?? '').trim()
  const pipeline = params.view === 'pipeline'
  const base = (view: string) => `/admin/bookings?${new URLSearchParams({ ...tripParam, ...(view ? { view } : {}) })}`
  const link = (s: string) => `/admin/bookings?${new URLSearchParams({ ...tripParam, ...(q ? { q } : {}), ...(s ? { status: s } : {}) })}`

  return (
    <main className="adm-main">
      <header className="adm-top">
        <div>
          <h1 className="h">المسجلون</h1>
          <p>{trip ? `${trip.name} · ${dateRange(trip.depart_date, trip.return_date)}` : 'لا توجد رحلات بعد'}</p>
        </div>
      </header>
      {params.done === 'bus' && <p className="adm-ok" role="status">وُضع {params.placed} على الحافلة{Number(params.left) > 0 ? `، ولم يتسع المكان لـ ${params.left}` : ''}.</p>}
      {params.error === 'none' && <p className="reg-warn" role="alert">علِّم على حجز واحد على الأقل.</p>}
      {params.done === 'visa' && <p className="adm-ok" role="status">تم تحديث حالة التأشيرة.</p>}
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip?.id) - Number(a.id === trip?.id)).map((t) => <Link key={t.id} href={`/admin/bookings?trip=${t.id}${pipeline ? '&view=pipeline' : ''}`} className="chip" aria-current={t.id === trip?.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      {!trip && staff.role === 'admin' && <p className="adm-empty">ابدأ بإضافة رحلة من <Link href="/admin/trips/new">هنا</Link>.</p>}
      {trip && (
        <nav className="adm-seg" aria-label="طريقة العرض">
          <Link href={base('')} replace scroll={false} aria-current={pipeline ? undefined : 'page'}>الحجوزات</Link>
          <Link href={base('pipeline')} replace scroll={false} aria-current={pipeline ? 'page' : undefined}>مسار المعتمرين</Link>
        </nav>
      )}
      {trip && pipeline && <Pipeline tripId={trip.id} timing={trip.pay_timing} stage={params.stage} tripParam={tripParam} canEdit={staff.role !== 'supervisor'} />}
      {trip && !pipeline && <Trip sort={(['name', 'due'] as const).find((x) => x === params.sort)} buses={trip.buses} canEdit={staff.role !== 'supervisor'} tripId={trip.id} seats={capacity(trip)} q={q} status={status} link={link} tripQuery={'trip' in tripParam ? `?trip=${trip.id}` : ''} />}
    </main>
  )
}

async function Trip({ sort, tripId, buses, canEdit, seats, q, status, link, tripQuery }: { sort?: BookingSort; buses: number; canEdit: boolean; tripId: string; seats: number; q: string; status?: BookingStatus; link: (s: string) => string; tripQuery: string }) {
  const db = await getDb()
  const [stats, rows] = await Promise.all([tripStats(db, tripId), listBookings(db, tripId, { q, status, sort })])
  const sortLink = (by: string) => { const base = link(status ?? ''); const join = base.includes('?') && !base.endsWith('?') ? '&' : ''; return by ? `${base}${join}sort=${by}` : base }
  return (
    <>
      <section className="adm-summary" aria-label="ملخص الرحلة">
        <div className="seats">
          <small>المقاعد المحجوزة</small>
          <b>{stats.seats} <span>من {seats}</span></b>
          <i className="meter"><i style={{ width: `${Math.min(100, Math.round((stats.seats / Math.max(1, seats)) * 100))}%` }} /></i>
        </div>
        <dl>
          <div><dt>دفعوا</dt><dd>{stats.paid}</dd></div>
          <div><dt>بانتظار الدفع</dt><dd>{stats.waiting}</dd></div>
          <div><dt>المحصَّل</dt><dd>{money(stats.collected)}</dd></div>
          <div><dt>المنتظَر</dt><dd>{money(stats.due)}</dd></div>
        </dl>
      </section>
      <div className="adm-tools">
        <form className="adm-search" action="/admin/bookings" role="search">
          {tripQuery && <input type="hidden" name="trip" value={tripId} />}
          {status && <input type="hidden" name="status" value={status} />}
          <input type="search" name="q" defaultValue={q} placeholder="ابحث بالاسم أو الجوال أو الجواز أو رقم الحجز" aria-label="بحث" enterKeyHint="search" />
        </form>
        <details className="adm-menu">
          <summary className="back">تصدير وطباعة</summary>
          <div>
            <a href={`/admin/export${tripQuery}`}>ملف Excel<small>كل المسجلين في جدول</small></a>
            <Link href={`/admin/print${tripQuery}`}>كشف PDF<small>كشف المعتمرين للطباعة</small></Link>
            <Link href={`/admin/cards${tripQuery}`}>بطاقات المعتمرين<small>4 بطاقات في كل ورقة</small></Link>
          </div>
        </details>
      </div>
      <nav className="chips" aria-label="تصفية">
        {FILTERS.map((f) => <Link key={f.key} href={link(f.key)} className="chip" aria-current={(status ?? '') === f.key ? 'true' : undefined}>{f.label}</Link>)}
      </nav>
      {rows.length === 0 && <p className="adm-empty">{q || status ? 'لا توجد نتائج بهذا البحث.' : 'لم يسجّل أحد بعد. ستظهر الحجوزات هنا فور وصولها.'}</p>}
      <form method="post" action="/admin/do/bulk">
      <input type="hidden" name="back" value={link(status ?? '')} />
      <ul className="adm-list blist">
        {rows.length > 0 && (
          <li className="bhead" aria-hidden="true">
            <span />
            <span className="c-name"><Link href={sortLink('name')} aria-current={sort === 'name' ? 'true' : undefined}>صاحب الحجز</Link></span>
            <span className="c-num"><Link href={sortLink('')} aria-current={!sort ? 'true' : undefined}>رقم الحجز</Link></span>
            <span className="c-what">الخدمة</span>
            <span className="c-status">الحالة</span>
            <span className="c-money"><Link href={sortLink('due')} aria-current={sort === 'due' ? 'true' : undefined}>المبلغ</Link></span>
          </li>
        )}
        {rows.map((b) => {
          const share = b.amount ? Math.min(100, Math.round((b.paid / b.amount) * 100)) : 0
          return (
            <li key={b.id} className="pick">
              <input type="checkbox" name="bookingId" value={b.id} aria-label={`اختيار حجز ${b.lead_name}`} />
              <Link href={`/admin/bookings/${b.id}`} className="brow">
                <strong className="c-name">{b.lead_name}</strong>
                <span className="c-num" dir="ltr">{b.number}</span>
                <span className="c-what">{serviceLabel(b.service)} · {b.people_count > 1 ? `${b.people_count} أفراد` : 'فرد'}</span>
                <span className="c-status"><span className={`tag ${b.status}`}>{b.status === 'pending' && b.paid > 0 ? 'دفع عربونًا' : statusLabel(b.status)}</span></span>
                <span className="c-money">
                  <b>{b.amount == null ? 'لم يُحدَّد' : `${money(b.amount)} ريال`}</b>
                  {b.amount != null && b.amount > 0 && <><i className="paybar"><i style={{ width: `${share}%` }} /></i><small>{b.paid >= b.amount ? 'مدفوع' : b.paid > 0 ? `دفع ${money(b.paid)}` : 'لم يدفع'}</small></>}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {rows.length > 0 && (
        <div className="pipe-bulk">
          <SelectAll name="bookingId" label="تحديد الكل" />
          <button className="back" type="submit" name="do" value="remind">تذكير</button>
          <button className="back" type="submit" name="do" value="cards">بطاقات</button>
          {canEdit && buses > 0 && (
            <span className="bulk-bus">
              <select name="busNo" aria-label="الحافلة" defaultValue="1">{Array.from({ length: buses }, (_, i) => <option key={i} value={i + 1}>حافلة {i + 1}</option>)}</select>
              <button className="back" type="submit" name="do" value="bus">ضع</button>
            </span>
          )}
        </div>
      )}
      </form>
    </>
  )
}

const DOC_NOTE: Record<ProgressRow['docs'], string> = { missing: 'مستندات ناقصة', review: 'مستندات للمراجعة', unclear: 'مستند غير واضح', done: 'المستندات مكتملة' }
const PAID_NOTE: Record<ProgressRow['paid'], string> = { none: 'لم يدفع', part: 'دفع عربونًا', full: 'دفع كاملًا' }

async function Pipeline({ tripId, timing, stage, tripParam, canEdit }: { tripId: string; timing: PayTiming; stage?: string; tripParam: Record<string, string>; canEdit: boolean }) {
  const db = await getDb()
  const rows = await tripProgress(db, tripId)
  const STAGES = stageOrder(timing)
  const current: Stage = STAGES.includes(stage as Stage) ? (stage as Stage) : STAGES.find((s) => rows.some((r) => r.stage === s)) ?? 'docs'
  const href = (s: Stage) => `/admin/bookings?${new URLSearchParams({ ...tripParam, view: 'pipeline', stage: s })}`
  const note = (p: ProgressRow, s: Stage) =>
    s === 'docs' ? (p.docs_missing > 0 && p.docs !== 'unclear' ? `ينقصه ${p.docs_missing === 1 ? 'مستند' : p.docs_missing === 2 ? 'مستندان' : `${p.docs_missing} مستندات`}` : DOC_NOTE[p.docs])
    : s === 'visa' ? `التأشيرة: ${p.visa === 'na' ? '—' : VISA_NAMES[p.visa]}`
    : s === 'pay' ? (p.visa === 'issued' && p.paid === 'part' ? 'باقي المبلغ بعد التأشيرة' : timing === 'deposit' && p.paid === 'none' ? 'لم يدفع العربون' : PAID_NOTE[p.paid])
    : s === 'place' ? 'بدون غرفة أو حافلة'
    : 'كل شيء مكتمل'
  if (rows.length === 0) return <p className="adm-empty">لا يوجد معتمرون في هذه الرحلة بعد.</p>
  return (
    <>
      <nav className="pipe-nav" aria-label="المرحلة">
        {STAGES.map((s) => {
          const count = rows.filter((r) => r.stage === s).length
          return <Link key={s} href={href(s)} className={`st-${s}`} replace scroll={false} aria-current={s === current ? 'true' : undefined}><b>{count}</b>{STAGE_NAMES[s]}</Link>
        })}
      </nav>
      <div className="pipe">
        {STAGES.map((s) => {
          const people = rows.filter((r) => r.stage === s)
          const bulk = s === 'visa' && canEdit && people.length > 0
          const list = (
            <ul className="adm-list">
              {people.map((p) => (
                <li key={p.pilgrim_id} className={bulk ? 'pick' : undefined}>
                  {bulk && <input type="checkbox" name="pilgrimId" value={p.pilgrim_id} aria-label={`اختيار ${p.name_ar}`} />}
                  <Link href={`/admin/bookings/${p.booking_id}${s === 'docs' ? '?tab=docs' : s === 'pay' ? '?tab=pay' : ''}`}>
                    <span className="adm-row"><strong>{p.name_ar}</strong><span className={`tag ${s === 'ready' ? 'paid' : (s === 'docs' && p.docs === 'unclear') || p.visa === 'rejected' ? 'cancelled' : ''}`}>{note(p, s)}</span></span>
                    <span className="adm-row sub"><span dir="ltr">{p.number}</span><Steps p={p} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )
          return (
            <section key={s} className={s === current ? 'cur' : undefined} aria-label={STAGE_NAMES[s]}>
              <h2>{STAGE_NAMES[s]} <small>{people.length}</small></h2>
              {people.length === 0 && <p className="pipe-none">لا أحد</p>}
              {bulk && <p className="reg-hint" style={{ margin: '0 2px 8px' }}>تقديم فردي: علِّم على الأسماء. تقديم مجموعة: اضغط «الكل» ثم الحالة.</p>}
              {bulk ? (
                <form method="post" action="/admin/do/visa-set">
                  <input type="hidden" name="back" value={href('visa')} />
                  {list}
                  <div className="pipe-bulk">
                    <SelectAll label={`الكل (${people.length})`} />
                    <button className="back" type="submit" name="status" value="applied">قُدِّمت</button>
                    <button className="btn" type="submit" name="status" value="issued">صدرت</button>
                    <button className="back danger" type="submit" name="status" value="rejected">رُفضت</button>
                  </div>
                </form>
              ) : people.length > 0 && list}
            </section>
          )
        })}
      </div>
    </>
  )
}
