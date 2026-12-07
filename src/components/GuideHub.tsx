'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { INITIAL, LAPS, STORAGE_KEY, milestones, reduce, resumeOf, type CompanionState } from '@/lib/companion'

const CHECK_KEY = 'siraj-guide-checklist'
const STAGE_NAME: Record<string, string> = {
  ihram: 'الإحرام', talbiyah: 'التلبية', tawaf: 'الطواف', rakatain: 'ركعتي الطواف', zamzam: 'زمزم', sai: 'السعي', halq: 'الحلق أو التقصير',
}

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
          <b>{r.kind === 'start' ? 'ابدأ رفيق العمرة' : r.kind === 'done' ? 'تقبّل الله منك' : `تابِع ${STAGE_NAME[r.stage]}`}</b>
          <small>{r.kind === 'start'
            ? 'يعدّ أشواطك ويذكّرك بالذكر في موضعه'
            : r.kind === 'done' ? 'أتممت عمرتك. افتحه لتبدأ عمرة جديدة'
            : r.stage === 'tawaf' || r.stage === 'sai' ? `أتممت ${r.laps} من ${LAPS} أشواط` : 'من حيث توقفت'}</small>
        </span>
      </Link>

      <section className="g-thread" aria-label="عمرتك خطوة خطوة">
        <h2>عمرتك خطوة خطوة</h2>
        <ol>
          {milestones(s).map((m) => <li key={m.label} className={m.state}><i aria-hidden="true" /><span>{m.label}</span></li>)}
        </ol>
      </section>

      <nav className="g-tiles" aria-label="أقسام الدليل">
        <Link href="/guide/duas"><i><Glyph d={ICON.book} /></i><b>الأذكار</b><small>بخط كبير وبمصادرها</small></Link>
        <a href="#ready"><i><Glyph d={ICON.bag} /></i><b>التجهيز</b><small>{ticked ? `جهّزت ${Math.min(ticked, checklistTotal)} من ${checklistTotal}` : `${checklistTotal} شيئًا تحتاجها`}</small></a>
        <a href="#madinah"><i><Glyph d={ICON.dome} /></i><b>الروضة الشريفة</b><small>احجز موعدك من نسك</small></a>
        <a href="#numbers" className="warn"><i><Glyph d={ICON.phone} /></i><b>الطوارئ</b><small>الحملة والإسعاف</small></a>
      </nav>
    </div>
  )
}
