'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { View } from '@/content/guide/engine'
import { useT } from '@/i18n/client'
import { matches } from '@/lib/guide-learn'
import { Quotes, wordsOf, type CardActions } from './RecordCard'
import { Icon, Sheet } from './ui'

/** The dua library: find one by its moment, then read it large and swipe to the next. */
export function Duas({ list, favs, actions, content }: { list: View[]; favs: string[]; actions: (r: View) => CardActions; content: { lang: string; dir: 'rtl' | 'ltr' } }) {
  const { t, dir } = useT()
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('')
  const [at, setAt] = useState<number | null>(null)
  const pager = useRef<HTMLDivElement>(null)
  const cats = useMemo(() => [...new Set(list.map((r) => r.dua!.category))], [list])
  const shown = list.filter((r) => (cat === '' || (cat === '*' ? favs.includes(r.id) : r.dua!.category === cat)) && (!query.trim() || matches(query, [r.title, r.dua!.when, r.dua!.category, ...r.quotes.map((q) => q.text)])))
  const open = at !== null && !!shown[at]

  const page = (n: number, smooth = true) => pager.current?.children[n]?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: smooth ? 'smooth' : 'instant' })
  useEffect(() => { if (open) page(at!, false) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => { const p = pager.current; if (p) setAt(Math.min(shown.length - 1, Math.round(Math.abs(p.scrollLeft) / p.clientWidth))) }
  const copy = async (r: View) => { const a = actions(r); try { await navigator.clipboard.writeText(wordsOf(r)); a.toast(t('guide.learn.copied')) } catch { a.toast(t('guide.learn.copyFailed')) } }

  return (
    <>
      <label className="ga-search"><Icon name="search" size={20} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('guide.app.searchDuas')} aria-label={t('guide.app.searchDuas')} /></label>
      <div className="ga-chips" role="group" aria-label={t('guide.learn.filters')} {...content}>
        {['', '*', ...cats].map((c) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>{c === '' ? t('guide.learn.filter.all') : c === '*' ? t('guide.learn.filter.fav') : c}</button>)}
      </div>
      {shown.length === 0 && <p className="ga-empty">{t(cat === '*' && !query ? 'guide.learn.noFav' : 'guide.learn.none')}</p>}
      <ul className="ga-duas" {...content}>
        {shown.map((r, i) => (
          <li key={r.id}><button type="button" onClick={() => setAt(i)}>
            <b>{r.title}</b><small>{r.dua!.when}</small>
            <span lang="ar" dir="rtl" className={r.quotes[0]?.kind}>{r.quotes[0]?.text}</span>
          </button></li>
        ))}
      </ul>
      <Sheet open={open} onClose={() => setAt(null)} title={open ? shown[at!]!.title : ''} tall>
        <div className="ga-pager" ref={pager} onScroll={onScroll} {...content}>
          {shown.map((r) => (
            <section key={r.id} aria-label={r.title}>
              <p className="when">{r.dua!.when} {r.dua!.repeat && <b>{r.dua!.repeat}</b>}</p>
              <Quotes r={r} dir={dir} />
            </section>
          ))}
        </div>
        {open && (() => { const r = shown[at!]!, a = actions(r); return (
          <footer>
            <button type="button" className="ga-ib" disabled={at === 0} onClick={() => page(at! - 1)} aria-label={t('guide.reader.prev')}><Icon name="back" /></button>
            <button type="button" className="ga-ib" aria-pressed={a.fav} onClick={a.onFav} aria-label={t(a.fav ? 'guide.learn.saved' : 'guide.learn.save')}><Icon name="save" fill={a.fav} /></button>
            <span>{t('guide.app.of', { n: at! + 1, total: shown.length })}</span>
            <button type="button" className="ga-ib" onClick={() => copy(r)} aria-label={t('guide.learn.copy')}><Icon name="copy" /></button>
            <button type="button" className="ga-ib" disabled={at === shown.length - 1} onClick={() => page(at! + 1)} aria-label={t('guide.reader.next')}><Icon name="next" /></button>
          </footer>) })()}
      </Sheet>
    </>
  )
}
