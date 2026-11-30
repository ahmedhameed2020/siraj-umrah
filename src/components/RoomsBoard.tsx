'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Board, BoardBooking, BoardPerson, BoardRoom, City, RoomKind } from '@/lib/rooms'
import type { BusRider, BusView } from '@/lib/buses'
import { renderTemplate } from '@/lib/messages'
import { AdmIcon } from './AdmIcon'

type RoomFilter = 'all' | 'unplaced' | 'space' | 'full' | RoomKind
type BusFilter = 'all' | 'unbussed' | 'space' | 'full'
type Bus = Board['buses'][number]
type Sheet =
  | { kind: 'hotel' } | { kind: 'hotel-add' } | { kind: 'add' }
  | { kind: 'place'; booking: string } | { kind: 'room'; id: string }
  | { kind: 'seat'; booking: string } | { kind: 'bus'; no: number } | { kind: 'bus-edit'; no: number } | { kind: 'bus-msg'; no: number }

const KIND_NAMES: Record<RoomKind, string> = { men: 'رجال', women: 'نساء', family: 'عائلة' }
const CITY: Record<City, string> = { makkah: 'مكة المكرمة', madinah: 'المدينة المنورة' }
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
const norm = (s: string) => digits(s).toLowerCase().replace(/[\s+-]+/g, ' ').trim()
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ')
const firstTwo = (name: string) => name.trim().split(/\s+/).slice(0, 2).join(' ')
const beds = (n: number) => (n === 1 ? 'سرير فاضٍ' : n === 2 ? 'سريران فاضيان' : `${n} أسرّة فاضية`)
const seatsText = (n: number) => (n === 1 ? 'مقعد فاضٍ' : n === 2 ? 'مقعدان فاضيان' : `${n} مقعدًا فاضيًا`)
/** Whether these people may share a room of this kind: family rooms take anyone, the others one gender. */
const fits = (kind: RoomKind, people: Pick<BoardPerson, 'gender'>[]) => kind === 'family' || people.every((p) => (p.gender === 'male') === (kind === 'men'))

interface Props {
  board: Board; view: 'rooms' | 'buses'; canEdit: boolean
  trip: { id: string; name: string; seats_per_bus: number; visits_madinah: boolean }
  tripQuery: string
  /** The trip part of the address, kept when switching hotel. */
  tripParam: string
  initial: { q?: string; f?: string }
  fleet?: BusView[]
  busMessage?: { body: string; values: Record<string, string> } | null
  flash?: { text: string; tone: 'ok' | 'warn' } | null
}

