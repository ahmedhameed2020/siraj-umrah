'use client'

import Link from 'next/link'
import { useEffect, useReducer, useRef, useState } from 'react'
import { INITIAL, LAPS, STAGES, STORAGE_KEY, reduce, saiLeg, type CompanionState } from '@/lib/companion'
import type { COMPANION, Dua, Quran } from '@/lib/guide'

const KEY = STORAGE_KEY
const AR = (n: number) => String(n)
const ORDINAL = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع']

type Props = { text: typeof COMPANION; duas: Record<string, Dua>; quran: Record<string, Quran> }

function Say({ d }: { d: Dua }) {
  return <div className="c-say"><p>{d.text}</p><small>{d.source}</small></div>
}

function Ayah({ q }: { q: Quran }) {
  return <figure className="c-ayah"><blockquote>﴿{q.text}﴾</blockquote><figcaption>[{q.ref}]</figcaption></figure>
}

function Ring({ done }: { done: number }) {
  const r = 86
  const c = 2 * Math.PI * r
  return (
    <div className="c-ring" role="img" aria-label={`${AR(done)} من ${AR(LAPS)} أشواط`}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={r} className="track" />
        <circle cx="100" cy="100" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - done / LAPS)} />
        {Array.from({ length: LAPS }, (_, i) => {
          const a = (i / LAPS) * 2 * Math.PI - Math.PI / 2
          return <circle key={i} cx={100 + r * Math.cos(a)} cy={100 + r * Math.sin(a)} r="5" className={i < done ? 'dot on' : 'dot'} />
        })}
      </svg>
      <div>{done === 0 ? <b className="c-zero">ابدأ</b> : <b>{AR(done)}</b>}<span>{done === 0 ? `${AR(LAPS)} أشواط` : `من ${AR(LAPS)}`}</span></div>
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
  const toMarwa = lap % 2 === 1
  return (
    <div className={`c-track${toMarwa ? '' : ' c-rev'}`} role="img" aria-label={toMarwa ? 'من الصفا إلى المروة' : 'من المروة إلى الصفا'}>
      <span className="end">الصفا</span>
      <span className="line"><i className="green" /><i className="arrow" /></span>
      <span className="end">المروة</span>
    </div>
  )
}

export function UmrahCompanion({ text, duas, quran }: Props) {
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
          {stage === 'rakatain' && <Ayah q={quran[t.rakatain.quran]} />}
          <ul className="c-notes">{t[stage].notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </>
      )
      break
    case 'talbiyah':
      body = <><Say d={duas[t.talbiyah.say]} /><ul className="c-notes">{t.talbiyah.notes.map((n) => <li key={n}>{n}</li>)}</ul><Say d={duas[t.talbiyah.say2]} /></>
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
              ? (isTawaf ? 'أتممت سبعة أشواط' : 'أتممت سبعة أشواط، وانتهيت عند المروة')
              : isTawaf ? `الشوط ${ORDINAL[counted]}` : <>الشوط {ORDINAL[counted]}: من <b>{leg.from}</b> إلى <b>{leg.to}</b></>}
          </p>
          {!isTawaf && !finished && <SaiTrack lap={counted + 1} />}
          {!finished && (
            <button type="button" className="c-tap" onClick={lap}>
              <b>{isTawaf ? `${t.tawaf.lap} ${ORDINAL[counted]}` : `${t.sai.lap} ${leg.to}`}</b>
              <span>{isTawaf ? 'اضغط في أي مكان هنا عند الحجر الأسود' : `اضغط هنا حين تصل إلى ${leg.to}`}</span>
            </button>
          )}
          {counted > 0 && !finished && <button type="button" className="c-undo" onClick={() => { dispatch({ type: 'undo' }); buzz(15) }}>تراجع عن آخر شوط</button>}
          {!finished && isTawaf && (
            <>
              <div className="c-cue"><b>عند الحجر الأسود</b><p>{t.tawaf.atStone}</p></div>
              {counted < 3 && <div className="c-cue soft"><p>{t.tawaf.menFirst}</p></div>}
              <div className="c-cue"><b>{t.tawaf.betweenCorners}</b><Ayah q={quran.rabbana} /></div>
              <p className="c-small">{t.tawaf.free} {t.tawaf.idtiba}</p>
            </>
          )}
          {!finished && !isTawaf && (
            <>
              {counted === 0 && <div className="c-cue"><b>قبل أن تبدأ</b><p>{t.sai.first}</p><Ayah q={quran[t.sai.quran]} /><Say d={duas['safa-start']} /></div>}
              <div className="c-cue"><b>على {leg.from}</b><p>{t.sai.onHill}</p><Say d={duas[t.sai.say]} /></div>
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
          <Say d={duas.exit} />
          <Link className="c-link" href="/guide#madinah">إن كانت رحلتك تشمل المدينة: زيارة المسجد النبوي والروضة</Link>
        </>
      )
      action = confirmReset
        ? <button type="button" className="c-go" onClick={() => { dispatch({ type: 'reset' }); setConfirmReset(false) }}>نعم، ابدأ من جديد</button>
        : <button type="button" className="c-ghost" onClick={() => setConfirmReset(true)}>{t.done.action}</button>
      break
  }

  const title = (t[stage] as { title: string }).title

  return (
    <div className={`home companion${(stage === 'tawaf' || stage === 'sai') ? ' night' : ''}`} ref={top}>
      <header className="c-top">
        {s.stage > 0 && stage !== 'done'
          ? <button type="button" className="c-back" onClick={() => dispatch({ type: 'back' })} aria-label="الخطوة السابقة"><span className="ui-mirror" aria-hidden="true">→</span></button>
          : <Link className="c-back" href="/guide" aria-label="رجوع إلى الدليل"><span className="ui-mirror" aria-hidden="true">→</span></Link>}
        <ol className="c-dots" aria-label={`الخطوة ${AR(s.stage)} من ${AR(STAGES.length - 2)}`}>
          {STAGES.slice(1, -1).map((st, i) => <li key={st} className={i + 1 < s.stage ? 'c-past' : i + 1 === s.stage ? 'c-now' : undefined} />)}
        </ol>
        <Link className="c-guide" href="/guide">الدليل</Link>
      </header>

      <main className="c-main" key={stage}>
        <h1>{title}</h1>
        {body}
      </main>

      {action && <footer className="c-bar">{action}</footer>}
    </div>
  )
}
