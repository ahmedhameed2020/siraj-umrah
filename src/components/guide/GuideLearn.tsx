'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PublishedGuide, View } from '@/content/guide/engine'
import type { Locale } from '@/i18n/config'
import { useT } from '@/i18n/client'
import { COUNTED, INITIAL, LAPS, STAGES, STORAGE_KEY, reduce, type CompanionState } from '@/lib/companion'
import { LEARN_INITIAL, LEARN_KEY, STAGE_CHAPTER, loadLearn, matches, toggle, type LearnState, type Mode } from '@/lib/guide-learn'
import { GuideOffline } from './GuideOffline'
import { RecordCard } from './RecordCard'

const MODES: Mode[] = ['learn', 'now', 'review']
const FILTERS = ['all', 'fav', 'dua', 'mistake', 'faq'] as const
type Filter = (typeof FILTERS)[number]
const textOf = (r: View) => [r.title, ...r.body, r.men, r.women, r.correct, r.why, r.difference, r.dua?.when, r.dua?.category, ...r.quotes.flatMap((q) => [q.text, q.meaning])]

/**
 * «رفيق المعتمر» (ADR-014): the whole guide in one page, so one saved copy opens all of it without a connection.
 * Three ways in (learn, now, quick review) over the same records; everything the pilgrim marks stays on the phone.
 */