export function RoomsBoard({ board, view, canEdit, trip, tripQuery, tripParam, initial, flash, fleet = [], busMessage = null }: Props) {
  const [q, setQ] = useState(initial.q ?? '')
  const roomFilters: RoomFilter[] = ['all', 'unplaced', 'space', 'full', 'men', 'women', 'family']
  const busFilters: BusFilter[] = ['all', 'unbussed', 'space', 'full']
  const [rf, setRf] = useState<RoomFilter>(roomFilters.includes(initial.f as RoomFilter) ? (initial.f as RoomFilter) : 'all')
  const [bf, setBf] = useState<BusFilter>(busFilters.includes(initial.f as BusFilter) ? (initial.f as BusFilter) : 'all')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mounted, setMounted] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => setMounted(true), [])
  // Bring the chosen hotel into view when the strip is wider than the screen.
  useEffect(() => { document.querySelector('.rhotels .rhotel.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [board.hotel?.id])

  useEffect(() => {
    const url = new URL(location.href)
    const f = view === 'rooms' ? rf : bf
    q.trim() ? url.searchParams.set('q', q.trim()) : url.searchParams.delete('q')
    f !== 'all' ? url.searchParams.set('f', f) : url.searchParams.delete('f')
    for (const k of ['done', 'error', 'placed', 'left']) url.searchParams.delete(k)
    history.replaceState(history.state, '', url)
  }, [q, rf, bf, view])
  useEffect(() => {
    document.documentElement.classList.toggle('adm-sheet-open', !!sheet)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(null) }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.classList.remove('adm-sheet-open') }
  }, [sheet])

  const back = () => `${location.pathname}${location.search}`
  const hotel = board.hotel
  const Hidden = () => <><input type="hidden" name="tripId" value={trip.id} />{hotel && <input type="hidden" name="hotelId" value={hotel.id} />}<input type="hidden" name="back" value={mounted ? back() : ''} /></>
  const hotelQuery = hotel ? `${tripQuery}${tripQuery ? '&' : '?'}hotel=${encodeURIComponent(hotel.id)}` : tripQuery
  const words = norm(q).split(' ').filter(Boolean)
  const hit = (text: string) => words.every((w) => norm(text).includes(w))

  // Rooms
  const groups = useMemo(() => {
    const m = new Map<string, BoardPerson[]>()
    for (const p of board.unplaced) m.set(p.booking_id, [...(m.get(p.booking_id) ?? []), p])
    return [...m.values()]
  }, [board.unplaced])
  const placed = board.rooms.reduce((n, r) => n + r.people.length, 0)
  const everyone = placed + board.unplaced.length
  const capacity = board.rooms.reduce((n, r) => n + r.capacity, 0)
  const free = (r: BoardRoom) => r.capacity - r.people.length
  const roomCount = (f: RoomFilter) => (f === 'unplaced' ? board.unplaced.length : board.rooms.filter((r) => roomMatches(r, f)).length)
  function roomMatches(r: BoardRoom, f: RoomFilter) {
    return f === 'all' || f === 'unplaced' ? true : f === 'space' ? free(r) > 0 : f === 'full' ? free(r) <= 0 : r.kind === f
  }
  const shownGroups = rf === 'all' || rf === 'unplaced' ? groups.filter((g) => hit(`${g[0].number} ${g.map((p) => p.name_ar).join(' ')}`)) : []
  const shownRooms = rf === 'unplaced' ? [] : board.rooms.filter((r) => roomMatches(r, rf) && hit(`${r.label} ${r.people.map((p) => `${p.name_ar} ${p.number}`).join(' ')}`))

  // Buses
  const seated = board.buses.reduce((n, b) => n + b.seats, 0)
  const toSeat = board.unbussed.reduce((n, b) => n + b.seats, 0)
  const seatsFree = board.buses.reduce((n, b) => n + Math.max(0, b.capacity - b.seats), 0)
  const busMatches = (b: Bus, f: BusFilter) => f === 'all' || f === 'unbussed' || (f === 'space' ? b.seats < b.capacity : b.seats >= b.capacity)
  const busCount = (f: BusFilter) => (f === 'unbussed' ? board.unbussed.length : board.buses.filter((b) => busMatches(b, f)).length)
  const bookingText = (b: BoardBooking) => `${b.lead_name} ${b.number}`
  const shownUnbussed = bf === 'all' || bf === 'unbussed' ? board.unbussed.filter((b) => hit(bookingText(b))) : []
  const shownBuses = bf === 'unbussed' ? [] : board.buses.filter((b) => busMatches(b, bf) && (words.length === 0 || hit(`${b.no} ${b.bookings.map(bookingText).join(' ')}`)))

  const searching = words.length > 0
  const nothing = view === 'rooms' ? shownGroups.length + shownRooms.length === 0 : shownUnbussed.length + shownBuses.length === 0
  const resetView = () => { setQ(''); setRf('all'); setBf('all') }

  return (
    <>
      {flash && <p className={flash.tone === 'ok' ? 'adm-ok' : 'reg-warn'} role={flash.tone === 'ok' ? 'status' : 'alert'}>{flash.text}</p>}

      {view === 'rooms' && (
        <nav className="rhotels" aria-label="الفنادق">
          {board.hotels.map((h) => (
            <div key={h.id} className={`rhotel${h.id === hotel?.id ? ' on' : ''}`}>
              <Link href={`/admin/rooms?${tripParam}${tripParam ? '&' : ''}hotel=${encodeURIComponent(h.id)}`} replace scroll={false} aria-current={h.id === hotel?.id ? 'true' : undefined}>
                <i aria-hidden="true"><AdmIcon name="hotel" size={20} /></i>
                <span><small>{CITY[h.city]}</small><b>{h.name}</b><small>{h.rooms === 0 ? 'لا غرف بعد' : `${h.rooms} ${h.rooms <= 10 && h.rooms > 2 ? 'غرف' : 'غرفة'}`}</small></span>
              </Link>
              {canEdit && h.id === hotel?.id && <button type="button" onClick={() => setSheet({ kind: 'hotel' })} aria-label={`تعديل ${h.name}`}><AdmIcon name="edit" size={16} /></button>}
            </div>
          ))}
          {canEdit && <button type="button" className="rhotel add" onClick={() => setSheet({ kind: 'hotel-add' })}><AdmIcon name="plus" size={20} /><span>إضافة فندق</span></button>}
        </nav>
      )}

      {view === 'rooms' ? (
        <section className="bstats rstats" aria-label="ملخص التسكين">
          <button type="button" onClick={() => setRf('all')} className={rf === 'all' ? 'on' : undefined}>
            <small>المسكَّنون</small><b>{placed}<span> / {everyone}</span></b>
            <i className="meter"><i style={{ width: `${everyone ? Math.round((placed / everyone) * 100) : 0}%` }} /></i>
          </button>
          <button type="button" onClick={() => setRf('unplaced')} className={rf === 'unplaced' ? 'on' : undefined}><small>بدون غرفة</small><b className={board.unplaced.length ? 'due' : undefined}>{board.unplaced.length}</b></button>
          <button type="button" onClick={() => setRf('space')} className={rf === 'space' ? 'on' : undefined}><small>أسرّة فاضية</small><b>{capacity - placed}<span> / {capacity}</span></b></button>
          <button type="button" onClick={() => setRf('full')} className={rf === 'full' ? 'on' : undefined}><small>غرف ممتلئة</small><b>{roomCount('full')}<span> / {board.rooms.length}</span></b></button>
        </section>
      ) : (
        <section className="bstats rstats" aria-label="ملخص الحافلات">
          <button type="button" onClick={() => setBf('all')} className={bf === 'all' ? 'on' : undefined}>
            <small>على الحافلات</small><b>{seated}<span> / {seated + toSeat}</span></b>
            <i className="meter"><i style={{ width: `${seated + toSeat ? Math.round((seated / (seated + toSeat)) * 100) : 0}%` }} /></i>
          </button>
          <button type="button" onClick={() => setBf('unbussed')} className={bf === 'unbussed' ? 'on' : undefined}><small>بدون حافلة</small><b className={toSeat ? 'due' : undefined}>{toSeat}</b></button>
          <button type="button" onClick={() => setBf('space')} className={bf === 'space' ? 'on' : undefined}><small>مقاعد فاضية</small><b>{seatsFree}</b></button>
          <button type="button" onClick={() => setBf('full')} className={bf === 'full' ? 'on' : undefined}><small>حافلات ممتلئة</small><b>{busCount('full')}<span> / {board.buses.length}</span></b></button>
        </section>
      )}

      <div className="btools">
        <label className="bsearch">
          <AdmIcon name="search" size={18} />
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={view === 'rooms' ? 'ابحث باسم المعتمر أو رقم الحجز أو رقم الغرفة' : 'ابحث بالاسم أو رقم الحجز أو رقم الحافلة'} aria-label="بحث" enterKeyHint="search" />
          {q && <button type="button" onClick={() => { setQ(''); search.current?.focus() }} aria-label="مسح البحث"><AdmIcon name="close" size={16} /></button>}
        </label>
        {view === 'rooms' && canEdit && board.unplaced.length > 0 && board.rooms.length > 0 && (
          <form method="post" action="/admin/do/room-auto"><Hidden /><button className="back btool" type="submit"><AdmIcon name="auto" size={18} /><span>توزيع تلقائي</span></button></form>
        )}
        {view === 'buses' && canEdit && board.unbussed.length > 0 && (
          <form method="post" action="/admin/do/bus-auto"><Hidden /><button className="back btool" type="submit"><AdmIcon name="auto" size={18} /><span>توزيع تلقائي</span></button></form>
        )}
        <details className="adm-menu">
          <summary className="back btool"><AdmIcon name="print" size={18} /><span>طباعة</span></summary>
          <div>
            <Link href={`/admin/rooms/print${hotelQuery}`}>كشف التسكين<small>{hotel ? `غرف ${hotel.name}` : 'الغرف ومن فيها'}</small></Link>
            <Link href={`/admin/rooms/print${tripQuery}${tripQuery ? '&' : '?'}view=buses`}>كشف الحافلات<small>ركاب كل حافلة</small></Link>
            <Link href={`/admin/rooms/manifest${tripQuery}`}>كشف المنفذ<small>الجوازات لكل حافلة، لمنفذ أبو سمرة</small></Link>
            <Link href={`/admin/boarding${tripQuery}`}>تحضير الركاب<small>مسح بطاقات المعتمرين يوم السفر</small></Link>
          </div>
        </details>
        {view === 'rooms' && canEdit && <button type="button" className="btn btool add" onClick={() => setSheet({ kind: 'add' })}><AdmIcon name="plus" size={18} /><span>إضافة غرف</span></button>}
        {view === 'buses' && canEdit && <form method="post" action="/admin/do/bus-add" className="add"><Hidden /><button type="submit" className="btn btool"><AdmIcon name="plus" size={18} /><span>إضافة حافلة</span></button></form>}
      </div>

      <nav className="chips bchips" aria-label="عرض">
        {view === 'rooms'
          ? roomFilters.map((f) => (
              <button key={f} type="button" className="chip" aria-pressed={rf === f} onClick={() => setRf(f)}>
                {{ all: 'كل الغرف', unplaced: 'بدون غرفة', space: 'فيها مكان', full: 'ممتلئة', men: 'رجال', women: 'نساء', family: 'عائلة' }[f]} <b>{f === 'all' ? board.rooms.length : roomCount(f)}</b>
              </button>
            ))
          : busFilters.map((f) => (
              <button key={f} type="button" className="chip" aria-pressed={bf === f} onClick={() => setBf(f)}>
                {{ all: 'كل الحافلات', unbussed: 'بدون حافلة', space: 'فيها مكان', full: 'ممتلئة' }[f]} <b>{f === 'all' ? board.buses.length : busCount(f)}</b>
              </button>
            ))}
      </nav>

      {view === 'rooms' && board.rooms.length === 0 && everyone > 0 && <p className="adm-empty">لا غرف في {hotel?.name ?? 'هذا الفندق'} بعد. اضغط «إضافة غرف» ثم وزِّع المعتمرين.</p>}
      {view === 'rooms' && board.rooms.length === 0 && everyone === 0 && <p className="adm-empty">لا يوجد مسافرون ولا غرف بعد. ابدأ بإضافة غرف {hotel?.name ?? 'الفندق'}.</p>}
      {(searching || (view === 'rooms' ? rf : bf) !== 'all') && nothing && (
        <div className="adm-empty">لا شيء بهذا البحث أو الاختيار. <button type="button" className="linkish" onClick={resetView}>عرض الكل</button></div>
      )}

      {view === 'rooms' && (
        <>
          {shownGroups.length > 0 && <h2 className="adm-h">بدون غرفة <small>{shownGroups.reduce((n, g) => n + g.length, 0)}</small></h2>}
          {shownGroups.length > 0 && (
            <ul className="rwait">
              {shownGroups.map((g) => (
                <li key={g[0].booking_id}>
                  <button type="button" onClick={() => setSheet({ kind: 'place', booking: g[0].booking_id })} disabled={!canEdit}>
                    <i className="avatar" aria-hidden="true">{initials(g[0].lead_name)}</i>
                    <span className="who">
                      <strong>{g[0].lead_name}</strong>
                      <small><span dir="ltr">{g[0].number}</span> · {g.length > 1 ? `${g.length} أفراد` : 'فرد'}</small>
                      <span className="ppl">{g.map((p) => <em key={p.pilgrim_id} className={p.gender}>{firstTwo(p.name_ar)}</em>)}</span>
                    </span>
                    {canEdit && <span className="go">تسكين</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {shownRooms.length > 0 && <h2 className="adm-h">الغرف <small>{shownRooms.length}</small></h2>}
          <div className="rgrid">
            {shownRooms.map((r) => (
              <button key={r.id} type="button" className={`rcard ${r.kind}${free(r) <= 0 ? ' full' : ''}`} onClick={() => setSheet({ kind: 'room', id: r.id })}>
                <span className="top"><b dir="ltr">{r.label}</b><em>{KIND_NAMES[r.kind]}</em></span>
                <span className="beds" aria-label={`${r.people.length} من ${r.capacity}`}>
                  {Array.from({ length: r.capacity }, (_, i) => <i key={i} className={r.people[i] ? r.people[i].gender : undefined} />)}
                </span>
                <span className="names">
                  {r.people.length === 0 ? <span className="muted">فاضية</span> : r.people.slice(0, 3).map((p) => <span key={p.pilgrim_id}>{firstTwo(p.name_ar)}</span>)}
                  {r.people.length > 3 && <span className="muted">و{r.people.length - 3} آخرون</span>}
                </span>
                <span className="foot">{free(r) > 0 ? beds(free(r)) : 'ممتلئة'}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {view === 'buses' && (
        <>
          {shownUnbussed.length > 0 && <h2 className="adm-h">بدون حافلة <small>{shownUnbussed.reduce((n, b) => n + b.seats, 0)}</small></h2>}
          {shownUnbussed.length > 0 && (
            <ul className="rwait">
              {shownUnbussed.map((b) => (
                <li key={b.booking_id}>
                  <button type="button" onClick={() => setSheet({ kind: 'seat', booking: b.booking_id })} disabled={!canEdit}>
                    <i className="avatar" aria-hidden="true">{initials(b.lead_name)}</i>
                    <span className="who"><strong>{b.lead_name}</strong><small><span dir="ltr">{b.number}</span> · {b.people > 1 ? `${b.people} أفراد` : 'فرد'}{b.seats !== b.people ? ` · ${b.seats} مقاعد` : ''}</small></span>
                    {canEdit && <span className="go">ضع في حافلة</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {shownBuses.length > 0 && <h2 className="adm-h">الحافلات <small>{shownBuses.length}</small></h2>}
          <div className="rgrid wide">
            {shownBuses.map((b) => {
              const f = fleet.find((x) => x.no === b.no)
              const boarded = f ? f.riders.filter((r) => r.go).length : 0
              return (
                <button key={b.no} type="button" className={`rcard bus${b.seats >= b.capacity ? ' full' : ''}`} onClick={() => setSheet({ kind: 'bus', no: b.no })}>
                  <span className="top"><b>حافلة {b.no}</b>{f?.plate && <em dir="ltr">{f.plate}</em>}<em>{b.seats}/{b.capacity}</em></span>
                  <i className="meter"><i style={{ width: `${Math.min(100, Math.round((b.seats / Math.max(1, b.capacity)) * 100))}%` }} /></i>
                  {f && (f.driver_name || f.supervisor_name || f.depart_time) ? (
                    <span className="crew">
                      {f.supervisor_name && <span><AdmIcon name="people" size={14} />المشرف: {f.supervisor_name}</span>}
                      {f.driver_name && <span><AdmIcon name="bus" size={14} />السائق: {f.driver_name}</span>}
                      {f.depart_time && <span><AdmIcon name="clock" size={14} />التحرك {f.depart_time}</span>}
                    </span>
                  ) : canEdit && <span className="crew muted">أضف السائق والمشرف وموعد التحرك</span>}
                  {f && f.riders.length > 0 && (
                    <span className="mix"><em>رجال {f.counts.men}</em><em>نساء {f.counts.women}</em>{f.counts.children > 0 && <em>أطفال {f.counts.children}</em>}{boarded > 0 && <em className="on">صعد {boarded}/{f.riders.length}</em>}</span>
                  )}
                  <span className="foot">{b.seats < b.capacity ? seatsText(b.capacity - b.seats) : 'ممتلئة'}{f && f.riders.some((r) => r.takes_seat && r.seat_no == null) ? ' · بعضهم بلا رقم مقعد' : ''}</span>
                </button>
              )
            })}
          </div>
          <p className="reg-hint" style={{ marginTop: 10 }}>الحجز كله يركب حافلة واحدة حتى تبقى العائلة معًا. عدد الحافلات ومقاعدها يُعدَّل من «الرحلات».</p>
        </>
      )}

      {mounted && createPortal(
        <div className="adm adm-portal">
          <div className={`bsheet-scrim${sheet ? ' on' : ''}`} onClick={() => setSheet(null)} aria-hidden="true" />
          <section className={`bsheet${sheet ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label="تفاصيل" aria-hidden={!sheet}>
            <i className="grip" aria-hidden="true" />
            {sheet && <SheetBody key={JSON.stringify(sheet)} sheet={sheet} board={board} groups={groups} trip={trip} canEdit={canEdit} Hidden={Hidden} close={() => setSheet(null)} open={setSheet} fleet={fleet} busMessage={busMessage} tripQuery={tripQuery} />}
          </section>
        </div>, document.body)}
    </>
  )
}

interface BodyProps {
  sheet: Sheet; board: Board; groups: BoardPerson[][]; canEdit: boolean
  trip: Props['trip']; Hidden: () => React.ReactNode; close: () => void; open: (s: Sheet) => void
  fleet: BusView[]; busMessage: Props['busMessage']; tripQuery: string
}

function Head({ title, sub, close, avatar }: { title: string; sub?: React.ReactNode; close: () => void; avatar?: React.ReactNode }) {
  return (
    <header>
      {avatar}
      <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      <button type="button" onClick={close} aria-label="إغلاق"><AdmIcon name="close" size={20} /></button>
    </header>
  )
}

function SheetBody({ sheet, board, groups, trip, canEdit, Hidden, close, open, fleet, busMessage, tripQuery }: BodyProps) {
  const hotel = board.hotel
  if (sheet.kind === 'hotel') {
    if (!hotel) return <Head title="لا يوجد فندق" close={close} />
    const makkahCount = board.hotels.filter((h) => h.city === 'makkah').length
    const removable = hotel.rooms === 0 && !(hotel.city === 'makkah' && makkahCount <= 1)
    return (
      <>
        <form method="post" action="/admin/do/hotel-rename">
          <Head title={hotel.name} sub={`فندق في ${CITY[hotel.city]}`} close={close} avatar={<i className="rhotel-ic" aria-hidden="true"><AdmIcon name="hotel" size={22} /></i>} />
          <Hidden />
          <label className="f">اسم الفندق<input name="name" type="text" defaultValue={hotel.name} maxLength={80} required autoFocus /></label>
          <p className="reg-hint">{hotel.city === 'makkah' ? 'فنادق مكة تظهر على بطاقات المعتمرين وفي صفحة الحملة.' : 'يظهر في كشف تسكين المدينة.'}</p>
          <footer><button type="button" className="back" onClick={close}>إلغاء</button><button className="btn" type="submit">حفظ الاسم</button></footer>
        </form>
        {removable && (
          <form method="post" action="/admin/do/hotel-remove" className="rdel"><Hidden /><button className="adm-link danger" type="submit">حذف هذا الفندق</button></form>
        )}
        {!removable && <p className="reg-hint rdel">{hotel.rooms > 0 ? 'لحذف الفندق احذف غرفه أولًا.' : 'الرحلة تحتاج فندقًا واحدًا على الأقل في مكة.'}</p>}
      </>
    )
  }

  if (sheet.kind === 'hotel-add') {
    const hasMadinah = board.hotels.some((h) => h.city === 'madinah')
    return (
      <form method="post" action="/admin/do/hotel-add">
        <Head title="إضافة فندق" sub={trip.name} close={close} avatar={<i className="rhotel-ic" aria-hidden="true"><AdmIcon name="hotel" size={22} /></i>} />
        <input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="back" value={`${location.pathname}${location.search}`} />
        <h3>المدينة</h3>
        <div className="rkinds">
          {(['makkah', 'madinah'] as City[]).map((c) => (
            <label key={c}><input type="radio" name="city" value={c} defaultChecked={c === (hasMadinah || !trip.visits_madinah ? 'makkah' : 'madinah')} /><span>{CITY[c]}</span></label>
          ))}
        </div>
        <label className="f" style={{ marginTop: 12 }}>اسم الفندق<input name="name" type="text" maxLength={80} placeholder="مثل: دار الإيمان" required /></label>
        <p className="reg-hint">كل معتمر يأخذ غرفة واحدة في مكة وغرفة واحدة في المدينة. لو في مكة أكثر من فندق، يسكن المعتمر في واحد منها.</p>
        <footer><button type="button" className="back" onClick={close}>إلغاء</button><button className="btn" type="submit">إضافة الفندق</button></footer>
      </form>
    )
  }

  if (sheet.kind === 'add') {
    return (
      <form method="post" action="/admin/do/room-add">
        <Head title="إضافة غرف" sub={hotel ? `في ${hotel.name} · ${CITY[hotel.city]}` : undefined} close={close} />
        <Hidden />
        <label className="f">رقم الغرفة <small>أو مجموعة غرف: 401-410</small><input name="label" type="text" dir="ltr" inputMode="numeric" placeholder="412" required autoFocus /></label>
        <h3>النوع</h3>
        <div className="rkinds">
          {(['men', 'women', 'family'] as RoomKind[]).map((k, i) => (
            <label key={k} className={k}><input type="radio" name="kind" value={k} defaultChecked={i === 0} /><span>{KIND_NAMES[k]}</span></label>
          ))}
        </div>
        <h3>عدد الأسرّة في كل غرفة</h3>
        <div className="rkinds">
          {[2, 3, 4, 5, 6].map((n) => <label key={n}><input type="radio" name="capacity" value={n} defaultChecked={n === 4} /><span>{n}</span></label>)}
        </div>
        <footer><button type="button" className="back" onClick={close}>إلغاء</button><button className="btn" type="submit">إضافة</button></footer>
      </form>
    )
  }

  if (sheet.kind === 'place') return <Place group={groups.find((g) => g[0].booking_id === sheet.booking) ?? []} board={board} Hidden={Hidden} close={close} open={open} />

  if (sheet.kind === 'room') {
    const r = board.rooms.find((x) => x.id === sheet.id)
    if (!r) return <Head title="الغرفة غير موجودة" close={close} />
    const left = r.capacity - r.people.length
    const candidates = board.unplaced.filter((p) => fits(r.kind, [p]))
    return (
      <>
        <Head title={`غرفة ${r.label}`} sub={`${KIND_NAMES[r.kind]} · ${r.people.length} من ${r.capacity}${hotel ? ` · ${hotel.name}` : ''}`} close={close} avatar={<i className={`rbadge ${r.kind}`} aria-hidden="true"><AdmIcon name="bed" size={20} /></i>} />
        <span className="beds big">{Array.from({ length: r.capacity }, (_, i) => <i key={i} className={r.people[i] ? r.people[i].gender : undefined} />)}</span>
        <h3>في الغرفة</h3>
        {r.people.length === 0 && <p className="reg-hint">الغرفة فاضية.</p>}
        <ul className="rpeople">
          {r.people.map((p) => (
            <li key={p.pilgrim_id}>
              <i className={`avatar g-${p.gender}`} aria-hidden="true">{initials(p.name_ar)}</i>
              <span><strong>{p.name_ar}</strong><small>{p.gender === 'male' ? 'ذكر' : 'أنثى'} · <span dir="ltr">{p.number}</span></small></span>
              {canEdit && (
                <form method="post" action="/admin/do/room-assign">
                  <Hidden /><input type="hidden" name="pilgrimId" value={p.pilgrim_id} /><input type="hidden" name="roomId" value="" /><input type="hidden" name="city" value={hotel?.city ?? 'makkah'} />
                  <button type="submit" className="rx" aria-label={`إخراج ${p.name_ar} من الغرفة`}>إخراج</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {canEdit && left > 0 && (
          <form method="post" action="/admin/do/room-assign" className="radd">
            <Hidden /><input type="hidden" name="roomId" value={r.id} />
            <h3>أضف إلى الغرفة <small>{beds(left)}</small></h3>
            {candidates.length === 0 ? <p className="reg-hint">لا يوجد مَن ينتظر غرفة {r.kind === 'family' ? '' : `من ${r.kind === 'men' ? 'الرجال' : 'النساء'}`}.</p> : (
              <>
                <div className="bflags">
                  {candidates.map((p) => (
                    <label key={p.pilgrim_id} className="adm-check"><input type="checkbox" name="pilgrimId" value={p.pilgrim_id} /> <span>{p.name_ar}</span> <b dir="ltr">{p.number}</b></label>
                  ))}
                </div>
                <footer><button className="btn" type="submit">ضع في الغرفة</button></footer>
              </>
            )}
          </form>
        )}
        {canEdit && r.people.length === 0 && (
          <form method="post" action="/admin/do/room-remove" className="rdel"><Hidden /><input type="hidden" name="roomId" value={r.id} /><button className="adm-link danger" type="submit">حذف الغرفة</button></form>
        )}
      </>
    )
  }

  if (sheet.kind === 'seat') {
    const b = board.unbussed.find((x) => x.booking_id === sheet.booking)
    if (!b) return <Head title="الحجز غير موجود" close={close} />
    return (
      <form method="post" action="/admin/do/bus-assign">
        <Head title={b.lead_name} sub={<><span dir="ltr">{b.number}</span> · {b.seats} {b.seats === 1 ? 'مقعد' : 'مقاعد'}</>} close={close} avatar={<i className="avatar big" aria-hidden="true">{initials(b.lead_name)}</i>} />
        <Hidden /><input type="hidden" name="bookingId" value={b.booking_id} />
        <h3>اختر الحافلة</h3>
        <div className="rchoices">
          {board.buses.map((x, i) => {
            const room = x.capacity - x.seats
            return (
              <label key={x.no} className={room < b.seats ? 'off' : undefined}>
                <input type="radio" name="busNo" value={x.no} disabled={room < b.seats} defaultChecked={i === board.buses.findIndex((y) => y.capacity - y.seats >= b.seats)} required />
                <span><b>حافلة {x.no}</b><small>{room >= b.seats ? seatsText(room) : 'لا تكفي'}</small></span>
                <i className="meter"><i style={{ width: `${Math.min(100, Math.round((x.seats / Math.max(1, x.capacity)) * 100))}%` }} /></i>
              </label>
            )
          })}
        </div>
        <footer><button type="button" className="back" onClick={close}>إلغاء</button><button className="btn" type="submit">ضع في الحافلة</button></footer>
      </form>
    )
  }

  if (sheet.kind === 'bus-edit') {
    const f = fleet.find((x) => x.no === sheet.no)
    return (
      <form method="post" action="/admin/do/bus-info">
        <Head title={`بيانات حافلة ${sheet.no}`} sub={trip.name} close={close} avatar={<i className="rbadge bus" aria-hidden="true"><AdmIcon name="bus" size={20} /></i>} />
        <Hidden /><input type="hidden" name="busNo" value={sheet.no} />
        <div className="bus-form">
          <label className="f">رقم اللوحة<input name="plate" type="text" dir="ltr" defaultValue={f?.plate} maxLength={15} autoFocus /></label>
          <label className="f">موعد التحرك<input name="depart_time" type="time" dir="ltr" defaultValue={f?.depart_time} /></label>
          <label className="f full">عدد المقاعد في هذه الحافلة<input name="seats" type="text" inputMode="numeric" dir="ltr" defaultValue={f?.own_seats ?? ''} placeholder={`${trip.seats_per_bus} (العدد المعتاد للرحلة)`} /><small>اتركه فارغًا لتأخذ العدد المعتاد ({trip.seats_per_bus}). لا يقل عن عدد ركابها.</small></label>
          <label className="f">اسم المشرف<input name="supervisor_name" type="text" defaultValue={f?.supervisor_name} maxLength={60} /></label>
          <label className="f">جوال المشرف<input name="supervisor_phone" type="tel" dir="ltr" inputMode="tel" defaultValue={f?.supervisor_phone} placeholder="5512 3456" /></label>
          <label className="f">اسم السائق<input name="driver_name" type="text" defaultValue={f?.driver_name} maxLength={60} /></label>
          <label className="f">جوال السائق<input name="driver_phone" type="tel" dir="ltr" inputMode="tel" defaultValue={f?.driver_phone} placeholder="5512 3456" /></label>
        </div>
        <p className="reg-hint">جوال المشرف وموعد التحرك يظهران في رسالة الركاب وفي كشف المنفذ.</p>
        <footer><button type="button" className="back" onClick={() => open({ kind: 'bus', no: sheet.no })}>رجوع</button><button className="btn" type="submit">حفظ</button></footer>
      </form>
    )
  }

  if (sheet.kind === 'bus-msg') {
    const f = fleet.find((x) => x.no === sheet.no)
    if (!f || !busMessage) return <Head title="لا توجد رسالة" close={close} />
    const bookings = [...new Map(f.riders.map((r) => [r.booking_id, r])).values()]
    const text = (name: string, seats: string) => renderTemplate(busMessage.body, {
      ...busMessage.values, 'الاسم': name, 'رقم_الحافلة': String(f.no) + (f.plate ? ` (لوحة ${f.plate})` : ''), 'المقاعد': seats,
      'موعد_التحرك': f.depart_time || 'يُبلَّغ لاحقًا', 'المشرف': f.supervisor_name || 'مشرف الحملة', 'جوال_المشرف': f.supervisor_phone || busMessage.values['رقم_المكتب'] || '',
    })
    const seatsOf = (bookingId: string) => {
      const list = f.riders.filter((r) => r.booking_id === bookingId && r.seat_no != null).map((r) => r.seat_no).sort((a, b) => a! - b!)
      return list.length ? list.join('، ') : 'تُحدَّد عند الصعود'
    }
    const group = text('جميعًا', 'كما في الكشف')
    return (
      <>
        <Head title={`رسالة لركاب حافلة ${f.no}`} sub={`${bookings.length} ${bookings.length === 1 ? 'حجز' : 'حجوزات'}`} close={close} avatar={<i className="rbadge bus" aria-hidden="true"><AdmIcon name="chat" size={20} /></i>} />
        <pre className="msg-preview">{text(bookings[0]?.lead_name ?? 'الاسم', bookings[0] ? seatsOf(bookings[0].booking_id) : '—')}</pre>
        <h3>أرسل لكل حجز <small>الرسالة باسمه ومقاعده</small></h3>
        <ul className="rpeople">
          {bookings.map((b) => (
            <li key={b.booking_id}>
              <i className="avatar" aria-hidden="true">{initials(b.lead_name)}</i>
              <span><strong>{b.lead_name}</strong><small>المقاعد: {seatsOf(b.booking_id)} · <span dir="ltr">{b.number}</span></small></span>
              {b.phone ? <a className="radd-btn wa" href={`https://wa.me/${b.phone.replace(/\D/g, '')}?text=${encodeURIComponent(text(b.lead_name, seatsOf(b.booking_id)))}`} target="_blank" rel="noopener noreferrer">إرسال</a> : <small className="muted">بلا جوال</small>}
            </li>
          ))}
        </ul>
        <h3>أو لمجموعة واتساب الحافلة</h3>
        <CopyText value={group} />
        <p className="reg-hint">نص الرسالة يُعدَّل من «رسائل واتساب» باسم «بيانات الحافلة للركاب».</p>
      </>
    )
  }

  const bus = board.buses.find((x) => x.no === sheet.no)
  const f = fleet.find((x) => x.no === sheet.no)
  if (!bus || !f) return <Head title="الحافلة غير موجودة" close={close} />
  const room = bus.capacity - bus.seats
  const fitting = board.unbussed.filter((b) => b.seats <= room)
  const unnumbered = f.riders.filter((r) => r.takes_seat && r.seat_no == null).length
  const bySeat = new Map(f.riders.filter((r) => r.seat_no != null).map((r) => [r.seat_no!, r]))
  const free = Array.from({ length: f.capacity }, (_, i) => i + 1).filter((n) => !bySeat.has(n))
  const go = f.riders.filter((r) => r.go).length
  const back = f.riders.filter((r) => r.back).length
  const isLast = sheet.no === board.buses.length && board.buses.length > 1 && f.riders.length === 0
  const call = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`
  const families = [...new Map(f.riders.map((r) => [r.booking_id, f.riders.filter((x) => x.booking_id === r.booking_id)])).values()]
  return (
    <>
      <Head title={`حافلة ${f.no}`} sub={<>{f.plate ? <>لوحة <span dir="ltr">{f.plate}</span> · </> : null}{f.seats} من {f.capacity} مقعدًا{f.depart_time ? ` · التحرك ${f.depart_time}` : ''}</>} close={close} avatar={<i className="rbadge bus" aria-hidden="true"><AdmIcon name="bus" size={20} /></i>} />
      <i className="meter wide"><i style={{ width: `${Math.min(100, Math.round((f.seats / Math.max(1, f.capacity)) * 100))}%` }} /></i>

      <div className="bus-crew">
        <div><small>المشرف</small><b>{f.supervisor_name || '—'}</b>{f.supervisor_phone && <a href={call(f.supervisor_phone)} dir="ltr"><AdmIcon name="phone" size={14} />{f.supervisor_phone}</a>}</div>
        <div><small>السائق</small><b>{f.driver_name || '—'}</b>{f.driver_phone && <a href={call(f.driver_phone)} dir="ltr"><AdmIcon name="phone" size={14} />{f.driver_phone}</a>}</div>
        {canEdit && <button type="button" className="back btool" onClick={() => open({ kind: 'bus-edit', no: f.no })}><AdmIcon name="edit" size={16} /><span>{f.supervisor_name || f.driver_name || f.plate ? 'تعديل' : 'إضافة البيانات'}</span></button>}
      </div>

      <div className="mix big"><em>رجال {f.counts.men}</em><em>نساء {f.counts.women}</em><em>أطفال {f.counts.children}</em><em className={go ? 'on' : undefined}>صعود الذهاب {go}/{f.riders.length}</em><em className={back ? 'on' : undefined}>العودة {back}/{f.riders.length}</em></div>

      <div className="peek-actions">
        <button type="button" className="back" onClick={() => open({ kind: 'bus-msg', no: f.no })} disabled={f.riders.length === 0}><AdmIcon name="chat" size={18} />رسالة للركاب</button>
        <Link className="back" href={`/admin/rooms/manifest${tripQuery}${tripQuery ? '&' : '?'}bus=${f.no}`}><AdmIcon name="passport" size={18} />كشف المنفذ</Link>
        <Link className="back" href={`/admin/boarding?trip=${trip.id}&bus=${f.no}`}><AdmIcon name="scan" size={18} />تحضير الركاب</Link>
      </div>

      <h3>المقاعد {unnumbered > 0 && <small>· {unnumbered} بلا رقم</small>}</h3>
      <div className="seatmap" aria-label="خريطة المقاعد">
        {Array.from({ length: f.capacity }, (_, i) => {
          const n = i + 1
          const r = bySeat.get(n)
          return <span key={n} className={`seat${r ? ` ${r.gender}` : ''}${r?.child ? ' child' : ''}`} title={r ? `${n}: ${r.name_ar}` : `${n}: فاضٍ`}><small>{n}</small>{r && <b>{initials(r.name_ar)}</b>}</span>
        })}
      </div>
      {canEdit && unnumbered > 0 && (
        <form method="post" action="/admin/do/bus-seats-auto"><Hidden /><input type="hidden" name="busNo" value={f.no} /><button type="submit" className="back btool wide-btn"><AdmIcon name="auto" size={18} /><span>ترقيم تلقائي ({unnumbered})</span></button></form>
      )}

      <h3>الركاب <small>{f.riders.length}</small></h3>
      {f.riders.length === 0 && <p className="reg-hint">لا أحد في هذه الحافلة بعد.</p>}
      {families.map((g) => (
        <div key={g[0].booking_id} className="bus-group">
          <div className="bus-group-head">
            <span><b>{g[0].lead_name}</b> <small dir="ltr">{g[0].number}</small></span>
            {g[0].phone && <a href={call(g[0].phone)} aria-label={`اتصال بـ${g[0].lead_name}`}><AdmIcon name="phone" size={16} /></a>}
            {canEdit && (
              <form method="post" action="/admin/do/bus-assign">
                <Hidden /><input type="hidden" name="bookingId" value={g[0].booking_id} /><input type="hidden" name="busNo" value="" />
                <button type="submit" className="rx" aria-label={`إنزال ${g[0].lead_name} من الحافلة`}>إنزال</button>
              </form>
            )}
          </div>
          <ul className="rpeople">
            {g.map((r) => <Rider key={r.pilgrim_id} r={r} free={free} canEdit={canEdit} Hidden={Hidden} />)}
          </ul>
        </div>
      ))}

      {canEdit && room > 0 && fitting.length > 0 && (
        <>
          <h3>أضف إلى الحافلة <small>{seatsText(room)}</small></h3>
          <ul className="rpeople">
            {fitting.map((b) => (
              <li key={b.booking_id}>
                <i className="avatar" aria-hidden="true">{initials(b.lead_name)}</i>
                <span><strong>{b.lead_name}</strong><small>{b.seats} {b.seats === 1 ? 'مقعد' : 'مقاعد'} · <span dir="ltr">{b.number}</span></small></span>
                <form method="post" action="/admin/do/bus-assign">
                  <Hidden /><input type="hidden" name="bookingId" value={b.booking_id} /><input type="hidden" name="busNo" value={f.no} />
                  <button type="submit" className="radd-btn">ضع</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
      {canEdit && isLast && <form method="post" action="/admin/do/bus-remove" className="rdel"><Hidden /><button className="adm-link danger" type="submit">حذف هذه الحافلة</button></form>}
    </>
  )
}

/** One rider: seat number to pick, who they are, and whether they have boarded. */
function Rider({ r, free, canEdit, Hidden }: { r: BusRider; free: number[]; canEdit: boolean; Hidden: () => React.ReactNode }) {
  const options = [...(r.seat_no != null ? [r.seat_no] : []), ...free].sort((a, b) => a - b)
  return (
    <li>
      {canEdit && r.takes_seat ? (
        <form method="post" action="/admin/do/bus-seat" className="seat-pick">
          <Hidden /><input type="hidden" name="pilgrimId" value={r.pilgrim_id} />
          <select name="seat" defaultValue={r.seat_no ?? ''} aria-label={`مقعد ${r.name_ar}`} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
            <option value="">—</option>
            {options.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </form>
      ) : <span className="seat-no">{r.takes_seat ? (r.seat_no ?? '—') : 'حِجر'}</span>}
      <span>
        <strong>{r.name_ar}</strong>
        <small>{r.gender === 'male' ? 'ذكر' : 'أنثى'}{r.child ? ' · طفل' : ''}{r.takes_seat ? '' : ' · بدون مقعد'}</small>
      </span>
      <span className="legs"><i className={r.go ? 'on' : undefined} title="صعود الذهاب">ذ</i><i className={r.back ? 'on' : undefined} title="صعود العودة">ع</i></span>
    </li>
  )
}

function CopyText({ value }: { value: string }) {
  const [done, setDone] = useState(false)
  return (
    <button type="button" className="back btool wide-btn" onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1800) } catch { /* blocked */ } }}>
      <AdmIcon name="docs" size={18} /><span>{done ? 'تم النسخ ✓' : 'انسخ الرسالة'}</span>
    </button>
  )
}

/** Puts some or all of one booking into a room that suits whoever is ticked. */
function Place({ group, board, Hidden, close, open }: { group: BoardPerson[]; board: Board; Hidden: () => React.ReactNode; close: () => void; open: (s: Sheet) => void }) {
  const [ticked, setTicked] = useState<string[]>(group.map((p) => p.pilgrim_id))
  if (group.length === 0) return <Head title="تم تسكينهم" close={close} />
  const chosen = group.filter((p) => ticked.includes(p.pilgrim_id))
  const rooms = board.rooms
    .map((r) => ({ r, left: r.capacity - r.people.length, ok: chosen.length > 0 && fits(r.kind, chosen) && r.capacity - r.people.length >= chosen.length }))
    .sort((a, b) => Number(b.ok) - Number(a.ok) || a.left - b.left)
  const best = rooms.find((x) => x.ok)
  const mixed = chosen.some((p) => p.gender !== chosen[0]?.gender)
  return (
    <form method="post" action="/admin/do/room-assign">
      <Head title={group[0].lead_name} sub={<><span dir="ltr">{group[0].number}</span> · {group.length > 1 ? `${group.length} أفراد` : 'فرد'}</>} close={close} avatar={<i className="avatar big" aria-hidden="true">{initials(group[0].lead_name)}</i>} />
      <Hidden />
      <h3>مَن يسكن</h3>
      <div className="bflags">
        {group.map((p) => (
          <label key={p.pilgrim_id} className="adm-check">
            <input type="checkbox" name="pilgrimId" value={p.pilgrim_id} checked={ticked.includes(p.pilgrim_id)} onChange={() => setTicked((t) => (t.includes(p.pilgrim_id) ? t.filter((x) => x !== p.pilgrim_id) : [...t, p.pilgrim_id]))} />
            <span>{p.name_ar}</span> <b className={`g ${p.gender}`}>{p.gender === 'male' ? 'ذكر' : 'أنثى'}</b>
          </label>
        ))}
      </div>
      <h3>الغرفة {mixed && <small>· رجال ونساء معًا: غرفة عائلة فقط</small>}</h3>
      {board.rooms.length === 0 ? (
        <p className="reg-hint">لا توجد غرف بعد. <button type="button" className="linkish" onClick={() => open({ kind: 'add' })}>أضف غرفًا</button></p>
      ) : (
        <div className="rchoices">
          {rooms.map(({ r, left, ok }) => (
            <label key={`${r.id}-${chosen.length}-${mixed}`} className={`${r.kind}${ok ? '' : ' off'}`}>
              <input type="radio" name="roomId" value={r.id} disabled={!ok} defaultChecked={r.id === best?.r.id} required />
              <span><b dir="ltr">{r.label}</b><small>{KIND_NAMES[r.kind]} · {left > 0 ? beds(left) : 'ممتلئة'}</small></span>
              <span className="beds">{Array.from({ length: r.capacity }, (_, i) => <i key={i} className={r.people[i] ? r.people[i].gender : undefined} />)}</span>
            </label>
          ))}
        </div>
      )}
      <footer><button type="button" className="back" onClick={close}>إلغاء</button><button className="btn" type="submit" disabled={!best}>{best ? 'تسكين' : 'لا توجد غرفة مناسبة'}</button></footer>
    </form>
  )
}
