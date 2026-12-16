'use client'

import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { GuideChecklist } from '@/components/GuideChecklist'
import { GuideTrip } from '@/components/GuideTrip'
import { PrayerTimes } from '@/components/PrayerTimes'
import type { PublishedGuide, View } from '@/content/guide/engine'
import type { Locale } from '@/i18n/config'
import { useT } from '@/i18n/client'
import { INITIAL, LAPS, STORAGE_KEY, milestones, reduce, resumeOf, type CompanionState } from '@/lib/companion'
import type { ChecklistGroup } from '@/lib/guide'
import { LEARN_INITIAL, LEARN_KEY, loadLearn, matches, toggle, viewOf, type LearnState, type Tab } from '@/lib/guide-learn'
import { THEME_KEY, applyTheme, savedTheme, type Theme } from '@/lib/theme-choice'
import { Duas } from './Duas'
import { GuideOffline } from './GuideOffline'
import { SaiLines, TawafRings } from './Laps'
import { RecordCard, type CardActions } from './RecordCard'
import { Icon, Row, Sheet, type IconName } from './ui'

const TABS: Tab[] = ['home', 'trip', 'rites', 'duas', 'more']
const BEFORE = [1, 2, 3], UMRAH = [4, 5, 6, 7, 8, 9], AFTER = [13, 17], CARE = [11, 12, 14, 15, 16]
const textOf = (r: View) => [r.title, ...r.body, r.men, r.women, r.correct, r.why, r.difference, r.notice, r.dua?.when, r.dua?.category, ...r.quotes.flatMap((q) => [q.text, q.meaning])]
const CHECK_KEY = 'siraj-guide-checklist'

interface Props { guide: PublishedGuide; contentLang: Locale; officePhone: string; checklist: ChecklistGroup[]; numbers: { id: string; label: string; number: string }[] }

/**
 * «رفيق المعتمر» (ADR-014): the whole guide as one app screen, so one saved copy opens all of it without a connection.
 * Five tabs; a chapter is pushed over its tab; the address (#c6) drives it, so Android's back button and shared links work.
 * Everything the pilgrim marks stays on the phone.
 */
