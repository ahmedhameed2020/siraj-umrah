'use client'

import Link from 'next/link'
import { startTransition, useEffect, useMemo, useRef, useState, ViewTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createPortal } from 'react-dom'
import type { BoardRow, StatusCounts } from '@/lib/board'
import { AdmIcon } from './AdmIcon'

type Status = 'all' | 'pending' | 'review' | 'paid' | 'cancelled' | 'expired'
type Sort = 'new' | 'name' | 'due'
type Flag = 'dup' | 'incomplete' | 'docs_missing' | 'docs_review' | 'visa_open' | 'no_bus' | 'new'
type Svc = '' | 'trip' | 'trip_visa' | 'visa_only'

const STATUS_NAMES: Record<Exclude<Status, 'all'>, string> = { pending: 'بانتظار الدفع', review: 'قيد المراجعة', paid: 'مدفوع', cancelled: 'ملغي', expired: 'انتهت المهلة' }
const CHIPS: Status[] = ['all', 'pending', 'paid', 'cancelled', 'expired']
const SERVICE_NAMES: Record<Exclude<Svc, ''>, string> = { trip: 'رحلة بدون تأشيرة', trip_visa: 'رحلة شاملة التأشيرة', visa_only: 'تأشيرة فقط' }
const FLAG_NAMES: Record<Flag, string> = { dup: 'مكرر محتمل', incomplete: 'بيانات ناقصة', docs_missing: 'مستندات ناقصة', docs_review: 'مستندات للمراجعة', visa_open: 'تأشيرة لم تصدر', no_bus: 'بدون حافلة', new: 'جديد اليوم' }
const FLAGS = Object.keys(FLAG_NAMES) as Flag[]
const SORT_NAMES: Record<Sort, string> = { new: 'الأحدث', name: 'الاسم', due: 'الأكثر متبقيًا' }
/** Whether a booking has a follow-up flag; the same test for the list, the filter sheet's counts and saved views. */
const hasFlag = (r: BoardRow, f: Flag) =>
  f === 'dup' ? r.maybe_dup
  : f === 'incomplete' ? r.incomplete
  : f === 'docs_missing' ? r.docs_need > r.docs_have
  : f === 'docs_review' ? r.docs_review
  : f === 'visa_open' ? r.visa_need > r.visa_done
  : f === 'no_bus' ? !r.on_bus && ['pending', 'review', 'paid'].includes(r.status)
  : r.is_new

/**
 * A saved filter: a status, follow-up flags, a service and an order, under a name staff chose. Kept on this device
 * (the browser's storage), the same for every trip. Three starters are offered until the list is first changed.
 */
interface View { id: string; name: string; status: Status; flags: Flag[]; svc: Svc; sort: Sort }
const VIEWS_KEY = 'adm:views:v1'
const STARTERS: View[] = [
  { id: 'docs', name: 'مستندات ناقصة', status: 'all', flags: ['docs_missing'], svc: '', sort: 'new' },
  { id: 'unpaid', name: 'لم يدفعوا بعد', status: 'pending', flags: [], svc: '', sort: 'new' },
  { id: 'bus', name: 'بلا حافلة', status: 'all', flags: ['no_bus'], svc: '', sort: 'new' },
]
const fitsView = (r: BoardRow, v: Pick<View, 'status' | 'flags' | 'svc'>) =>
  (v.status === 'all' || r.status === v.status) && (!v.svc || r.service === v.svc) && v.flags.every((f) => hasFlag(r, f))
function readViews(): View[] {
  try {
    const raw = localStorage.getItem(VIEWS_KEY)
    if (raw === null) return STARTERS
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list.filter((v) => v && typeof v.name === 'string' && Array.isArray(v.flags)).slice(0, 12) : STARTERS
  } catch { return STARTERS }
}

/** Bookings drawn at a time; the rest come with «عرض المزيد». */
const PAGE = 20

