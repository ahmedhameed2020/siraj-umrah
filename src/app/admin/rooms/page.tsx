import Link from 'next/link'
import { RoomsBoard } from '@/components/RoomsBoard'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { roomingBoard } from '@/lib/rooms'
import { busesView } from '@/lib/buses'
import { getTemplates } from '@/lib/messages'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { getSettings, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'التسكين' }
const DONE: Record<string, string> = {
  room: 'أُضيفت الغرفة.', rooms: 'أُضيفت الغرف.', removed: 'حُذفت الغرفة.', placed: 'تم التسكين.', out: 'أُخرج من الغرفة.', bus: 'تم تحديد الحافلة.', 'bus-out': 'أُنزل من الحافلة.', hotel: 'حُفظ اسم الفندق.', 'bus-info': 'حُفظت بيانات الحافلة.', 'bus-added': 'أُضيفت حافلة.', 'bus-removed': 'حُذفت آخر حافلة.', seat: 'تم تحديد المقعد.', 'hotel-added': 'أُضيف الفندق. أضف غرفه الآن.', 'hotel-removed': 'حُذف الفندق.',
}
const ERRORS: Record<string, string> = {
  full: 'لا يوجد مكان كافٍ. اختر غرفة أو حافلة أخرى.', gender: 'غرف الرجال للرجال وغرف النساء للنساء. العائلة توضع في غرفة «عائلة».',
  label_taken: 'يوجد غرفة بهذا الرقم.', invalid: 'راجع البيانات: رقم الغرفة مطلوب وعدد الأسرّة من 1 إلى 10.', occupied: 'أخرج مَن في الغرفة قبل حذفها.',
  not_found: 'غير موجود.', none: 'اختر شخصًا واحدًا على الأقل.', 'bus-plate': 'رقم اللوحة طويل.', 'bus-driver_name': 'اسم السائق طويل.', 'bus-supervisor_name': 'اسم المشرف طويل.', 'bus-driver_phone': 'جوال السائق غير صحيح.', 'bus-supervisor_phone': 'جوال المشرف غير صحيح.', 'bus-depart_time': 'اكتب موعد التحرك مثل 05:30.', 'bus-seats': 'عدد المقاعد من 1 إلى 80، ولا يقل عن عدد الركاب أو أكبر رقم مقعد أُعطي.', 'bus-occupied': 'أنزل ركاب آخر حافلة قبل حذفها.', 'bus-last': 'الرحلة تحتاج حافلة واحدة على الأقل.', 'bus-full': 'الحد الأقصى 20 حافلة.', 'seat-taken': 'المقعد محجوز لراكب آخر.', 'seat-invalid': 'رقم المقعد خارج عدد مقاعد الحافلة.', 'seat-no_bus': 'ضع الحجز في حافلة أولًا.', 'seat-not_found': 'الراكب غير موجود.',
  'hotel-invalid': 'اكتب اسم الفندق (حتى 80 حرفًا).', 'hotel-name_taken': 'يوجد فندق بهذا الاسم في المدينة نفسها.', 'hotel-has_rooms': 'احذف غرف الفندق قبل حذفه.', 'hotel-last': 'الرحلة تحتاج فندقًا واحدًا على الأقل في مكة.', 'hotel-not_found': 'الفندق غير موجود.',
}

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ trip?: string; view?: string; hotel?: string; done?: string; error?: string; placed?: string; left?: string; q?: string; f?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const [trip, trips] = await Promise.all([pickTrip(db, qatarDate(new Date()), q.trip), listTrips(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">التسكين</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const board = await roomingBoard(db, trip.id, q.hotel)
  const [fleet, templates, settings] = q.view === 'buses' ? await Promise.all([busesView(db, trip.id), getTemplates(db), getSettings(db)]) : [[], [], {} as Record<string, string>]
  const busMessage = q.view === 'buses' ? {
    body: templates.find((t) => t.key === 'bus_info')?.body ?? '',
    values: { 'الرحلة': trip.name, 'تاريخ_السفر': dayMonth(trip.depart_date), 'مكان_التجمع': settings.meeting_point ?? '', 'رقم_المكتب': settings.phone ?? '' },
  } : null
  const buses = q.view === 'buses'
  const keepTrip: Record<string, string> = q.trip === trip.id ? { trip: trip.id } : {}
  const here = (view: string) => `/admin/rooms?${new URLSearchParams({ ...keepTrip, ...(q.hotel && board.hotel?.id === q.hotel ? { hotel: q.hotel } : {}), ...(view ? { view } : {}) })}`
  const tripQuery = q.trip === trip.id ? `?trip=${encodeURIComponent(trip.id)}` : ''
  const toSeat = board.unbussed.reduce((n, b) => n + b.seats, 0)

  const flash = q.done === 'seats'
    ? { tone: 'ok' as const, text: Number(q.placed) > 0 ? `رُقِّمت ${q.placed} مقاعد.` : 'كل الركاب لهم مقاعد.' }
    : q.done === 'auto'
    ? { tone: 'ok' as const, text: `وُزِّع ${q.placed} تلقائيًّا${Number(q.left) > 0 ? `، وبقي ${q.left} بلا مكان مناسب: أضف ${buses ? 'مقاعد' : 'غرفًا'} أو وزِّعهم يدويًّا` : ''}.` }
    : q.done && DONE[q.done] ? { tone: 'ok' as const, text: DONE[q.done] }
    : q.error && ERRORS[q.error] ? { tone: 'warn' as const, text: ERRORS[q.error] } : null

  return (
    <main className="adm-main" data-title="التسكين">
      <header className="adm-top"><div><h1 className="h">التسكين</h1><p>{trip.name} · {dateRange(trip.depart_date, trip.return_date)}</p></div></header>
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {[...trips].sort((a, b) => Number(b.id === trip.id) - Number(a.id === trip.id)).map((t) => <Link key={t.id} href={`/admin/rooms?trip=${t.id}${buses ? '&view=buses' : ''}`} className="chip" aria-current={t.id === trip.id ? 'true' : undefined}>{t.name} · {dayMonth(t.depart_date)}</Link>)}
        </nav>
      )}
      <nav className="adm-seg" aria-label="القسم">
        <Link href={here('')} replace scroll={false} aria-current={buses ? undefined : 'page'}>الغرف{board.unplaced.length > 0 && <b>{board.unplaced.length}</b>}</Link>
        <Link href={here('buses')} replace scroll={false} aria-current={buses ? 'page' : undefined}>الحافلات{toSeat > 0 && <b>{toSeat}</b>}</Link>
      </nav>
      <RoomsBoard
        key={buses ? 'buses' : `rooms-${board.hotel?.id ?? ''}`}
        board={board} view={buses ? 'buses' : 'rooms'} canEdit={staff.role !== 'supervisor'}
        trip={{ id: trip.id, name: trip.name, seats_per_bus: trip.seats_per_bus, visits_madinah: !!trip.visits_madinah }}
        tripQuery={tripQuery} tripParam={new URLSearchParams(keepTrip).toString()} fleet={fleet} busMessage={busMessage} initial={{ q: q.q, f: q.f }} flash={flash}
      />
    </main>
  )
}
