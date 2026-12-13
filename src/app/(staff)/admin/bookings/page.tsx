import Link from 'next/link'
import { bookingBoard } from '@/lib/board'
import { BookingsBoard } from '@/components/BookingsBoard'
import { tripStats } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { capacity } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { stageOrder, tripProgress } from '@/lib/pipeline'
import { PipelineBoard } from '@/components/PipelineBoard'
import type { PayTiming } from '@/lib/trips'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

const VISA_ERRORS: Record<string, string> = {
  'visa-visa_no': 'لتسجيل «صدرت» اكتب رقم التأشيرة، لمعتمر واحد في كل مرة. للمجموعة استخدم مركز التأشيرات.',
  'visa-forbidden': 'ليست لديك صلاحية هذه الخطوة في التأشيرات. يمنحها المدير من صفحة الموظفين.',
  'visa-state': 'لا يمكن هذا التغيير: الطلب قُدِّم أو صدر. راجع مركز التأشيرات.', 'visa-locked': 'شخص آخر يقدّم هذا الطلب الآن.',
  'visa-no_visa': 'هذا الحجز بدون تأشيرة.', 'visa-invalid': 'رقم التأشيرة حروف وأرقام فقط.', 'visa-same': 'لم يتغير شيء.', 'visa-not_found': 'المعتمر غير موجود.',
}

export const dynamic = 'force-dynamic'

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; done?: string; error?: string; trip?: string; view?: string; stage?: string; tag?: string; placed?: string; left?: string; count?: string; sort?: string; f?: string; svc?: string }> }) {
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
    params.done === 'payment' ? { text: 'تم تسجيل الدفعة. سند القبض في صفحة الحجز.', tone: 'ok' }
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
      {params.done === 'cancelled' && <p className="adm-ok" role="status">أُلغي {params.count ?? 0} حجز{Number(params.left) > 0 ? `، وتُرك ${params.left} لأنه مغلق من قبل أو بدون سبب` : ''}.</p>}
      {params.done === 'deleted' && <p className="adm-ok" role="status">حُذف الحجز نهائيًا، وبقي ذكره في سجل الرحلة.</p>}
      {params.error === 'none' && <p className="reg-warn" role="alert">علِّم على حجز واحد على الأقل.</p>}
      {params.done === 'visa' && <p className="adm-ok" role="status">تم تحديث حالة التأشيرة{Number(params.left) > 0 ? `، وتُرك ${params.left} لم تسمح حالته بالتغيير` : ''}.</p>}
      {params.error?.startsWith('visa-') && VISA_ERRORS[params.error] && <p className="reg-warn" role="alert">{VISA_ERRORS[params.error]}</p>}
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
      {trip && pipeline && <Pipeline tripId={trip.id} timing={trip.pay_timing} initial={{ stage: params.stage, q: params.q, tag: params.tag }} canEdit={staff.role !== 'supervisor'} flash={params.done === 'visa' ? 'تم تحديث حالة التأشيرة.' : null} />}
      {trip && !pipeline && <Trip tripId={trip.id} buses={trip.buses} canEdit={staff.role !== 'supervisor'} fin={staff.role === 'admin'} seats={capacity(trip)} tripQuery={'trip' in tripParam ? `?trip=${trip.id}` : ''} initial={{ status: params.status, q, sort: params.sort, flags: params.f, svc: params.svc }} flash={flash} />}
    </main>
  )
}

async function Trip({ tripId, buses, canEdit, fin, seats, tripQuery, initial, flash }: { tripId: string; buses: number; canEdit: boolean; fin: boolean; seats: number; tripQuery: string; initial: { status?: string; q?: string; sort?: string; flags?: string; svc?: string }; flash: { text: string; tone: 'ok' | 'warn' } | null }) {
  const db = await getDb()
  const [stats, board] = await Promise.all([tripStats(db, tripId), bookingBoard(db, tripId, new Date())])
  return (
    <BookingsBoard
      // Staff without the money view get no amounts at all, not just hidden ones.
      rows={fin ? board.rows : board.rows.map((r) => ({ ...r, amount: null, paid: 0, remaining: null }))} counts={board.counts} fin={fin} tripId={tripId} tripQuery={tripQuery} canEdit={canEdit} buses={buses} initial={initial} flash={flash}
      stats={{ seats: stats.seats, capacity: seats, paid: stats.paid, waiting: stats.waiting, collected: fin ? stats.collected : 0, due: fin ? stats.due : 0 }}
    />
  )
}


async function Pipeline({ tripId, timing, initial, canEdit, flash }: { tripId: string; timing: PayTiming; initial: { stage?: string; q?: string; tag?: string }; canEdit: boolean; flash: string | null }) {
  const db = await getDb()
  const rows = await tripProgress(db, tripId)
  if (rows.length === 0) return <p className="adm-empty">لا يوجد معتمرون في هذه الرحلة بعد.</p>
  return <PipelineBoard rows={rows} stages={stageOrder(timing)} canEdit={canEdit} initial={initial} flash={flash} />
}