export function GuideLearn({ guide, contentLang, officePhone }: { guide: PublishedGuide; contentLang: Locale; officePhone: string }) {
  const { t, locale } = useT()
  const [s, setS] = useState<LearnState>(LEARN_INITIAL)
  const [ready, setReady] = useState(false)
  const [companion, setCompanion] = useState<CompanionState>(INITIAL)
  const [chapter, setChapter] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const top = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      setS(loadLearn(localStorage.getItem(LEARN_KEY)))
      const c = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (c && typeof c === 'object') setCompanion(reduce(INITIAL, { type: 'load', state: c }))
    } catch { /* private mode */ }
    setReady(true)
    // #c6 opens a chapter: the phone's back button and a shared link both work.
    const read = () => { const n = Number(/^#c(\d+)$/.exec(location.hash)?.[1]); setChapter(guide.chapters.some((c) => c.n === n) ? n : null) }
    read(); addEventListener('hashchange', read)
    return () => removeEventListener('hashchange', read)
  }, [guide.chapters])
  useEffect(() => { if (ready) try { localStorage.setItem(LEARN_KEY, JSON.stringify(s)) } catch { /* private mode */ } }, [s, ready])
  useEffect(() => { if (chapter !== null) top.current?.scrollIntoView() }, [chapter])

  const set = (p: Partial<LearnState>) => setS((o) => ({ ...o, ...p }))
  const searching = query.trim() !== '' || filter !== 'all'
  const found = useMemo(() => guide.records.filter((r) => (filter === 'all' || (filter === 'fav' ? s.fav.includes(r.id) : r.kind === filter)) && (!query.trim() || matches(query, textOf(r)))), [guide.records, query, filter, s.fav])
  const current = chapter === null ? null : guide.chapters.find((c) => c.n === chapter)!
  const index = current ? guide.chapters.indexOf(current) : -1
  const stage = STAGES[companion.stage]!
  const nowChapter = STAGE_CHAPTER[stage]
  const laps = COUNTED.includes(stage) ? companion[stage as 'tawaf' | 'sai'] : null
  const readIn = (n: number) => guide.records.filter((r) => r.chapter === n && s.read.includes(r.id)).length

  const card = (r: View) => (
    <RecordCard key={r.id} r={r} preview={guide.preview} simple={s.simple} fav={s.fav.includes(r.id)} read={s.read.includes(r.id)} note={s.notes[r.id] ?? ''}
      onFav={() => set({ fav: toggle(s.fav, r.id) })} onRead={() => set({ read: toggle(s.read, r.id) })}
      onNote={(v) => setS((o) => { const notes = { ...o.notes }; if (v.trim()) notes[r.id] = v; else delete notes[r.id]; return { ...o, notes } })} />
  )
  const content = { lang: contentLang, dir: contentLang === 'en' ? 'ltr' : 'rtl' } as const

  return (
    <div className={`home guide gl size-${s.size}${s.simple ? ' simple' : ''}`} ref={top}>
      <header className="gl-head">
        <Link href="/guide" className="gl-back">{t('guide.reader.back')}</Link>
        <h1>{t('guide.learn.title')}</h1>
        <p>{t('guide.learn.tagline')}</p>
        {guide.preview && <p className="gl-draft" role="note">{t('guide.learn.draft')}</p>}
        {contentLang !== locale && <p className="gl-draft" role="note">{t('guide.learn.arabicOnly')}</p>}
      </header>

      <div className="gl-modes" role="group" aria-label={t('guide.learn.modes')}>
        {MODES.map((m) => <button key={m} type="button" aria-pressed={s.mode === m} onClick={() => { set({ mode: m }); setFilter('all'); setQuery(''); window.scrollTo(0, 0) }}>{t(`guide.learn.mode.${m}`)}</button>)}
      </div>

      <main className="gl-body">
        {s.mode === 'now' && (
          <>
            <Link href="/guide/umrah" className="gl-now">
              <b>{stage === 'start' ? t('guide.hub.start') : stage === 'done' ? t('guide.hub.done') : t('guide.hub.resume', { stage: t(`guide.stage.${stage}`) })}</b>
              <small>{laps !== null ? t('guide.hub.laps', { done: laps, total: LAPS }) : t('guide.learn.nowHint')}</small>
            </Link>
            <nav className="gl-quick" aria-label={t('guide.learn.quick')}>
              <Link href="/guide/duas">{t('guide.hub.duas')}</Link>
              <Link href="/guide#ready">{t('guide.hub.ready')}</Link>
              <Link href="/guide#numbers" className="sos">{t('guide.learn.help')}</Link>
              {officePhone && <a href={`tel:+${officePhone}`}>{t('guide.learn.call')}</a>}
            </nav>
            <h2>{t('guide.learn.thisStep')}</h2>
            <div {...content} className="gl-cards">{guide.records.filter((r) => r.chapter === nowChapter && r.review).map(card)}</div>
          </>
        )}

        {s.mode === 'review' && (
          <div {...content} className="gl-review">
            {guide.chapters.filter((c) => guide.records.some((r) => r.chapter === c.n && r.review)).map((c) => (
              <section key={c.n}><h2>{c.title}</h2><ol>{guide.records.filter((r) => r.chapter === c.n && r.review).map((r) => <li key={r.id}>{r.review}</li>)}</ol></section>
            ))}
          </div>
        )}

        {s.mode === 'learn' && (current ? (
          <>
            <a className="gl-back dark" href="#">{t('guide.learn.allChapters')}</a>
            <h2 {...content} className="gl-title">{current.title}</h2>
            <div {...content} className="gl-cards">{guide.records.filter((r) => r.chapter === current.n).map(card)}</div>
            <nav className="gl-step" aria-label={t('guide.learn.chapters')}>
              {guide.chapters[index - 1] && <a href={`#c${guide.chapters[index - 1]!.n}`}>{t('guide.reader.prev')}</a>}
              {guide.chapters[index + 1] && <a className="next" href={`#c${guide.chapters[index + 1]!.n}`}>{t('guide.reader.next')}<small {...content}>{guide.chapters[index + 1]!.title}</small></a>}
            </nav>
          </>
        ) : (
          <>
            <input className="gl-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('guide.learn.search')} aria-label={t('guide.learn.search')} />
            <div className="gl-filters" role="group" aria-label={t('guide.learn.filters')}>
              {FILTERS.map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`guide.learn.filter.${f}`)}</button>)}
            </div>
            {searching ? (
              <>
                <p className="gl-count" role="status">{found.length ? t('guide.learn.found', { n: found.length }) : t(filter === 'fav' && !query ? 'guide.learn.noFav' : 'guide.learn.none')}</p>
                <div {...content} className="gl-cards">{found.map(card)}</div>
              </>
            ) : (
              <ol className="gl-chapters">
                {guide.chapters.map((c) => <li key={c.n}><a href={`#c${c.n}`}><i>{c.n}</i><span><b {...content}>{c.title}</b><small>{t('guide.learn.progress', { done: readIn(c.n), total: c.count })}</small></span></a></li>)}
              </ol>
            )}
          </>
        ))}

        <section className="gl-settings" aria-label={t('guide.learn.settings')}>
          <h2>{t('guide.learn.settings')}</h2>
          <div className="gl-size" role="group" aria-label={t('guide.learn.size')}>
            <span>{t('guide.learn.size')}</span>
            {([0, 1, 2] as const).map((n) => <button key={n} type="button" aria-pressed={s.size === n} onClick={() => set({ size: n })}>{t(`guide.learn.sizes.${n === 0 ? 'normal' : n === 1 ? 'large' : 'larger'}`)}</button>)}
          </div>
          <label className="gl-switch"><input type="checkbox" checked={s.simple} onChange={(e) => set({ simple: e.target.checked, ...(e.target.checked && s.size === 0 ? { size: 1 as const } : {}) })} /><span><b>{t('guide.learn.simple')}</b><small>{t('guide.learn.simpleHint')}</small></span></label>
        </section>
        <GuideOffline />
        <p className="gl-sign">{t('guide.learn.signature')}</p>
      </main>
    </div>
  )
}
