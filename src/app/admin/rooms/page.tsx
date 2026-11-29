import Link from 'next/link'
import { getDb } from '@/lib/env'
import { dateRange, dayMonth } from '@/lib/format'
import { ROOM_KINDS, ROOM_KIND_NAMES, roomingBoard, type BoardPerson } from '@/lib/rooms'
import { requireStaff } from '@/lib/session'
import { listTrips, pickTrip } from '@/lib/tripAdmin'
import { qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'التسكين' }
const DONE: Record<string, string> = {
  room: 'أُضيفت الغرفة.', rooms: 'أُضيفت الغرف.', removed: 'حُذفت الغرفة.', placed: 'تم التسكين.', out: 'أُخرج من الغرفة.', bus: 'تم تحديد الحافلة.', 'bus-out': 'أُنزل من الحافلة.',
}
const ERRORS: Record<string, string> = {
  full: 'لا يوجد مكان كافٍ. اختر غرفة أو حافلة أخرى.', gender: 'غرف الرجال للرجال وغرف النساء للنساء. العائلة توضع في غرفة «عائلة».',
  label_taken: 'يوجد غرفة بهذا الرقم.', invalid: 'راجع البيانات: رقم الغرفة مطلوب وعدد الأسرّة من 1 إلى 10.', occupied: 'أخرج مَن في الغرفة قبل حذفها.',
  not_found: 'غير موجود.', none: 'اختر شخصًا واحدًا على الأقل.',
}

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ trip?: string; view?: string; done?: string; error?: string; placed?: string; left?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const q = await searchParams
  const [trip, trips] = await Promise.all([pickTrip(db, qatarDate(new Date()), q.trip), listTrips(db)])
  if (!trip) return <main className="adm-main"><header className="adm-top"><div><h1 className="h">التسكين</h1></div></header><p className="adm-empty">لا توجد رحلات بعد.</p></main>
  const board = await roomingBoard(db, trip.id)
  const buses = q.view === 'buses'
  const canEdit = staff.role !== 'supervisor'
  const here = (view: string) => `/admin/rooms?${new URLSearchParams({ ...(q.trip === trip.id ? { trip: trip.id } : {}), ...(view ? { view } : {}) })}`
  const back = here(buses ? 'buses' : '')
  const Hidden = () => <><input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="back" value={back} /></>

  const people = board.rooms.reduce((n, r) => n + r.people.length, 0) + board.unplaced.length
  const beds = board.rooms.reduce((n, r) => n + r.capacity, 0)
  const freeBeds = beds - (people - board.unplaced.length)
  const groups = new Map<string, BoardPerson[]>()
  for (const p of board.unplaced) groups.set(p.booking_id, [...(groups.get(p.booking_id) ?? []), p])
  const roomsWithSpace = board.rooms.filter((r) => r.people.length < r.capacity)
  const seated = board.buses.reduce((n, b) => n + b.seats, 0)
  const toSeat = board.unbussed.reduce((n, b) => n + b.seats, 0)

  return (
    <main className="adm-main">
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
      {q.done === 'auto' && <p className="adm-ok" role="status">وُزِّع {q.placed} تلقائيًّا{Number(q.left) > 0 ? `، وبقي ${q.left} بلا مكان مناسب: أضف غرفًا أو وزِّعهم يدويًّا` : ''}.</p>}
      {q.done && DONE[q.done] && <p className="adm-ok" role="status">{DONE[q.done]}</p>}
      {q.error && ERRORS[q.error] && <p className="reg-warn" role="alert">{ERRORS[q.error]}</p>}

      {!buses && (
        <>
          <section className="adm-summary">
            <div className="seats">
              <small>المسكَّنون</small>
              <b>{people - board.unplaced.length} <span>من {people}</span></b>
              <i className="meter"><i style={{ width: `${people ? Math.round(((people - board.unplaced.length) / people) * 100) : 0}%` }} /></i>
            </div>
            <p className="reg-hint">{board.rooms.length} غرفة · {beds} سريرًا · {freeBeds} فاضٍ</p>
          </section>
          <div className="adm-tools">
            {canEdit && board.unplaced.length > 0 && board.rooms.length > 0 && <form method="post" action="/admin/do/room-auto"><Hidden /><button className="btn" type="submit">توزيع تلقائي</button></form>}
            {board.rooms.length > 0 && <Link className="back" href={`/admin/rooms/print?trip=${trip.id}`}>كشف التسكين</Link>}
          </div>

          {groups.size > 0 && <h2 className="adm-h">بدون غرفة <small>{board.unplaced.length}</small></h2>}
          {[...groups.values()].map((group) => (
            <form key={group[0].booking_id} method="post" action="/admin/do/room-assign" className="adm-person place">
              <Hidden />
              <h2>{group[0].lead_name} <small dir="ltr">{group[0].number}</small></h2>
              {group.map((p) => (
                <label key={p.pilgrim_id} className="adm-check"><input type="checkbox" name="pilgrimId" value={p.pilgrim_id} defaultChecked disabled={!canEdit} /> {p.name_ar} <small>{p.gender === 'male' ? 'ذكر' : 'أنثى'}</small></label>
              ))}
              {canEdit && (roomsWithSpace.length === 0 ? <p className="reg-hint">لا توجد غرف فيها مكان. أضف غرفة من الأسفل.</p> : (
                <div className="place-row">
                  <select name="roomId" aria-label="الغرفة" required defaultValue="">
                    <option value="" disabled>اختر الغرفة</option>
                    {roomsWithSpace.map((r) => <option key={r.id} value={r.id}>{r.label} · {ROOM_KIND_NAMES[r.kind]} · {r.capacity - r.people.length} فاضٍ</option>)}
                  </select>
                  <button className="back" type="submit">ضع</button>
                </div>
              ))}
            </form>
          ))}

          {board.rooms.length > 0 && <h2 className="adm-h">الغرف <small>{board.rooms.length}</small></h2>}
          {board.rooms.length === 0 && <p className="adm-empty">لم تُضف غرف بعد. أضف غرف الفندق من الأسفل ثم وزِّع المعتمرين.</p>}
          <div className="room-grid">
            {board.rooms.map((r) => (
              <section key={r.id} className={`room ${r.kind}${r.people.length >= r.capacity ? ' full' : ''}`}>
                <h3><span dir="ltr">{r.label}</span><small>{ROOM_KIND_NAMES[r.kind]}</small><b>{r.people.length}/{r.capacity}</b></h3>
                {r.people.map((p) => (
                  <form key={p.pilgrim_id} method="post" action="/admin/do/room-assign" className="room-person">
                    <Hidden /><input type="hidden" name="pilgrimId" value={p.pilgrim_id} /><input type="hidden" name="roomId" value="" />
                    <span>{p.name_ar}</span>
                    {canEdit && <button type="submit" aria-label={`إخراج ${p.name_ar} من الغرفة`}>×</button>}
                  </form>
                ))}
                {r.people.length < r.capacity && <span className="room-free">{r.capacity - r.people.length === 1 ? 'سرير فاضٍ' : r.capacity - r.people.length === 2 ? 'سريران فاضيان' : `${r.capacity - r.people.length} أسرّة فاضية`}</span>}
                {canEdit && r.people.length === 0 && (
                  <form method="post" action="/admin/do/room-remove"><Hidden /><input type="hidden" name="roomId" value={r.id} /><button className="adm-link danger" type="submit">حذف الغرفة</button></form>
                )}
              </section>
            ))}
          </div>

          {canEdit && (
            <form method="post" action="/admin/do/room-add" className="adm-form" style={{ marginTop: 14 }}>
              <h2>إضافة غرف</h2>
              <Hidden />
              <div className="adm-grid">
                <label className="f">رقم الغرفة <small>أو من–إلى: 401-410</small><input name="label" type="text" dir="ltr" inputMode="numeric" placeholder="412" required /></label>
                <label className="f">النوع<select name="kind" defaultValue="men">{ROOM_KINDS.map((k) => <option key={k} value={k}>{ROOM_KIND_NAMES[k]}</option>)}</select></label>
                <label className="f">عدد الأسرّة<input name="capacity" type="text" inputMode="numeric" dir="ltr" defaultValue="4" required /></label>
              </div>
              <button className="back" type="submit">إضافة</button>
            </form>
          )}
        </>
      )}

      {buses && (
        <>
          <section className="adm-summary">
            <div className="seats">
              <small>على الحافلات</small>
              <b>{seated} <span>من {seated + toSeat}</span></b>
              <i className="meter"><i style={{ width: `${seated + toSeat ? Math.round((seated / (seated + toSeat)) * 100) : 0}%` }} /></i>
            </div>
            <p className="reg-hint">{board.buses.length} {board.buses.length === 1 ? 'حافلة' : 'حافلات'} · {trip.seats_per_bus} مقعدًا في كل واحدة</p>
          </section>
          <div className="adm-tools">
            {canEdit && board.unbussed.length > 0 && <form method="post" action="/admin/do/bus-auto"><Hidden /><button className="btn" type="submit">توزيع تلقائي</button></form>}
            <Link className="back" href={`/admin/rooms/print?trip=${trip.id}&view=buses`}>كشف الحافلات</Link>
            <Link className="back" href={`/admin/boarding?trip=${trip.id}`}>تحضير الركاب</Link>
          </div>

          {board.unbussed.length > 0 && <h2 className="adm-h">بدون حافلة <small>{toSeat}</small></h2>}
          {board.unbussed.map((b) => (
            <form key={b.booking_id} method="post" action="/admin/do/bus-assign" className="adm-person place">
              <Hidden /><input type="hidden" name="bookingId" value={b.booking_id} />
              <h2>{b.lead_name} <small>{b.people > 1 ? `${b.people} أفراد` : 'فرد'} · <span dir="ltr">{b.number}</span></small></h2>
              {canEdit && (
                <div className="place-row">
                  <select name="busNo" aria-label="الحافلة" required defaultValue="">
                    <option value="" disabled>اختر الحافلة</option>
                    {board.buses.filter((x) => x.capacity - x.seats >= b.seats).map((x) => <option key={x.no} value={x.no}>حافلة {x.no} · {x.capacity - x.seats} مقعدًا فاضيًا</option>)}
                  </select>
                  <button className="back" type="submit">ضع</button>
                </div>
              )}
            </form>
          ))}

          <h2 className="adm-h">الحافلات</h2>
          <div className="room-grid wide">
            {board.buses.map((x) => (
              <section key={x.no} className={`room family${x.seats >= x.capacity ? ' full' : ''}`}>
                <h3><span>حافلة {x.no}</span><b>{x.seats}/{x.capacity}</b></h3>
                <i className="meter"><i style={{ width: `${Math.round((x.seats / Math.max(1, x.capacity)) * 100)}%` }} /></i>
                {x.bookings.length === 0 && <span className="room-free">لا أحد بعد</span>}
                {x.bookings.map((b) => (
                  <form key={b.booking_id} method="post" action="/admin/do/bus-assign" className="room-person">
                    <Hidden /><input type="hidden" name="bookingId" value={b.booking_id} /><input type="hidden" name="busNo" value="" />
                    <span>{b.lead_name}{b.people > 1 && <small> +{b.people - 1}</small>}</span>
                    {canEdit && <button type="submit" aria-label={`إنزال ${b.lead_name} من الحافلة`}>×</button>}
                  </form>
                ))}
              </section>
            ))}
          </div>
          <p className="reg-hint" style={{ marginTop: 10 }}>الحجز كله يركب حافلة واحدة حتى تبقى العائلة معًا. عدد الحافلات والمقاعد يُعدَّل من «الرحلات».</p>
        </>
      )}
    </main>
  )
}
