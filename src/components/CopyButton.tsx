'use client'

import { useState } from 'react'
import { useT } from '@/i18n/client'
import { arText } from '@/i18n/arFallback'

/** Copies a value. Worded in the page's language; the staff panel (no dictionaries loaded) gets Arabic. */
export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useT()
  const word = (key: 'common.tools.copy' | 'common.tools.copied') => (t.has(key) ? t(key) : arText(key))
  const [done, setDone] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(() => setDone(false), 1800)
    } catch { /* clipboard blocked: the value stays selectable on the page */ }
  }
  return <button type="button" className="copy" onClick={copy} aria-live="polite">{done ? word('common.tools.copied') : label ?? word('common.tools.copy')}</button>
}