export function GuideApp({ guide, contentLang, officePhone, checklist, numbers }: Props) {
  const { t, locale } = useT()
  const [s, setS] = useState<LearnState>(LEARN_INITIAL)
  const [ready, setReady] = useState(false)
  const [umrah, setUmrah] = useState<CompanionState>(INITIAL)
  const [packed, setPacked] = useState(0)
  const [hash, setHash] = useState('')
  const [query, setQuery] = useState('')
  const [help, setHelp] = useState(false)
  const [said, setSaid] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const [theme, setTheme] = useState<Theme>('auto')
  // Before the first paint, so a phone in light mode does not flash white when «ليلي» was chosen.
  useLayoutEffect(() => { const v = savedTheme(); setTheme(v); applyTheme(v); return () => applyTheme('auto') }, [])
  const choose = (v: Theme) => { setTheme(v); applyTheme(v); try { localStorage.setItem(THEME_KEY, v) } catch { /* private mode */ } }
  const places = useRef<Record<string, number>>({})
  const motion = useRef<'push' | 'pop' | 'tab' | null>(null)
  const here = useRef('')
  const { tab, chapter, page } = viewOf(hash, guide.chapters.map((c) => c.n))
  const pushed = chapter !== null || page !== null

  useEffect(() => {
    try {
      setS(loadLearn(localStorage.getItem(LEARN_KEY)))
      const c = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (c && typeof c === 'object') setUmrah(reduce(INITIAL, { type: 'load', state: c }))
      setPacked(Object.values(JSON.parse(localStorage.getItem(CHECK_KEY) ?? '{}') ?? {}).filter(Boolean).length)
    } catch { /* private mode */ }
    setReady(true)
    here.current = location.hash; setHash(location.hash)
    const move = () => {
      const kind = motion.current; motion.current = null
      places.current[here.current] = scrollY
      here.current = location.hash
      const show = () => { flushSync(() => { setHash(location.hash); setScrolled(false) }); scrollTo(0, kind === 'push' ? 0 : places.current[location.hash] ?? 0) }
      const start = (document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void> } }).startViewTransition?.bind(document)
      // The phone's own back gesture already animates; only taps inside the app do here.
      if (!kind || !start || matchMedia('(prefers-reduced-motion: reduce)').matches) return show()
      document.documentElement.dataset.nav = kind
      start(show).finished.finally(() => { delete document.documentElement.dataset.nav })
    }
    const scroll = () => setScrolled(scrollY > 44)
    addEventListener('hashchange', move); addEventListener('scroll', scroll, { passive: true })
    return () => { removeEventListener('hashchange', move); removeEventListener('scroll', scroll) }
  }, [])
  useEffect(() => { if (ready) try { localStorage.setItem(LEARN_KEY, JSON.stringify(s)) } catch { /* private mode */ } }, [s, ready])
  useEffect(() => { if (!said) return; const id = setTimeout(() => setSaid(''), 2200); return () => clearTimeout(id) }, [said])

  const set = (p: Partial<LearnState>) => setS((o) => ({ ...o, ...p }))
  const toast = useCallback((m: string) => setSaid(m), [])
  const push = () => { motion.current = 'push' }
  const actions = (r: View): CardActions => ({
    fav: s.fav.includes(r.id), note: s.notes[r.id] ?? '', simple: s.simple, preview: guide.preview, toast,
    onFav: () => { const on = !s.fav.includes(r.id); set({ fav: toggle(s.fav, r.id) }); toast(t(on ? 'guide.app.savedToast' : 'guide.app.unsavedToast')); try { navigator.vibrate?.(12) } catch { /* not supported */ } },
    onNote: (v) => setS((o) => { const notes = { ...o.notes }; if (v.trim()) notes[r.id] = v; else delete notes[r.id]; return { ...o, notes } }),
  })
  const content = { lang: contentLang, dir: contentLang === 'en' ? 'ltr' : 'rtl' } as const
  const cards = (list: View[]) => <div className="ga-cards" {...content}>{list.map((r) => <RecordCard key={r.id} r={r} a={actions(r)} />)}</div>
  const inChapter = (n: number) => guide.records.filter((r) => r.chapter === n)
  const finished = (n: number) => inChapter(n).every((r) => s.read.includes(r.id))
  const chapterOf = (n: number) => guide.chapters.find((c) => c.n === n)
  const found = useMemo(() => (query.trim() ? guide.records.filter((r) => matches(query, textOf(r))) : []), [guide.records, query])
  const duas = useMemo(() => guide.records.filter((r) => r.dua), [guide.records])

  const resume = resumeOf(umrah)
  const laps = resume.kind === 'resume' && (resume.stage === 'tawaf' || resume.stage === 'sai') ? resume.laps : null
  const total = checklist.reduce((n, g) => n + g.items.length, 0)
  const nextUp = guide.chapters.find((c) => c.n !== 10 && !finished(c.n))
  const links = (list: number[]) => list.filter((n) => chapterOf(n)).map((n) => (
    <Row key={n} href={`#c${n}`} onClick={push} title={<span {...content}>{chapterOf(n)!.title}</span>} hint={finished(n) ? t('guide.app.finished') : t('guide.app.parts', { count: chapterOf(n)!.count })} end={finished(n) ? <em className="ok"><Icon name="check" size={20} /></em> : undefined} />
  ))

  let title: ReactNode, body: ReactNode
  if (chapter !== null) {
    const c = chapterOf(chapter)!, i = guide.chapters.indexOf(c), after = guide.chapters[i + 1]
    title = <span {...content}>{c.title}</span>
    body = (
      <>
        {cards(inChapter(chapter))}
        <button type="button" className={`ga-btn${finished(chapter) ? ' done' : ''}`} onClick={() => {
          const ids = inChapter(chapter).map((r) => r.id)
          if (finished(chapter)) set({ read: s.read.filter((x) => !ids.includes(x)) })
          else { set({ read: [...new Set([...s.read, ...ids])] }); try { navigator.vibrate?.(20) } catch { /* not supported */ } }
        }}><Icon name="check" size={22} /> {t(finished(chapter) ? 'guide.app.finished' : 'guide.app.finish')}</button>
        {after && <ul className="ga-list"><Row href={`#c${after.n}`} onClick={push} title={<span {...content}>{after.title}</span>} hint={t('guide.reader.next')} /></ul>}
      </>
    )
  } else if (page === 'saved') {
    title = t('guide.learn.filter.fav')
    const list = guide.records.filter((r) => s.fav.includes(r.id) || s.notes[r.id])
    body = list.length ? cards(list) : <p className="ga-empty">{t('guide.learn.noFav')}</p>
  } else if (page === 'offline') {
    title = t('guide.offline.title'); body = <GuideOffline />
  } else if (tab === 'trip') {
    title = t('guide.app.tab.trip')
    body = (
      <>
        <GuideTrip officePhone={officePhone} />
        <ul className="ga-list"><Row icon="offline" href="#offline" onClick={push} title={t('guide.offline.title')} hint={t('guide.app.offlineHint')} /></ul>
        <PrayerTimes />
        <h2 id="ready">{t('guide.ready.title')}</h2>
        <GuideChecklist groups={checklist} />
        <h2>{t('guide.app.readBefore')}</h2>
        <ul className="ga-list">{links(BEFORE)}</ul>
      </>
    )
  } else if (tab === 'rites') {
    title = t('guide.app.tab.rites')
    const review = s.mode === 'review'
    body = (
      <>
        <label className="ga-search"><Icon name="search" size={20} /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('guide.learn.search')} aria-label={t('guide.learn.search')} /></label>
        {query.trim() ? (
          <><p className="ga-empty" role="status">{found.length ? t('guide.learn.found', { n: found.length }) : t('guide.learn.none')}</p>{cards(found)}</>
        ) : (
          <>
            <div className="ga-seg" role="group" aria-label={t('guide.learn.modes')}>
              <button type="button" aria-pressed={!review} onClick={() => set({ mode: 'learn' })}>{t('guide.learn.mode.learn')}</button>
              <button type="button" aria-pressed={review} onClick={() => set({ mode: 'review' })}>{t('guide.learn.mode.review')}</button>
            </div>
            <ol className={`ga-path${review ? ' review' : ''}`}>
              {UMRAH.filter((n) => chapterOf(n)).map((n, i) => (
                <li key={n} className={finished(n) ? 'ok' : undefined}>
                  <i aria-hidden="true">{finished(n) ? <Icon name="check" size={18} /> : i + 1}</i>
                  {review
                    ? <div {...content}><h2>{chapterOf(n)!.title}</h2><ul>{inChapter(n).filter((r) => r.review).map((r) => <li key={r.id}>{r.review}</li>)}</ul></div>
                    : <a href={`#c${n}`} onClick={push}><span><b {...content}>{chapterOf(n)!.title}</b><small>{finished(n) ? t('guide.app.finished') : t('guide.app.parts', { count: chapterOf(n)!.count })}</small></span><Icon name="next" size={18} /></a>}
                </li>
              ))}
            </ol>
            {!review && <><h2>{t('guide.app.afterUmrah')}</h2><ul className="ga-list">{links(AFTER)}</ul></>}
          </>
        )}
      </>
    )
  } else if (tab === 'duas') {
    title = t('guide.app.tab.duas')
    body = <Duas list={duas} favs={s.fav} actions={actions} content={content} />
  } else if (tab === 'more') {
    title = t('guide.app.tab.more')
    body = (
      <>
        <ul className="ga-list">
          <Row icon="save" href="#saved" onClick={push} title={t('guide.app.savedNotes')} hint={t('guide.app.savedCount', { count: new Set([...s.fav, ...Object.keys(s.notes)]).size })} />
          <Row icon="offline" href="#offline" onClick={push} title={t('guide.offline.title')} hint={t('guide.app.offlineHint')} />
          <Row icon="phone" tone="bad" onClick={() => setHelp(true)} title={t('guide.learn.help')} hint={t('guide.hub.emergencyHint')} />
        </ul>
        <h2>{t('guide.app.care')}</h2>
        <ul className="ga-list">{links(CARE)}</ul>
        <h2>{t('guide.learn.settings')}</h2>
        <div className="ga-set">
          <p className="ga-sample">{t('guide.app.sample')}</p>
          <div className="ga-seg" role="group" aria-label={t('guide.learn.size')}>
            {([0, 1, 2] as const).map((n) => <button key={n} type="button" aria-pressed={s.size === n} onClick={() => set({ size: n })}>{t(`guide.learn.sizes.${n === 0 ? 'normal' : n === 1 ? 'large' : 'larger'}`)}</button>)}
          </div>
          <div className="ga-seg" role="group" aria-label={t('guide.app.theme.label')}>
            {(['auto', 'light', 'dark'] as const).map((v) => <button key={v} type="button" aria-pressed={theme === v} onClick={() => choose(v)}>{t(`guide.app.theme.${v}`)}</button>)}
          </div>
          <label className="ga-switch"><span><b>{t('guide.learn.simple')}</b><small>{t('guide.learn.simpleHint')}</small></span><input type="checkbox" role="switch" checked={s.simple} onChange={(e) => set({ simple: e.target.checked, ...(e.target.checked && s.size === 0 ? { size: 1 as const } : {}) })} /></label>
        </div>
        <ul className="ga-list"><Row icon="duas" href="/guide" title={t('guide.app.oldGuide')} hint={t('guide.app.oldGuideHint')} /></ul>
        <p className="ga-sign">{t('guide.learn.signature')}</p>
      </>
    )
  } else {
    title = t('guide.learn.title')
    body = (
      <>
        <section className="ga-hero">
          {resume.kind === 'resume' && resume.stage === 'sai' ? <SaiLines done={umrah.sai} className="on-dark sai" /> : <TawafRings done={resume.kind === 'done' ? LAPS : umrah.tawaf} className="on-dark" />}
          <h2>{resume.kind === 'start' ? t('guide.app.heroStart') : resume.kind === 'done' ? t('guide.hub.done') : t(`guide.stage.${resume.stage as Exclude<typeof resume.stage, 'start' | 'done'>}`)}</h2>
          <p>{laps !== null ? t('guide.hub.laps', { done: laps, total: LAPS }) : resume.kind === 'done' ? t('guide.hub.doneHint') : t('guide.hub.startHint')}</p>
          <ol aria-label={t('guide.hub.thread')}>{milestones(umrah).map((m) => <li key={m.key} className={m.state}>{t(`guide.milestone.${m.key}`)}</li>)}</ol>
          <Link href="/guide/umrah"><Icon name="play" fill size={20} /> {resume.kind === 'resume' ? t('guide.app.continue') : t('guide.app.begin')}</Link>
        </section>

        <nav className="ga-quick" aria-label={t('guide.learn.quick')}>
          <Link href="/guide/umrah#tawaf"><TawafRings done={umrah.tawaf} /><b>{t('guide.app.countTawaf')}</b><small>{umrah.tawaf}/{LAPS}</small></Link>
          <Link href="/guide/umrah#sai"><SaiLines done={umrah.sai} /><b>{t('guide.app.countSai')}</b><small>{umrah.sai}/{LAPS}</small></Link>
        </nav>

        {nextUp && <><h2>{t('guide.app.keepLearning')}</h2><ul className="ga-list"><Row icon="rites" href={`#c${nextUp.n}`} onClick={push} title={<span {...content}>{nextUp.title}</span>} hint={t('guide.app.parts', { count: nextUp.count })} /></ul></>}
        <h2>{t('guide.app.beforeTravel')}</h2>
        <ul className="ga-list">
          <Row icon="bag" href="#trip" onClick={() => { motion.current = 'tab' }} title={t('guide.hub.ready')} hint={t('guide.ready.progress', { done: Math.min(packed, total), total })} />
          <Row icon="offline" href="#offline" onClick={push} title={t('guide.offline.title')} hint={t('guide.app.offlineHint')} />
        </ul>
        <button type="button" className="ga-help" onClick={() => setHelp(true)}><Icon name="phone" size={22} /> {t('guide.learn.help')}</button>
      </>
    )
  }

  const back = (e: MouseEvent) => {
    motion.current = 'pop'
    // Came from inside the app: go back, so the history does not grow. Opened from a shared link: go to the tab.
    if (Object.keys(places.current).length > 0) { e.preventDefault(); history.back() }
  }

  return (
    <div className={`home guide ga size-${s.size}${s.simple ? ' simple' : ''}${tab === 'home' && !pushed ? ' at-home' : ''}`}>
      <header className={`ga-bar${scrolled ? ' on' : ''}`}>
        {pushed ? <a className="ga-ib" href={`#${tab}`} onClick={back} aria-label={t('guide.app.back')}><Icon name="back" /></a> : <Link className="ga-ib" href="/guide" aria-label={t('guide.reader.back')}><Icon name="close" /></Link>}
        <span aria-hidden="true">{title}</span>
        <button type="button" className="ga-ib" onClick={() => setHelp(true)} aria-label={t('guide.learn.help')}><Icon name="phone" size={22} /></button>
      </header>
      <main className="ga-main" key={hash}>
        <h1>{title}</h1>
        {tab === 'home' && !pushed && <p className="ga-tagline">{t('guide.learn.tagline')}</p>}
        {guide.preview && (pushed || tab === 'home') && <p className="ga-draft" role="note">{t('guide.learn.draft')}</p>}
        {contentLang !== locale && (pushed || tab === 'home') && <p className="ga-draft" role="note">{t('guide.learn.arabicOnly')}</p>}
        {body}
      </main>

      <nav className="ga-tabs" aria-label={t('shell.tabs.label')}>
        {TABS.map((k) => <a key={k} href={`#${k}`} aria-current={tab === k ? 'page' : undefined} onClick={() => { motion.current = 'tab' }}><i><Icon name={k as IconName} /></i><span>{t(`guide.app.tab.${k}`)}</span></a>)}
      </nav>
      <p className={`ga-toast${said ? ' on' : ''}`} role="status">{said}</p>

      <Sheet open={help} onClose={() => setHelp(false)} title={t('guide.learn.help')}>
        <ul className="ga-list calls">
          {officePhone && <Row icon="phone" href={`tel:+${officePhone}`} title={t('guide.numbers.office')} hint={<bdi dir="ltr">+{officePhone}</bdi>} />}
          {numbers.map((n) => <Row key={n.id} icon="phone" tone="bad" href={`tel:${n.number}`} title={n.label} hint={<bdi dir="ltr">{n.number}</bdi>} />)}
        </ul>
      </Sheet>
    </div>
  )
}
