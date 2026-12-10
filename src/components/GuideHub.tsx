'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n/client'
import { INITIAL, LAPS, STORAGE_KEY, milestones, reduce, resumeOf, type CompanionState } from '@/lib/companion'

/** The same storage key as GuideChecklist: ticks saved on the phone (never rename). */
const CHECK_KEY = 'siraj-guide-checklist'

const ICON = {
  book: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
  dome: 'M4 20V10l8-6 8 6v10M9 20v-6h6v6',
  phone: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 6a2 2 0 0 1 2-2',
}

function Glyph({ d }: { d: string }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
}

/** Top of /guide: pick up the Umrah where you stopped, see the four milestones, and jump to a section. */
export function GuideHub({ checklistTotal }: { checklistTotal: number }) {
  const { t } = useT()
  const [s, setS] = useState<CompanionState>(INITIAL)
  const [ticked, setTicked] = useState(0)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (saved && typeof saved === 'object') setS(reduce(INITIAL, { type: 'load', state: saved }))
      const checks = JSON.parse(localStorage.getItem(CHECK_KEY) ?? '{}')
      if (checks && typeof checks === 'object') setTicked(Object.values(checks).filter(Boolean).length)
    } catch {}
  }, [])

  const r = resumeOf(s)
  const ring = r.kind === 'resume' && (r.stage === 'tawaf' || r.stage === 'sai') ? r.laps / LAPS : r.kind === 'done' ? 1 : 0
  const c = 2 * Math.PI * 24

  return (
    <div className="g-hub">
      <Link className="g-resume" href="/guide/umrah">
        <svg width="58" height="58" viewBox="0 0 58 58" aria-hidden="true">
          <circle cx="29" cy="29" r="24" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="6" />
          <circle cx="29" cy="29" r="24" fill="none" stroke="#E2CF9A" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - ring)} transform="rotate(-90 29 29)" />
          {r.kind === 'resume' && (r.stage === 'tawaf' || r.stage === 'sai')
            ? <text x="29" y="35" textAnchor="middle" fill="#fff" fontSize="18" fontWeight="700">{r.laps}</text>
            : <path d={r.kind === 'done' ? 'M20 29l6 6 12-12' : 'M25 20l12 9-12 9z'} fill={r.kind === 'done' ? 'none' : '#fff'} stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
        <span>
          <b>{r.kind === 'start' ? t('guide.hub.start') : r.kind === 'done' ? t('guide.hub.done') : t('guide.hub.resume', { stage: t(`guide.stage.${r.stage as Exclude<typeof r.stage, 'start' | 'done'>}`) })}</b>
          <small>{r.kind === 'start'
            ? t('guide.hub.startHint')
            : r.kind === 'done' ? t('guide.hub.doneHint')
            : r.stage === 'tawaf' || r.stage === 'sai' ? t('guide.hub.laps', { done: r.laps, total: LAPS }) : t('guide.hub.whereStopped')}</small>
        </span>
      </Link>

      <section className="g-thread" aria-label={t('guide.hub.thread')}>
        <h2>{t('guide.hub.thread')}</h2>
        <ol>
          {milestones(s).map((m) => <li key={m.key} className={m.state}><i aria-hidden="true" /><span>{t(`guide.milestone.${m.key}`)}</span></li>)}
        </ol>
      </section>

      <nav className="g-tiles" aria-label={t('guide.nav.label')}>
        <Link href="/guide/duas"><i><Glyph d={ICON.book} /></i><b>{t('guide.hub.duas')}</b><small>{t('guide.hub.duasHint')}</small></Link>
        <a href="#ready"><i><Glyph d={ICON.bag} /></i><b>{t('guide.hub.ready')}</b><small>{ticked ? t('guide.hub.readyProgress', { done: Math.min(ticked, checklistTotal), total: checklistTotal }) : t('guide.hub.readyTotal', { count: checklistTotal })}</small></a>
        <a href="#madinah"><i><Glyph d={ICON.dome} /></i><b>{t('guide.hub.rawdah')}</b><small>{t('guide.hub.rawdahHint')}</small></a>
        <a href="#numbers" className="warn"><i><Glyph d={ICON.phone} /></i><b>{t('guide.hub.emergency')}</b><small>{t('guide.hub.emergencyHint')}</small></a>
      </nav>
    </div>
  )
}
