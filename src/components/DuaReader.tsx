'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import type { Dua } from '@/lib/guide'

const SIZE_KEY = 'siraj-dua-size'
const SIZES = [20, 24, 28, 32, 36]

/** One dua per screen in large type: step through them with buttons or a swipe; the text size is remembered. */
export function DuaReader({ duas }: { duas: Dua[] }) {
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
        <Link className="c-back" href="/guide" aria-label="رجوع إلى الدليل"><span className="ui-mirror" aria-hidden="true">→</span></Link>
        <h1>الأذكار</h1>
        <div className="r-size">
          <button type="button" onClick={() => resize(-1)} disabled={size === 0} aria-label="تصغير الخط">أ−</button>
          <button type="button" onClick={() => resize(1)} disabled={size === SIZES.length - 1} aria-label="تكبير الخط">أ+</button>
        </div>
      </header>

      <main
        className="r-card"
        key={d.key}
        onTouchStart={(e) => { touch.current = e.touches[0].clientX }}
        onTouchEnd={(e) => {
          if (touch.current == null) return
          const dx = e.changedTouches[0].clientX - touch.current
          touch.current = null
          if (Math.abs(dx) > 50) go(dx > 0 ? 1 : -1)
        }}
      >
        <span className="r-when">{d.when}</span>
        <p style={{ fontSize: SIZES[size] }} aria-live="polite">{d.text}</p>
        <small>{d.source}</small>
      </main>

      <div className="r-dots" aria-hidden="true">{duas.map((x, k) => <i key={x.key} className={k === i ? 'on' : undefined} />)}</div>
      <p className="r-count">{i + 1} من {duas.length}</p>

      <div className="r-nav">
        <button type="button" className="c-ghost" onClick={() => go(-1)}>السابق</button>
        <button type="button" className="c-go" onClick={() => go(1)}>التالي</button>
      </div>
    </div>
  )
}
