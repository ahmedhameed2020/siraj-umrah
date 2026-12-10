'use client'

import Link from 'next/link'
import { useEffect, useReducer, useRef, useState } from 'react'
import { DuaArabic, DuaGloss, QuranAyah, rich } from '@/components/GuideText'
import { useT } from '@/i18n/client'
import { COMPANION_REFS, INITIAL, LAPS, STAGES, STORAGE_KEY, reduce, saiLeg, type CompanionState } from '@/lib/companion'
import type { CompanionText, Dua, Quran } from '@/lib/guide'
import type { TFunction } from '@/i18n/t'

/** Progress is saved on the phone under this key in every language: never rename it. */
const KEY = STORAGE_KEY
/** Ordinal of lap n (1-based) in the page's language: «الأول» / «first» / «پہلا». */
const ord = (t: TFunction, n: number) => t(`guide.companion.ord.n${Math.min(LAPS, Math.max(1, n)) as 1 | 2 | 3 | 4 | 5 | 6 | 7}`)

type Props = { text: CompanionText; duas: Record<string, Dua>; quran: Record<string, Quran> }

/** A dua: its Arabic words (always Arabic), then for en/ur how it sounds and what it means, then its source. */
function Say({ d }: { d: Dua }) {
  const { t } = useT()
  return (
    <div className="c-say">
      <DuaArabic text={d.text} />
      <DuaGloss dua={d} labels={{ translit: t('guide.duas.translit'), meaning: t('guide.duas.meaning') }} className="g-gloss c-gloss" />
      <small>{d.source}</small>
    </div>
  )
}

/** Quran in Arabic (Tanzil Uthmani) in every language; the reference follows the page's language. */
function Ayah({ q }: { q: Quran }) {
  return <QuranAyah q={q} className="c-ayah" />
}

/** The lap ring: drawn clockwise from the top; RTL pages mirror it (counter-clockwise, as the Tawaf goes) in guide.css. */
function Ring({ done }: { done: number }) {
  const { t } = useT()
  const r = 86
  const c = 2 * Math.PI * r
  return (
    <div className="c-ring" role="img" aria-label={t('guide.companion.ringLabel', { done, total: LAPS })}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={r} className="track" />
        <circle cx="100" cy="100" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - done / LAPS)} />
        {Array.from({ length: LAPS }, (_, i) => {
          const a = (i / LAPS) * 2 * Math.PI - Math.PI / 2
          return <circle key={i} cx={100 + r * Math.cos(a)} cy={100 + r * Math.sin(a)} r="5" className={i < done ? 'dot on' : 'dot'} />
        })}
      </svg>
      <div>{done === 0 ? <b className="c-zero">{t('guide.companion.ringStart')}</b> : <b>{done}</b>}<span>{done === 0 ? t('guide.companion.ringLaps', { total: LAPS }) : t('guide.companion.ringOf', { total: LAPS })}</span></div>
    </div>
  )
}

function Chips({ done }: { done: number }) {
  return (
    <ol className="c-chips" aria-hidden="true">
      {Array.from({ length: LAPS }, (_, i) => <li key={i} className={i < done ? 'on' : i === done ? 'now' : undefined}>{i + 1}</li>)}
    </ol>
  )
}

/** Safa on one end, Marwa on the other, the green-lit stretch between, and an arrow for this lap's way. */
function SaiTrack({ lap }: { lap: number }) {
  const { t } = useT()
  const toMarwa = lap % 2 === 1
  const leg = saiLeg(lap)
  return (
    <div className={`c-track${toMarwa ? '' : ' c-rev'}`} role="img" aria-label={t('guide.companion.track', { from: t(`guide.companion.${leg.from}`), to: t(`guide.companion.${leg.to}`) })}>
      <span className="end">{t('guide.companion.safa')}</span>
      <span className="line"><i className="green" /><i className="arrow" /></span>
      <span className="end">{t('guide.companion.marwa')}</span>
    </div>
  )
}

