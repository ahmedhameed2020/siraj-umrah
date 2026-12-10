'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { DuaArabic, DuaGloss } from '@/components/GuideText'
import { useT } from '@/i18n/client'
import type { Dua } from '@/lib/guide'

const SIZE_KEY = 'siraj-dua-size'
const SIZES = [20, 24, 28, 32, 36]

/**
 * One dua per screen in large type: step through them with buttons or a swipe; the text size is remembered.
 * The Arabic words stay Arabic in every language; English and Urdu add the transliteration and meaning under them.
 */
export function DuaReader({ duas }: { duas: Dua[] }) {
  const { t, locale, dir } = useT()
  const [i, setI] = useState(0)
  const [size, setSize] = useState(1)
  const touch = useRef<number | null>(null)

  useEffect(() => {
    try { const v = Number(localStorage.getItem(SIZE_KEY)); if (v >= 0 && v < SIZES.length) setSize(v) } catch {}
  }, [])
  const resize = (by: number) => setSize((v) => {
    const n = Math.min(SIZES.length - 1, Math.max(0, v + by))
    try { localStorage.setItem(SIZE_KEY, String(n)) } catch {}
    return n
  })
  const go = (by: number) => setI((v) => (v + by + duas.length) % duas.length)
  const d = duas[i]

  return (
    <div className="home reader">
      <header className="r-top">
        <Link className="c-back" href="/guide" aria-label={t('guide.reader.back')}><span className="ui-mirror" aria-hidden="true">→</span></Link>
        <h1>{t('guide.reader.title')}</h1>
        <div className="r-size">
          <button type="button" onClick={() => resize(-1)} disabled={size === 0} aria-label={t('guide.reader.smaller')}>{t('guide.reader.smallerGlyph')}</button>
          <button type="button" onClick={() => resize(1)} disabled={size === SIZES.length - 1} aria-label={t('guide.reader.larger')}>{t('guide.reader.largerGlyph')}</button>
        </div>
      </header>
      {locale !== 'ar' && <p className="g-review r-review">{t('guide.review')}</p>}

      <main
        className="r-card"
        key={d.key}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
        onTouchEnd={(e) => {
          if (touch.current == null) return
          const dx = e.changedTouches[0].clientX - touch.current
          touch.current = null
          // A swipe toward the reading direction's start goes on: right-to-left pages swipe right, left-to-right pages swipe left.
          if (Math.abs(dx) > 50) go((dx > 0) === (dir === 'rtl') ? 1 : -1)
        }}
      >
        <span className="r-when">{d.when}</span>
        <DuaArabic text={d.text} style={{ fontSize: SIZES[size] }} />
        <DuaGloss dua={d} labels={{ translit: t('guide.duas.translit'), meaning: t('guide.duas.meaning') }} className="g-gloss r-gloss" />
        <small>{d.source}</small>
      </main>

      <div className="r-dots" aria-hidden="true">{duas.map((x, k) => <i key={x.key} className={k === i ? 'on' : undefined} />)}</div>
      <p className="r-count" aria-live="polite">{t('guide.reader.count', { n: i + 1, total: duas.length })}</p>

      <div className="r-nav">
        <button type="button" className="c-ghost" onClick={() => go(-1)}>{t('guide.reader.prev')}</button>
        <button type="button" className="c-go" onClick={() => go(1)}>{t('guide.reader.next')}</button>
      </div>
    </div>
  )
}
