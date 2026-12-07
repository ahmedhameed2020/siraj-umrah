'use client'

import Link from 'next/link'
import { useEffect, useReducer, useRef, useState } from 'react'
import { INITIAL, LAPS, STAGES, reduce, saiLeg, type CompanionState } from '@/lib/companion'
import type { COMPANION, Dua, Quran } from '@/lib/guide'

const KEY = 'siraj-umrah-companion'
const AR = (n: number) => n.toLocaleString('ar-EG')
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
  let action: React.ReactNode = <button type="button" className="c-go" onClick={next}>{(t[stage] as { action: string }).action}</button>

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
      body = (
        <>
          <Ring done={s.tawaf} key={`r${pulse}`} />
          <p className="c-lap" aria-live="polite">{finished ? 'أتممت سبعة أشواط' : `الشوط ${ORDINAL[s.tawaf]}`}</p>
          {!finished && (
            <>
              <div className="c-cue"><b>عند الحجر الأسود</b><p>{t.tawaf.atStone}</p></div>
              {s.tawaf < 3 && <div className="c-cue soft"><p>{t.tawaf.menFirst}</p></div>}
              <div className="c-cue"><b>{t.tawaf.betweenCorners}</b><Ayah q={quran.rabbana} /></div>
              <p className="c-small">{t.tawaf.free} {t.tawaf.idtiba}</p>
            </>
          )}
        </>
      )
      action = finished
        ? <button type="button" className="c-go" onClick={next}>{t.tawaf.action}</button>
        : <button type="button" className="c-go c-count" onClick={lap}>{t.tawaf.lap} {ORDINAL[s.tawaf]}</button>
      break
    case 'sai':
      body = (
        <>
          <Ring done={s.sai} key={`r${pulse}`} />
          <p className="c-lap" aria-live="polite">{finished ? 'أتممت سبعة أشواط، وانتهيت عند المروة' : <>الشوط {ORDINAL[s.sai]}: من <b>{leg.from}</b> إلى <b>{leg.to}</b></>}</p>
          {!finished && (
            <>
              {s.sai === 0 && <div className="c-cue"><b>قبل أن تبدأ</b><p>{t.sai.first}</p><Ayah q={quran[t.sai.quran]} /><Say d={duas['safa-start']} /></div>}
              <div className="c-cue"><b>على {leg.from}</b><p>{t.sai.onHill}</p><Say d={duas[t.sai.say]} /></div>
              <p className="c-small">{t.sai.green}</p>
            </>
          )}
        </>
      )
      action = finished
        ? <button type="button" className="c-go" onClick={next}>{t.sai.action}</button>
        : <button type="button" className="c-go c-count" onClick={lap}>{t.sai.lap} {leg.to}</button>
      break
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
    <div className="home companion" ref={top}>
      <header className="c-top">
        {s.stage > 0 && stage !== 'done'
          ? <button type="button" className="c-back" onClick={() => dispatch({ type: 'back' })} aria-label="الخطوة السابقة">→</button>
          : <Link className="c-back" href="/guide" aria-label="رجوع إلى الدليل">→</Link>}
        <ol className="c-dots" aria-label={`الخطوة ${AR(s.stage)} من ${AR(STAGES.length - 2)}`}>
          {STAGES.slice(1, -1).map((st, i) => <li key={st} className={i + 1 < s.stage ? 'c-past' : i + 1 === s.stage ? 'c-now' : undefined} />)}
        </ol>
        <Link className="c-guide" href="/guide">الدليل</Link>
      </header>

      <main className="c-main" key={stage}>
        <h1>{title}</h1>
        {body}
      </main>

      <footer className="c-bar">
        {action}
        {(stage === 'tawaf' || stage === 'sai') && counted > 0 && (
          <button type="button" className="c-undo" onClick={() => { dispatch({ type: 'undo' }); buzz(15) }}>تراجع عن آخر شوط</button>
        )}
      </footer>
    </div>
  )
}
