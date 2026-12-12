'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AdmIcon, type IconName } from './AdmIcon'

/** A page of the panel the box can jump to; `key` is its «G then key» shortcut. */
export interface CommandPage { href: string; label: string; icon: IconName; key?: string }

interface Hit { id: string; number: string; name: string; phone: string | null; people: number; status: string; statusText: string; trip: string; due: number | null }
type Tab = 'all' | 'bookings' | 'pages' | 'actions'
interface Row { key: string; tab: Exclude<Tab, 'all'>; icon: IconName | string; title: string; sub?: string; tag?: string; href: string; external?: boolean; recent?: string }

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'الكل' }, { key: 'bookings', label: 'الحجوزات' }, { key: 'pages', label: 'الصفحات' }, { key: 'actions', label: 'أوامر' },
]
const RECENT_KEY = 'adm:recent-search'
const money = (n: number) => n.toLocaleString('en-US')
const digits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
}
/** Opening and closing play a short animation; the box stays in the page until its closing one ends. */
const CLOSE_MS = 160

function readRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((s) => typeof s === 'string').slice(0, 5) : [] } catch { return [] }
}

/**
 * The panel's keyboard layer: the search-and-commands box (Ctrl+K or /), the shortcuts sheet (?),
 * and «G then a letter» to jump between pages. Nothing here is needed to use the panel: every action has a link too.
 */
export function AdminCommands({ pages, canBook }: { pages: CommandPage[]; canBook: boolean }) {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [palette, setPalette] = useState<'closed' | 'open' | 'closing'>('closed')
  const [help, setHelp] = useState<'closed' | 'open' | 'closing'>('closed')
  useEffect(() => setMounted(true), [])

  const openPalette = useCallback(() => { setHelp('closed'); setPalette('open') }, [])
  const closePalette = useCallback(() => setPalette((s) => (s === 'open' ? 'closing' : s)), [])
  const closeHelp = useCallback(() => setHelp((s) => (s === 'open' ? 'closing' : s)), [])
  useEffect(() => {
    if (palette !== 'closing') return
    const t = setTimeout(() => setPalette('closed'), CLOSE_MS); return () => clearTimeout(t)
  }, [palette])
  useEffect(() => {
    if (help !== 'closing') return
    const t = setTimeout(() => setHelp('closed'), CLOSE_MS); return () => clearTimeout(t)
  }, [help])
  useEffect(() => {
    document.documentElement.classList.toggle('adm-cmd-open', palette === 'open' || help === 'open')
  }, [palette, help])

  // Keys that work on every page. Listening in the capture phase lets «G then B» win over a page's own B.
  const goKeys = useMemo(() => new Map(pages.filter((p) => p.key).map((p) => [p.key!, p.href])), [pages])
  useEffect(() => {
    let g = 0
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault(); e.stopPropagation()
        setPalette((s) => (s === 'open' ? 'closing' : 'open')); setHelp('closed'); return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.documentElement.classList.contains('adm-cmd-open')) return
      const k = e.key.toLowerCase()
      if (g && Date.now() - g < 1200) {
        g = 0
        const href = goKeys.get(k)
        if (href) { e.preventDefault(); e.stopPropagation(); router.push(href) }
        return
      }
      g = 0
      if (document.documentElement.classList.contains('adm-sheet-open')) return
      if (e.key === '/') { e.preventDefault(); e.stopPropagation(); openPalette() }
      else if (e.key === '?') { e.preventDefault(); e.stopPropagation(); setHelp('open') }
      else if (k === 'g') { g = Date.now() }
      else if (k === 'n' && canBook) { e.preventDefault(); e.stopPropagation(); router.push('/admin/bookings/new') }
    }
    const onOpen = () => openPalette()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('adm:search', onOpen)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('adm:search', onOpen) }
  }, [goKeys, canBook, router, openPalette])

  if (!mounted) return null
  return createPortal(
    <div className="adm adm-portal">
      {palette !== 'closed' && <Palette pages={pages} canBook={canBook} closing={palette === 'closing'} onClose={closePalette} />}
      {help !== 'closed' && <Shortcuts pages={pages} canBook={canBook} closing={help === 'closing'} onClose={closeHelp} />}
    </div>,
    document.body,
  )
}

