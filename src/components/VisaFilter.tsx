'use client'
import { useEffect, useState } from 'react'

/** Narrows the visa centre's list in place, by name, booking or reference, and by batch. Nothing is fetched. */
export function VisaFilter({ batches }: { batches: string[] }) {
  const [q, setQ] = useState('')
  const [batch, setBatch] = useState('')
  useEffect(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    document.querySelectorAll<HTMLElement>('#visa-rows [data-row]').forEach((li) => {
      const hay = (li.dataset.q ?? '').toLowerCase()
      li.hidden = !words.every((w) => hay.includes(w)) || (!!batch && li.dataset.batch !== batch)
    })
  }, [q, batch])
  return (
    <div className="visa-filter">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو رقم الحجز أو المرجع" aria-label="بحث في القائمة" />
      {batches.length > 1 && (
        <label>الدفعة
          <select value={batch} onChange={(e) => setBatch(e.target.value)}>
            <option value="">كل الدفعات</option>
            {batches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}