const money = (n: number) => n.toLocaleString('en-US')
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
const norm = (s: string) => digits(s).toLowerCase().replace(/[\s+-]+/g, ' ').trim()
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(' ')
const phoneDigits = (p: string) => p.replace(/\D/g, '')
const statusText = (r: BoardRow) => (r.status === 'pending' && r.pay_state === 'part' ? 'دفع عربونًا' : STATUS_NAMES[r.status])

interface Stats { seats: number; capacity: number; paid: number; waiting: number; collected: number; due: number }
interface Props {
  rows: BoardRow[]; counts: StatusCounts; stats: Stats
  tripId: string; tripQuery: string; canEdit: boolean; fin: boolean; buses: number
  initial: { status?: string; q?: string; sort?: string; flags?: string; svc?: string }
  flash?: { text: string; tone: 'ok' | 'warn' } | null
}

export function BookingsBoard({ rows, counts, stats, tripId, tripQuery, canEdit, fin, buses, initial, flash }: Props) {
  const [status, setStatus] = useState<Status>(CHIPS.includes(initial.status as Status) || initial.status === 'review' ? (initial.status as Status) : 'all')
  const [q, setQ] = useState(initial.q ?? '')
  const [sort, setSort] = useState<Sort>((['name', 'due'] as Sort[]).includes(initial.sort as Sort) ? (initial.sort as Sort) : 'new')
  const [flags, setFlags] = useState<Flag[]>((initial.flags ?? '').split(',').filter((f): f is Flag => FLAGS.includes(f as Flag)))
  const [svc, setSvc] = useState<Svc>((['trip', 'trip_visa', 'visa_only'] as Svc[]).includes(initial.svc as Svc) ? (initial.svc as Svc) : '')
  const [sheet, setSheet] = useState<BoardRow | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const [picked, setPicked] = useState(0)
  const [cancelOpen, setCancelOpen] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const form = useRef<HTMLFormElement>(null)
  // A new search or filter starts from the top of the list again, with nothing ticked.
  useEffect(() => { setLimit(PAGE); form.current?.querySelectorAll<HTMLInputElement>('input[name="bookingId"]').forEach((b) => { b.checked = false }); setPicked(0) }, [status, q, sort, flags, svc])
  // The sheets live at the top of the page so nothing on it (the page's fade-in, the tab bar) can sit above them.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  // Keep the address in step with what is shown, so a refresh, a shared link or coming back lands on the same view.
  useEffect(() => {
    const url = new URL(location.href)
    const set = (k: string, v: string) => (v ? url.searchParams.set(k, v) : url.searchParams.delete(k))
    set('status', status === 'all' ? '' : status); set('q', q.trim()); set('sort', sort === 'new' ? '' : sort); set('f', flags.join(',')); set('svc', svc)
    for (const k of ['done', 'error']) url.searchParams.delete(k)
    history.replaceState(history.state, '', url)
  }, [status, q, sort, flags, svc])
  useEffect(() => {
    document.documentElement.classList.toggle('adm-sheet-open', !!sheet || filtersOpen)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setSheet(null); setFiltersOpen(false) } }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.classList.remove('adm-sheet-open') }
  }, [sheet, filtersOpen])

  const shown = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean)
    const list = rows.filter((r) =>
      (status === 'all' || r.status === status) &&
      (!svc || r.service === svc) &&
      words.every((w) => r.search.includes(w)) &&
      flags.every((f) => hasFlag(r, f)))
    if (sort === 'name') return [...list].sort((a, b) => a.lead_name.localeCompare(b.lead_name, 'ar'))
    if (sort === 'due') return [...list].sort((a, b) => (b.remaining ?? -1) - (a.remaining ?? -1))
    return list
  }, [rows, status, q, sort, flags, svc])

  // Saved filters: applying one is a transition, so the list cross-fades to its new rows instead of jumping.
  const [views, setViews] = useState<View[]>([])
  const [naming, setNaming] = useState<string | null>(null)
  useEffect(() => setViews(readViews()), [])
  const storeViews = (next: View[]) => { setViews(next); try { localStorage.setItem(VIEWS_KEY, JSON.stringify(next)) } catch { /* storage full or private: kept for this visit */ } }
  const same = (v: View) => v.status === status && v.svc === svc && v.sort === sort && v.flags.length === flags.length && v.flags.every((f) => flags.includes(f))
  const apply = (v: Pick<View, 'status' | 'flags' | 'svc' | 'sort'>) => startTransition(() => { setStatus(v.status); setFlags(v.flags); setSvc(v.svc); setSort(v.sort) })
  const custom = status !== 'all' || flags.length > 0 || !!svc || sort !== 'new'
  const suggestName = () => [status !== 'all' ? STATUS_NAMES[status] : '', ...flags.map((f) => FLAG_NAMES[f]), svc ? SERVICE_NAMES[svc] : '', sort !== 'new' ? SORT_NAMES[sort] : ''].filter(Boolean).join(' · ')
  const saveView = (name: string) => {
    const n = name.trim().slice(0, 40)
    if (n) storeViews([...views, { id: `v${Date.now().toString(36)}`, name: n, status, flags, svc, sort }])
    setNaming(null)
  }
  const pickStatus = (s: Status) => startTransition(() => setStatus(s))

  // Keyboard: J and K walk the list, Space opens the quick view, Enter the booking, X ticks it, P goes to its payment.
  const router = useRouter()
  const [cursor, setCursor] = useState(-1)
  useEffect(() => setCursor(-1), [status, q, sort, flags, svc])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || sheet || filtersOpen) return
      const t = e.target as HTMLElement | null
      // Letters work unless a text field has the focus; Space and Enter keep their own job on a focused button or link.
      const field = !!t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !['checkbox', 'radio'].includes((t as HTMLInputElement).type)))
      const control = !!t && /^(INPUT|BUTTON|A|SUMMARY)$/.test(t.tagName)
      if (field || document.documentElement.classList.contains('adm-cmd-open')) return
      if ((e.key === ' ' || e.key === 'Enter') && control) return
      const k = e.key.toLowerCase()
      const max = Math.min(shown.length, limit) - 1
      if (k === 'j' || k === 'k') {
        e.preventDefault()
        setCursor((c) => (k === 'j' ? Math.min(max, c + 1) : Math.max(0, c - 1)))
        return
      }
      const r = shown[cursor]
      if (!r) return
      if (e.key === ' ') { e.preventDefault(); setSheet(r) }
      else if (e.key === 'Enter') { e.preventDefault(); router.push(`/admin/bookings/${r.id}`) }
      else if (k === 'x') {
        const box = form.current?.querySelector<HTMLInputElement>(`input[name="bookingId"][value="${r.id}"]`)
        if (box) { box.checked = !box.checked; setPicked(form.current?.querySelectorAll('input[name="bookingId"]:checked').length ?? 0) }
      } else if (k === 'p' && fin) { e.preventDefault(); router.push(`/admin/bookings/${r.id}?tab=pay`) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, cursor, limit, sheet, filtersOpen, fin, router])
  useEffect(() => {
    if (cursor < 0) return
    form.current?.querySelectorAll('li.pick')[cursor]?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [cursor])

  const toggleFlag = (f: Flag) => setFlags((all) => (all.includes(f) ? all.filter((x) => x !== f) : [...all, f]))
  const filtering = flags.length > 0 || !!svc
  const clearAll = () => startTransition(() => { setFlags([]); setSvc(''); setQ(''); setStatus('all') })
  const listUrl = () => `${location.pathname}${location.search}`
  const open = (r: BoardRow) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
    event.preventDefault()
    setSheet(r)
  }

  return (
    <>
      {flash && <p className={flash.tone === 'ok' ? 'adm-ok' : 'reg-warn'} role={flash.tone === 'ok' ? 'status' : 'alert'}>{flash.text}</p>}

      <section className="bstats" aria-label="ملخص الرحلة">
        <button type="button" onClick={() => setStatus('all')} className={status === 'all' ? 'on' : undefined}>
          <small>المقاعد المحجوزة</small><b>{stats.seats}<span> من {stats.capacity}</span></b>
          <i className={`meter${stats.seats > stats.capacity ? ' over' : ''}`}><i style={{ width: `${Math.min(100, Math.round((stats.seats / Math.max(1, stats.capacity)) * 100))}%` }} /></i>
        </button>
        <button type="button" onClick={() => setStatus('paid')} className={status === 'paid' ? 'on' : undefined}><small>دفعوا</small><b>{stats.paid}</b></button>
        <button type="button" onClick={() => setStatus('pending')} className={status === 'pending' ? 'on' : undefined}><small>بانتظار الدفع</small><b>{stats.waiting}</b></button>
        {fin && <button type="button" onClick={() => setStatus('paid')}><small>المحصَّل</small><b>{money(stats.collected)}</b></button>}
        {fin && <button type="button" onClick={() => { setStatus('pending'); setSort('due') }}><small>المنتظَر</small><b>{money(stats.due)}</b></button>}
      </section>

      <div className="btools">
        <label className="bsearch">
          <AdmIcon name="search" size={18} />
          <input ref={search} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الجوال أو الجواز أو رقم الحجز" aria-label="بحث" enterKeyHint="search" />
          {q && <button type="button" onClick={() => { setQ(''); search.current?.focus() }} aria-label="مسح البحث"><AdmIcon name="close" size={16} /></button>}
        </label>
        <button type="button" className={`back btool${filtering ? ' on' : ''}`} onClick={() => setFiltersOpen(true)}>
          <AdmIcon name="filter" size={18} /><span>فلترة</span>{filtering && <b>{flags.length + (svc ? 1 : 0)}</b>}
        </button>
        <label className="bsort">
          <span className="sr-only">ترتيب</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="ترتيب">
            {(Object.keys(SORT_NAMES) as Sort[]).filter((s) => fin || s !== 'due').map((s) => <option key={s} value={s}>{SORT_NAMES[s]}</option>)}
          </select>
        </label>
        <details className="adm-menu">
          <summary className="back btool"><AdmIcon name="download" size={18} /><span>تصدير</span></summary>
          <div>
            <a href={`/admin/export${tripQuery}`}>ملف Excel<small>كل المسجلين في جدول</small></a>
            <Link href={`/admin/print${tripQuery}`}>كشف PDF<small>كشف المعتمرين للطباعة</small></Link>
            <Link href={`/admin/cards${tripQuery}`}>بطاقات المعتمرين<small>4 بطاقات في كل ورقة</small></Link>
          </div>
        </details>
        {canEdit && <Link className="back btool push" href={`/admin/bookings/import?trip=${tripId}`}><AdmIcon name="upload" size={18} /><span>استيراد قائمة</span></Link>}
        {canEdit && <Link className="btn btool add" href={`/admin/bookings/new?trip=${tripId}`}><AdmIcon name="plus" size={18} /><span>حجز جديد</span></Link>}
      </div>

      {mounted && (views.length > 0 || custom) && (
        <div className="bviews" role="group" aria-label="الفلاتر المحفوظة">
          {views.map((v) => {
            const on = same(v)
            return (
              <span key={v.id} className={`bview${on ? ' on' : ''}`}>
                <button type="button" aria-pressed={on} onClick={() => apply(on ? { status: 'all', flags: [], svc: '', sort: 'new' } : v)}>
                  <i aria-hidden="true">★</i>{v.name}<b>{rows.filter((r) => fitsView(r, v)).length}</b>
                </button>
                <button type="button" className="bview-x" onClick={() => storeViews(views.filter((x) => x.id !== v.id))} aria-label={`احذف «${v.name}» من المحفوظة`} title="احذف من المحفوظة"><AdmIcon name="close" size={13} /></button>
              </span>
            )
          })}
          {naming !== null ? (
            <span className="bview-name">
              <input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} maxLength={40} aria-label="اسم الفلتر"
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveView(naming) } else if (e.key === 'Escape') { e.stopPropagation(); setNaming(null) } }} />
              <button type="button" className="btn" onClick={() => saveView(naming)}>حفظ</button>
              <button type="button" className="linkish" onClick={() => setNaming(null)}>إلغاء</button>
            </span>
          ) : custom && !views.some(same) && (
            <button type="button" className="bview-save" onClick={() => setNaming(suggestName())}><AdmIcon name="plus" size={15} />احفظ هذا الفلتر</button>
          )}
        </div>
      )}

      <nav className="chips bchips" aria-label="الحالة">
        {CHIPS.map((s) => (
          <button key={s} type="button" className="chip" aria-pressed={status === s} onClick={() => pickStatus(s)}>
            {s === 'all' ? 'الكل' : STATUS_NAMES[s]} <b>{s === 'all' ? counts.all : counts[s] + (s === 'pending' ? counts.review : 0)}</b>
          </button>
        ))}
      </nav>
      {filtering && (
        <div className="bactive">
          {svc && <button type="button" onClick={() => setSvc('')}>{SERVICE_NAMES[svc]} <AdmIcon name="close" size={14} /></button>}
          {flags.map((f) => <button key={f} type="button" onClick={() => toggleFlag(f)}>{FLAG_NAMES[f]} <AdmIcon name="close" size={14} /></button>)}
          <button type="button" className="clear" onClick={() => { setFlags([]); setSvc('') }}>مسح الفلاتر</button>
        </div>
      )}

      {rows.length === 0 && <p className="adm-empty">لم يسجّل أحد في هذه الرحلة بعد. ستظهر الحجوزات هنا فور وصولها.</p>}
      {rows.length > 0 && shown.length === 0 && (
        <div className="adm-empty">لا توجد حجوزات بهذا البحث أو الفلتر. <button type="button" className="linkish" onClick={clearAll}>عرض الكل</button></div>
      )}

      <form method="post" action="/admin/do/bulk" className="bform" ref={form}
        onChange={() => setPicked(form.current?.querySelectorAll('input[name="bookingId"]:checked').length ?? 0)}>
        <input type="hidden" name="back" value={`/admin/bookings${tripQuery}`} />
        {shown.length > 0 && (
          <div className="bcount">
            <SelectShown label={picked ? `${picked} محدد` : 'تحديد الظاهر'} />
            <span>{shown.length === rows.length ? `${rows.length} حجزًا` : `${shown.length} من ${rows.length} حجزًا`}</span>
          </div>
        )}
        <ViewTransition update="blist-fade" default="none">
        <ul className="adm-list blist">
          {shown.length > 0 && (
            <li className="bhead" aria-hidden="true">
              <span /><span className="c-name">صاحب الحجز</span><span className="c-num">رقم الحجز</span><span className="c-what">التقدّم</span><span className="c-status">الحالة</span><span className="c-money">{fin ? 'المبلغ' : 'الدفع'}</span>
            </li>
          )}
          {shown.slice(0, limit).map((r, index) => {
            const share = r.amount ? Math.min(100, Math.round((r.paid / r.amount) * 100)) : 0
            const live = ['pending', 'review', 'paid'].includes(r.status)
            return (
              <li key={r.id} className={`pick${live ? '' : ' dim'}${index === cursor ? ' kb' : ''}`}>
                <input type="checkbox" name="bookingId" value={r.id} aria-label={`اختيار حجز ${r.lead_name}`} />
                <Link href={`/admin/bookings/${r.id}`} className="brow" onClick={open(r)}>
                  <span className="c-name">
                    <i className={`avatar s-${r.status}`} aria-hidden="true">{initials(r.lead_name)}</i>
                    <strong>{r.lead_name}</strong>
                    {r.people > 1 && <em className="ppl">+{r.people - 1}</em>}
                    {r.is_new && <em className="new">جديد</em>}
                    {r.incomplete && <em className="gap">ناقص</em>}
                    {r.maybe_dup && <em className="dup">مكرر؟</em>}
                  </span>
                  <span className="c-num" dir="ltr">{r.number}</span>
                  <span className="c-what">
                    {live ? (
                      <Progress r={r} />
                    ) : <span className="muted">{r.service === 'visa_only' ? 'تأشيرة فقط' : r.service === 'trip_visa' ? 'رحلة شاملة التأشيرة' : 'رحلة بدون تأشيرة'}</span>}
                  </span>
                  <span className="c-status"><span className={`tag ${r.status}`}>{statusText(r)}</span></span>
                  <span className="c-money">
                    {!fin && <small>{r.pay_state === 'full' ? 'مدفوع' : r.pay_state === 'part' ? 'دفع جزءًا' : 'لم يدفع'}</small>}
                    {fin && <b>{r.amount == null ? 'لم يُحدَّد' : `${money(r.amount)} ريال`}</b>}
                    {r.amount != null && r.amount > 0 && <><i className="paybar"><i style={{ width: `${share}%` }} /></i><small>{r.paid >= r.amount ? 'مدفوع' : r.paid > 0 ? `باقٍ ${money(r.remaining ?? 0)}` : 'لم يدفع'}</small></>}
                  </span>
                </Link>
                <span className="hover-actions" aria-hidden="true">
                  {r.lead_phone && <a href={`https://wa.me/${phoneDigits(r.lead_phone)}`} target="_blank" rel="noreferrer" tabIndex={-1} title="واتساب"><AdmIcon name="chat" size={17} /></a>}
                  {r.lead_phone && <a href={`tel:${r.lead_phone}`} tabIndex={-1} title="اتصال"><AdmIcon name="phone" size={17} /></a>}
                  {live && fin && (r.remaining ?? 0) > 0 && <a href={`/admin/bookings/${r.id}?tab=pay`} tabIndex={-1} title="تسجيل دفعة"><AdmIcon name="pay" size={17} /></a>}
                </span>
              </li>
            )
          })}
        </ul>
        </ViewTransition>
        {shown.length > limit && (
          <button type="button" className="back wide pg-load" onClick={() => setLimit((n) => n + PAGE)}>عرض المزيد ({shown.length - limit})</button>
        )}
        {picked > 0 && (
          <div className="pipe-bulk on">
            <span>{picked} محدد</span>
            {fin && <button className="back" type="submit" name="do" value="remind">تذكير</button>}
            <button className="back" type="submit" name="do" value="cards">بطاقات</button>
            {fin && !cancelOpen && <button className="back danger" type="button" onClick={() => setCancelOpen(true)}>إلغاء</button>}
            {fin && cancelOpen && (
              <span className="bulk-cancel">
                <input name="note" type="text" required placeholder="سبب الإلغاء" aria-label="سبب الإلغاء" autoFocus />
                <button className="back danger" type="submit" name="do" value="cancel">ألغِ {picked}</button>
                <button className="linkish" type="button" onClick={() => setCancelOpen(false)}>تراجع</button>
              </span>
            )}
            {canEdit && buses > 0 && (
              <span className="bulk-bus">
                <select name="busNo" aria-label="الحافلة" defaultValue="1">{Array.from({ length: buses }, (_, i) => <option key={i} value={i + 1}>حافلة {i + 1}</option>)}</select>
                <button className="back" type="submit" name="do" value="bus">ضع</button>
              </span>
            )}
          </div>
        )}
      </form>

      {mounted && createPortal(<div className="adm adm-portal">
      <div className={`bsheet-scrim${sheet || filtersOpen ? ' on' : ''}`} onClick={() => { setSheet(null); setFiltersOpen(false) }} aria-hidden="true" />

      <section className={`bsheet${filtersOpen ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label="فلترة الحجوزات" aria-hidden={!filtersOpen}>
        <i className="grip" aria-hidden="true" />
        <header><h2>فلترة</h2><button type="button" onClick={() => setFiltersOpen(false)} aria-label="إغلاق"><AdmIcon name="close" size={20} /></button></header>
        <h3>الخدمة</h3>
        <div className="chips">
          {(['', 'trip', 'trip_visa', 'visa_only'] as Svc[]).map((s) => <button key={s || 'all'} type="button" className="chip" aria-pressed={svc === s} onClick={() => setSvc(s)}>{s ? SERVICE_NAMES[s] : 'الكل'}</button>)}
        </div>
        <h3>تحتاج متابعة</h3>
        <div className="bflags">
          {FLAGS.map((f) => {
            const count = rows.filter((r) => hasFlag(r, f)).length
            return (
              <label key={f} className="adm-check">
                <input type="checkbox" checked={flags.includes(f)} onChange={() => toggleFlag(f)} /> <span>{FLAG_NAMES[f]}</span> <b>{count}</b>
              </label>
            )
          })}
        </div>
        <footer>
          <button type="button" className="back" onClick={() => { setFlags([]); setSvc('') }}>مسح</button>
          <button type="button" className="btn" onClick={() => setFiltersOpen(false)}>عرض {shown.length} حجزًا</button>
        </footer>
      </section>

      <section className={`bsheet peek${sheet ? ' on' : ''}`} role="dialog" aria-modal="true" aria-label={sheet ? `حجز ${sheet.lead_name}` : 'حجز'} aria-hidden={!sheet}>
        <i className="grip" aria-hidden="true" />
        {sheet && <Peek r={sheet} canEdit={canEdit && fin} fin={fin} back={listUrl} onClose={() => setSheet(null)} />}
      </section>
      </div>, document.body)}
    </>
  )
}

/** Ticks every booking currently shown. */
function SelectShown({ label }: { label: string }) {
  return (
    <label className="pick-all">
      <input type="checkbox" onChange={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="bookingId"]').forEach((box) => { box.checked = e.currentTarget.checked })} />
      {label}
    </label>
  )
}

type Mark = { key: string; label: string; tone: 'yes' | 'mid' | 'warn' | 'no' }

/**
 * A booking's progress in one glance: a short track (documents, visa, bus) and, beside it, only the next thing it
 * is waiting for. The full state of each step is in the track's label and in the quick view.
 */
function Progress({ r }: { r: BoardRow }) {
  const marks: Mark[] = []
  const docsTone = r.docs_unclear ? 'warn' : r.docs_have >= r.docs_need ? (r.docs_review ? 'mid' : 'yes') : 'no'
  marks.push({ key: 'docs', tone: docsTone, label: r.docs_unclear ? 'صورة غير واضحة' : r.docs_have < r.docs_need ? `مستندات ${r.docs_have}/${r.docs_need}` : r.docs_review ? 'مستندات للمراجعة' : 'المستندات مكتملة' })
  if (r.visa_need > 0) marks.push({ key: 'visa', tone: r.visa_rejected ? 'warn' : r.visa_done >= r.visa_need ? 'yes' : 'no', label: r.visa_rejected ? 'تأشيرة مرفوضة' : r.visa_done < r.visa_need ? `تأشيرة ${r.visa_done}/${r.visa_need}` : 'التأشيرة صدرت' })
  if (r.service !== 'visa_only') marks.push({ key: 'bus', tone: r.on_bus ? 'yes' : 'no', label: r.on_bus ? 'في الحافلة' : 'بلا حافلة' })
  // A rejection or an unclear photo comes first, then what is still missing in order, then a review to do.
  const next = marks.find((m) => m.tone === 'warn') ?? marks.find((m) => m.tone === 'no') ?? marks.find((m) => m.tone === 'mid')
  return (
    <span className="bprog">
      <span className="sr-only">{marks.map((m) => m.label).join('، ')}</span>
      <span className="bprog-track" aria-hidden="true">{marks.map((m) => <i key={m.key} className={m.tone} title={m.label} />)}</span>
      <span className={`bprog-next ${next?.tone ?? 'yes'}`} aria-hidden="true">{next ? <bdi>{next.label}</bdi> : 'مكتمل'}</span>
    </span>
  )
}

/** The quick view of one booking: its numbers, its progress and what to do next, without leaving the list. */
function Peek({ r, canEdit, fin, back, onClose }: { r: BoardRow; canEdit: boolean; fin: boolean; back: () => string; onClose: () => void }) {
  const live = ['pending', 'review', 'paid'].includes(r.status)
  const payable = live && canEdit && r.status !== 'paid' && (r.remaining ?? 0) > 0
  const share = r.amount ? Math.min(100, Math.round((r.paid / r.amount) * 100)) : 0
  const hold = r.hold_until && r.pay_state === 'none' && live ? new Date(r.hold_until) : null
  return (
    <>
      <header>
        <i className={`avatar big s-${r.status}`} aria-hidden="true">{initials(r.lead_name)}</i>
        <div><h2>{r.lead_name}</h2><p><span dir="ltr">{r.number}</span> · {r.people > 1 ? `${r.people} أفراد` : 'فرد واحد'}</p></div>
        <button type="button" onClick={onClose} aria-label="إغلاق"><AdmIcon name="close" size={20} /></button>
      </header>
      {fin && <div className="peek-money">
        <div><small>الإجمالي</small><b>{r.amount == null ? '—' : money(r.amount)}</b></div>
        <div><small>المدفوع</small><b>{money(r.paid)}</b></div>
        <div><small>المتبقي</small><b className={r.remaining ? 'due' : undefined}>{r.remaining == null ? '—' : money(r.remaining)}</b></div>
        {r.amount != null && r.amount > 0 && <i className="paybar wide"><i style={{ width: `${share}%` }} /></i>}
      </div>}
      <dl className="peek-facts">
        <div><dt>الحالة</dt><dd><span className={`tag ${r.status}`}>{statusText(r)}</span>{hold && <small> · المهلة حتى {hold.toLocaleString('ar-QA', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })}</small>}</dd></div>
        <div><dt>الخدمة</dt><dd>{r.service === 'visa_only' ? 'تأشيرة فقط' : r.service === 'trip_visa' ? 'رحلة شاملة التأشيرة' : 'رحلة بدون تأشيرة'} · {r.pay_method === 'cash' ? 'نقدًا' : 'فورًا'}</dd></div>
        {live && <div><dt>المستندات</dt><dd>{r.docs_have} من {r.docs_need}{r.docs_review ? ' · فيها ما ينتظر المراجعة' : ''}{r.docs_unclear ? ' · فيها صورة غير واضحة' : ''}</dd></div>}
        {live && r.visa_need > 0 && <div><dt>التأشيرة</dt><dd>صدرت {r.visa_done} من {r.visa_need}{r.visa_rejected ? ' · فيها رفض' : ''}</dd></div>}
        {live && r.service !== 'visa_only' && <div><dt>الحافلة</dt><dd>{r.on_bus ? 'محدّدة' : 'لم تُحدَّد بعد'}</dd></div>}
        {r.lead_phone && <div><dt>الجوال</dt><dd dir="ltr">{r.lead_phone}</dd></div>}
      </dl>
      <div className="peek-actions">
        {r.lead_phone && <a className="back" href={`https://wa.me/${phoneDigits(r.lead_phone)}`} target="_blank" rel="noreferrer"><AdmIcon name="chat" size={18} />واتساب</a>}
        {r.lead_phone && <a className="back" href={`tel:${r.lead_phone}`}><AdmIcon name="phone" size={18} />اتصال</a>}
        <Link className="back" href={`/admin/bookings/${r.id}${r.docs_review ? '?tab=docs' : ''}`}><AdmIcon name="docs" size={18} />افتح الحجز</Link>
      </div>
      {payable && (
        <form method="post" action="/admin/do/payment" className="peek-pay">
          <h3>تسجيل دفعة</h3>
          <input type="hidden" name="bookingId" value={r.id} />
          <input type="hidden" name="back" value={back()} />
          <div className="peek-pay-row">
            <label><span>المبلغ</span><input name="amount" type="text" inputMode="numeric" dir="ltr" defaultValue={r.remaining ?? ''} required /></label>
            <label><span>الطريقة</span><select name="method" defaultValue={r.pay_method}><option value="cash">نقدًا</option><option value="fawran">فورًا</option></select></label>
          </div>
          <button className="btn" type="submit">تسجيل {r.paid > 0 ? 'الدفعة' : 'الدفعة الأولى'}</button>
          <p className="reg-hint">عربون أو المبلغ كله. يظهر الإيصال في صفحة الحجز.</p>
        </form>
      )}
    </>
  )
}