function Palette({ pages, canBook, closing, onClose }: { pages: CommandPage[]; canBook: boolean; closing: boolean; onClose: () => void }) {
  const router = useRouter()
  const [q, setQ] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [hits, setHits] = useState<Hit[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { setRecent(readRecent()); input.current?.focus() }, [])

  const term = digits(q).trim()
  // Bookings come from the server a moment after typing stops; an older answer never replaces a newer one.
  useEffect(() => {
    if (term.length < 2) { setHits([]); setMore(false); setLoading(false); setFailed(false); return }
    const ctrl = new AbortController()
    setLoading(true)
    const t = setTimeout(() => {
      fetch(`/admin/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal, credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: { hits: Hit[]; more: boolean }) => { setHits(d.hits); setMore(d.more); setFailed(false); setLoading(false) })
        .catch((err) => { if ((err as Error).name !== 'AbortError') { setFailed(true); setLoading(false) } })
    }, 160)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [term])

  const remember = (s: string) => {
    const v = s.trim(); if (v.length < 2) return
    const next = [v, ...readRecent().filter((x) => x !== v)].slice(0, 5)
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)) } catch { /* private mode: nothing to keep */ }
  }

  const rows = useMemo(() => {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean)
    const fits = (label: string) => words.every((w) => label.toLowerCase().includes(w))
    const out: Row[] = []
    if (term.length >= 2) {
      for (const h of hits) out.push({ key: `b-${h.id}`, tab: 'bookings', icon: h.name.trim().charAt(0) || '#', title: h.name, sub: `\u2066${h.number}\u2069 · ${h.trip}${h.people > 1 ? ` · ${h.people} أفراد` : ''}`, tag: h.statusText, href: `/admin/bookings/${h.id}` })
      if (more) out.push({ key: 'b-more', tab: 'bookings', icon: 'search', title: `كل نتائج «${term}»`, sub: 'في صفحة البحث', href: `/admin/search?q=${encodeURIComponent(term)}` })
      const top = hits[0]
      if (top) {
        if (top.due && top.due > 0) out.push({ key: 'a-pay', tab: 'actions', icon: 'pay', title: `سجّل دفعة لـ${top.name}`, sub: `المتبقي ${money(top.due)} ريال`, href: `/admin/bookings/${top.id}?tab=pay` })
        if (top.phone) out.push({ key: 'a-wa', tab: 'actions', icon: 'chat', title: `راسل ${top.name} على واتساب`, sub: `\u2066${top.phone}\u2069`, href: `https://wa.me/${top.phone.replace(/\D/g, '')}`, external: true })
      }
    }
    if (canBook && (!words.length || fits('حجز جديد تسجيل من المكتب'))) out.push({ key: 'a-new', tab: 'actions', icon: 'plus', title: 'حجز جديد', sub: 'تسجيل من المكتب', href: '/admin/bookings/new' })
    for (const p of pages) if (!words.length || fits(p.label)) out.push({ key: `p-${p.href}`, tab: 'pages', icon: p.icon, title: p.label, href: p.href })
    if (!words.length) for (const r of recent) out.unshift({ key: `r-${r}`, tab: 'bookings', icon: 'clock', title: r, sub: 'بحث سابق', href: '', recent: r })
    return out
  }, [term, hits, more, pages, recent, canBook])

  const shown = tab === 'all' ? rows : rows.filter((r) => r.tab === tab)
  const counts = useMemo(() => ({ bookings: rows.filter((r) => r.tab === 'bookings' && !r.recent).length, pages: rows.filter((r) => r.tab === 'pages').length, actions: rows.filter((r) => r.tab === 'actions').length }), [rows])
  useEffect(() => setActive(0), [term, tab, hits])
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active])

  const go = (r: Row | undefined) => {
    if (!r) return
    if (r.recent) { setQ(r.recent); input.current?.focus(); return }
    remember(term)
    if (r.external) window.open(r.href, '_blank', 'noopener')
    else router.push(r.href)
    onClose()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(shown.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) go(shown[active]); else if (term.length >= 2) { remember(term); router.push(`/admin/search?q=${encodeURIComponent(term)}`); onClose() } }
    else if (e.key === 'Tab') { e.preventDefault(); const i = TABS.findIndex((t) => t.key === tab); setTab(TABS[(i + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length].key) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }

  // Rows grouped under a heading, in this order; within the «all» tab the headings show what each group is.
  const groups: { title: string; rows: Row[] }[] = []
  const heading = (r: Row) => (r.recent ? 'آخر البحث' : r.tab === 'bookings' ? 'الحجوزات' : r.tab === 'actions' ? 'أوامر سريعة' : 'انتقال إلى')
  for (const r of shown) { const t = heading(r); const g = groups.at(-1); if (g?.title === t) g.rows.push(r); else groups.push({ title: t, rows: [r] }) }
  let i = -1

  return (
    <>
      <div className={`cmd-scrim${closing ? ' out' : ''}`} onClick={onClose} aria-hidden="true" />
      <div className={`cmd${closing ? ' out' : ''}`} role="dialog" aria-modal="true" aria-label="بحث وأوامر" onKeyDown={onKey}>
        <div className="cmd-in">
          <AdmIcon name="search" size={20} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن معتمر أو حجز أو صفحة" aria-label="بحث وأوامر"
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={shown[active] ? `cmd-${active}` : undefined} autoComplete="off" spellCheck={false} enterKeyHint="search" />
          {loading ? <i className="cmd-spin" aria-hidden="true" /> : <kbd>Esc</kbd>}
        </div>
        <div className="cmd-tabs" role="tablist" aria-label="نوع النتائج">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} tabIndex={-1} onClick={() => { setTab(t.key); input.current?.focus() }}>
              {t.label}{t.key !== 'all' && counts[t.key] > 0 && <b>{counts[t.key]}</b>}
            </button>
          ))}
        </div>
        <div className="cmd-list" id="cmd-list" role="listbox" ref={list} aria-label="النتائج">
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <h4>{g.title}</h4>
              {g.rows.map((r) => {
                i += 1
                const n = i
                return (
                  <div key={r.key} id={`cmd-${n}`} data-i={n} role="option" aria-selected={n === active} className="cmd-row"
                    onMouseMove={() => setActive(n)} onClick={() => go(r)}>
                    <span className="cmd-ico" aria-hidden="true">{r.icon.length > 2 ? <AdmIcon name={r.icon as IconName} size={17} /> : r.icon}</span>
                    <span className="cmd-txt"><b>{r.title}</b>{r.sub && <small dir="rtl">{r.sub}</small>}</span>
                    {r.tag && <span className="cmd-tag">{r.tag}</span>}
                    {n === active && <kbd className="cmd-enter" aria-hidden="true">Enter</kbd>}
                  </div>
                )
              })}
            </div>
          ))}
          {term.length >= 2 && !loading && !failed && hits.length === 0 && (tab === 'all' || tab === 'bookings') && <p className="cmd-empty">لا يوجد حجز باسم أو رقم «{term}».</p>}
          {failed && <p className="cmd-empty">تعذّر البحث الآن. اضغط Enter لفتح صفحة البحث.</p>}
          {term.length < 2 && tab === 'bookings' && !recent.length && <p className="cmd-empty">اكتب حرفين على الأقل من الاسم أو الجوال أو الجواز أو رقم الحجز.</p>}
        </div>
        <div className="cmd-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> تنقّل</span><span><kbd>Enter</kbd> افتح</span><span><kbd>Tab</kbd> النوع التالي</span><span><kbd>?</kbd> كل الاختصارات</span>
        </div>
      </div>
    </>
  )
}