export function UmrahCompanion({ text, duas, quran }: Props) {
  const { t: tr, locale } = useT()
  const [s, dispatch] = useReducer(reduce, INITIAL)
  const [ready, setReady] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [pulse, setPulse] = useState(0)
  const top = useRef<HTMLDivElement>(null)
  const stage = STAGES[s.stage]

  // Restore saved progress once, then save every change.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      if (saved && typeof saved === 'object') dispatch({ type: 'load', state: saved })
    } catch {}
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch {}
  }, [s, ready])

  // Keep the screen on while counting laps.
  useEffect(() => {
    if (stage !== 'tawaf' && stage !== 'sai') return
    let lock: { release: () => Promise<void> } | null = null
    const ask = async () => {
      try { lock = await (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<typeof lock> } }).wakeLock?.request('screen') ?? null } catch {}
    }
    ask()
    const again = () => { if (document.visibilityState === 'visible') ask() }
    document.addEventListener('visibilitychange', again)
    return () => { document.removeEventListener('visibilitychange', again); lock?.release().catch(() => {}) }
  }, [stage])

  // Each new stage starts at the top.
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }) }, [s.stage])

  const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms) } catch {} }
  const lap = () => { dispatch({ type: 'lap' }); setPulse((p) => p + 1); buzz(stage === 'tawaf' && s.tawaf === LAPS - 1 || stage === 'sai' && s.sai === LAPS - 1 ? [40, 60, 40] : 35) }
  const next = () => { dispatch({ type: 'next' }); buzz(20) }

  const t = text
  const counted = stage === 'tawaf' ? s.tawaf : stage === 'sai' ? s.sai : 0
  const finished = counted >= LAPS
  const leg = saiLeg(s.sai + 1)
  const from = tr(`guide.companion.${leg.from}`)
  const to = tr(`guide.companion.${leg.to}`)
  const nth = ord(tr, counted + 1)

  let body: React.ReactNode
  let action: React.ReactNode | null = <button type="button" className="c-go" onClick={next}>{(t[stage] as { action: string }).action}</button>

  switch (stage) {
    case 'start':
      body = <><p className="c-lead">{t.start.lead}</p><ul className="c-notes">{t.start.notes.map((n) => <li key={n}>{n}</li>)}</ul></>
      break
    case 'ihram':
    case 'rakatain':
    case 'zamzam':
    case 'halq':
      body = (
        <>
          {stage === 'rakatain' && <Ayah q={quran[COMPANION_REFS.rakatain.quran]} />}
          <ul className="c-notes">{t[stage].notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )
      break
    case 'talbiyah':
      body = <><Say d={duas[COMPANION_REFS.talbiyah.say]} /><ul className="c-notes">{t.talbiyah.notes.map((n) => <li key={n}>{n}</li>)}</ul><Say d={duas[COMPANION_REFS.talbiyah.say2]} /></>
      break
    case 'tawaf':
    case 'sai': {
      const isTawaf = stage === 'tawaf'
      body = (
        <>
          <Ring done={counted} key={`r${pulse}`} />
          <Chips done={counted} />
          <p className="c-lap" aria-live="polite">
            {finished
              ? (isTawaf ? tr('guide.companion.finishedTawaf') : tr('guide.companion.finishedSai'))
              : isTawaf ? tr('guide.companion.lap', { ord: nth }) : rich(tr('guide.companion.saiLap', { ord: nth }), { from: <b>{from}</b>, to: <b>{to}</b> })}
          </p>
          {!isTawaf && !finished && <SaiTrack lap={counted + 1} />}
          {!finished && (
            <button type="button" className="c-tap" onClick={lap}>
              <b>{isTawaf ? tr('guide.companion.tapTawaf', { ord: nth }) : tr('guide.companion.tapSai', { place: to })}</b>
              <span>{isTawaf ? tr('guide.companion.tapTawafHint') : tr('guide.companion.tapSaiHint', { place: to })}</span>
            </button>
          )}
          {counted > 0 && !finished && <button type="button" className="c-undo" onClick={() => { dispatch({ type: 'undo' }); buzz(15) }}>{tr('guide.companion.undo')}</button>}
          {!finished && isTawaf && (
            <>
              <div className="c-cue"><b>{tr('guide.companion.atStone')}</b><p>{t.tawaf.atStone}</p></div>
              {counted < 3 && <div className="c-cue soft"><p>{t.tawaf.menFirst}</p></div>}
              <div className="c-cue"><b>{t.tawaf.betweenCorners}</b><Ayah q={quran[COMPANION_REFS.tawaf.betweenCorners]} /></div>
              <p className="c-small">{t.tawaf.free} {t.tawaf.idtiba}</p>
            </>
          )}
          {!finished && !isTawaf && (
            <>
              {counted === 0 && <div className="c-cue"><b>{tr('guide.companion.beforeStart')}</b><p>{t.sai.first}</p><Ayah q={quran[COMPANION_REFS.sai.quran]} /><Say d={duas[COMPANION_REFS.sai.first]} /></div>}
              <div className="c-cue"><b>{tr('guide.companion.onHill', { place: from })}</b><p>{t.sai.onHill}</p><Say d={duas[COMPANION_REFS.sai.say]} /></div>
              <p className="c-small">{t.sai.green}</p>
            </>
          )}
        </>
      )
      action = finished ? <button type="button" className="c-go" onClick={next}>{isTawaf ? t.tawaf.action : t.sai.action}</button> : null
      break
    }
    case 'done':
      body = (
        <>
          <p className="c-lead">{t.done.lead}</p>
          <Say d={duas[COMPANION_REFS.done.say]} />
          <Link className="c-link" href="/guide#madinah">{tr('guide.companion.madinahLink')}</Link>
        </>
      )
      action = confirmReset
        ? <button type="button" className="c-go" onClick={() => { dispatch({ type: 'reset' }); setConfirmReset(false) }}>{tr('guide.companion.resetConfirm')}</button>
        : <button type="button" className="c-ghost" onClick={() => setConfirmReset(true)}>{t.done.action}</button>
      break
  }

  const title = (t[stage] as { title: string }).title

  return (
    <div className={`home companion${(stage === 'tawaf' || stage === 'sai') ? ' night' : ''}`} ref={top}>
      <header className="c-top">
        {s.stage > 0 && stage !== 'done'
          ? <button type="button" className="c-back" onClick={() => dispatch({ type: 'back' })} aria-label={tr('guide.companion.prev')}><span className="ui-mirror" aria-hidden="true">→</span></button>
          : <Link className="c-back" href="/guide" aria-label={tr('guide.companion.back')}><span className="ui-mirror" aria-hidden="true">→</span></Link>}
        <ol className="c-dots" aria-label={tr('guide.companion.step', { n: s.stage, total: STAGES.length - 2 })}>
          {STAGES.slice(1, -1).map((st, i) => <li key={st} className={i + 1 < s.stage ? 'c-past' : i + 1 === s.stage ? 'c-now' : undefined} />)}
        </ol>
        <Link className="c-guide" href="/guide">{tr('guide.companion.guide')}</Link>
      </header>
      {locale !== 'ar' && <p className="g-review c-review">{tr('guide.review')}</p>}

      <main className="c-main" key={stage}>
        <h1>{title}</h1>
        {body}
      </main>

      {action && <footer className="c-bar">{action}</footer>}
    </div>
  )
}
