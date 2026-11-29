'use client'

import { useState } from 'react'

export function CopyButton({ value, label = 'نسخ' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 1800)
    } catch { /* clipboard blocked: the value stays selectable on the page */ }
  }
  return <button type="button" className="copy" onClick={copy} aria-live="polite">{done ? 'تم النسخ ✓' : label}</button>
}
