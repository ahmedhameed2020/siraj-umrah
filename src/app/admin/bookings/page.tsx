import Link from 'next/link'
import { bookingBoard } from '@/lib/board'
import { BookingsBoard } from '@/components/BookingsBoard'
import { tripStats } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { Steps } from '@/components/Steps'
import { SelectAll } from '@/components/SelectAll'
import { STAGE_NAMES, VISA_NAMES, stageOrder, tripProgress, type ProgressRow, type Stage } from '@/lib/pipeline'
import type { PayTiming } from '@/lib/trips'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; done?: string; error?: string; trip?: string; view?: string; stage?: string; placed?: string; left?: string; sort?: string; f?: string; svc?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const params = await searchParams
  const [trip, trips] = await Promise.all([pickTrip(db, qatarDate(new Date()), params.trip), listTrips(db)])
  // Only a trip other than the default one is carried in links.
  const tripParam: Record<string, string> = trip && params.trip === trip.id ? { trip: trip.id } : {}
  const q = (params.q ?? '').trim()
  const pipeline = params.view === 'pipeline'
  const base = (view: string) => `/admin/bookings?${new URLSearchParams({ ...tripParam, ...(view ? { view } : {}) })}`
  const PAY_ERRORS: Record<string, string> = { invalid: 'المبلغ غير صحيح: لا يزيد عن المتبقي.', not_open: 'هذا الحجز لم يعد مفتوحًا للدفع.', no_amount: 'حدّد مبلغ الحجز أولًا من صفحته.' }
  const flash: { text: string; tone: 'ok' | 'warn' } | null =
    params.done === 'payment' ? { text: 'تم تسجيل الدفعة. الإيصال في صفحة الحجز.', tone: 'ok' }
    : params.done === 'booked' ? { text: 'أُضيف الحجز.', tone: 'ok' }
    : params.error && PAY_ERRORS[params.error] ? { text: PAY_ERRORS[params.error], tone: 'warn' } : null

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
      {trip && !pipeline && <Trip tripId={trip.id} buses={trip.buses} canEdit={staff.role !== 'supervisor'} seats={capacity(trip)} tripQuery={'trip' in tripParam ? `?trip=${trip.id}` : ''} initial={{ status: params.status, q, sort: params.sort, flags: params.f, svc: params.svc }} flash={flash} />}
    </main>
  )
}

async function Trip({ tripId, buses, canEdit, seats, tripQuery, initial, flash }: { tripId: string; buses: number; canEdit: boolean; seats: number; tripQuery: string; initial: { status?: string; q?: string; sort?: string; flags?: string; svc?: string }; flash: { text: string; tone: 'ok' | 'warn' } | null }) {
  const db = await getDb()
  const [stats, board] = await Promise.all([tripStats(db, tripId), bookingBoard(db, tripId, new Date())])
  return (
    <BookingsBoard
      rows={board.rows} counts={board.counts} tripId={tripId} tripQuery={tripQuery} canEdit={canEdit} buses={buses} initial={initial} flash={flash}
      stats={{ seats: stats.seats, capacity: seats, paid: stats.paid, waiting: stats.waiting, collected: stats.collected, due: stats.due }}
    />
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