function Shortcuts({ pages, canBook, closing, onClose }: { pages: CommandPage[]; canBook: boolean; closing: boolean; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); onClose() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const row = (label: string, keys: string[]) => (
    <div key={label}><span>{label}</span><span className="keys">{keys.map((k, i) => <kbd key={i}>{k}</kbd>)}</span></div>
  )
  return (
    <>
      <div className={`cmd-scrim${closing ? ' out' : ''}`} onClick={onClose} aria-hidden="true" />
      <div className={`cmd keys-sheet${closing ? ' out' : ''}`} role="dialog" aria-modal="true" aria-labelledby="keys-title" tabIndex={-1} ref={box}>
        <header><h2 id="keys-title">اختصارات لوحة المفاتيح</h2><button type="button" onClick={onClose} aria-label="إغلاق"><AdmIcon name="close" size={20} /></button></header>
        <div className="keys-grid">
          <h3>في كل مكان</h3>
          {row('بحث وأوامر', ['Ctrl', 'K'])}
          {row('بحث سريع', ['/'])}
          {row('هذه القائمة', ['?'])}
          {canBook && row('حجز جديد', ['N'])}
          <h3>انتقال</h3>
          {pages.filter((p) => p.key).map((p) => row(p.label, ['G', p.key!.toUpperCase()]))}
          <h3>في قائمة المسجلين</h3>
          {row('الحجز التالي / السابق', ['J', 'K'])}
          {row('نظرة سريعة', ['Space'])}
          {row('افتح الحجز', ['Enter'])}
          {row('تحديد الحجز', ['X'])}
          {row('سجّل دفعة', ['P'])}
        </div>
      </div>
    </>
  )
}
