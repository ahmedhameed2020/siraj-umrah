'use client'

import { useEffect, useState } from 'react'
import type { ChecklistGroup } from '@/lib/guide'

const KEY = 'siraj-guide-checklist'

/** Packing list whose ticks stay on this phone (browser storage), so the pilgrim can come back to it. */
export function GuideChecklist({ groups }: { groups: ChecklistGroup[] }) {
  const [done, setDone] = useState<Record<string, boolean>>({})

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      if (saved && typeof saved === 'object') setDone(saved)
    } catch {}
  }, [])

  const toggle = (id: string) =>
    setDone((d) => {
      const next = { ...d, [id]: !d[id] }
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
      return next
    })

  const total = groups.reduce((n, g) => n + g.items.length, 0)
  const ticked = groups.reduce((n, g) => n + g.items.filter((i) => done[i.id]).length, 0)

  return (
    <div className="g-check">
      <p className="g-count" aria-live="polite">{ticked === total ? 'اكتملت القائمة، رحلة موفّقة بإذن الله' : `جهّزت ${ticked.toLocaleString('ar-EG')} من ${total.toLocaleString('ar-EG')}`}</p>
      {groups.map((g) => (
        <fieldset key={g.title}>
          <legend>{g.title}</legend>
          {g.items.map((i) => (
            <label key={i.id} className={done[i.id] ? 'on' : undefined}>
              <input type="checkbox" checked={!!done[i.id]} onChange={() => toggle(i.id)} />
              <span>{i.label}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  )
}
