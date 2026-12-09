'use client'

import { useEffect, useState } from 'react'

/** Filters a server-drawn list by name as you type: rows carry data-search; groups hide when empty. */
export function ListSearch({ target, placeholder = 'ابحث بالاسم أو رقم الحجز' }: { target: string; placeholder?: string }) {
  const [q, setQ] = useState('')
  useEffect(() => {
    const root = document.querySelector(target)
    if (!root) return
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    root.querySelectorAll<HTMLElement>('[data-search]').forEach((el) => {
      const text = (el.dataset.search ?? '').toLowerCase()
      el.hidden = words.length > 0 && !words.every((w) => text.includes(w))
    })
    root.querySelectorAll<HTMLElement>('[data-group]').forEach((g) => { g.hidden = !g.querySelector('[data-search]:not([hidden])') })
  }, [q, target])
  return (
    <label className="list-search">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" /></svg>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  )
}
