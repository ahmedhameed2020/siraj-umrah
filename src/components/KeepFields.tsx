'use client'

import { useEffect } from 'react'

/**
 * Keeps what the pilgrim typed in a plain posted form when the server sends them back with an error:
 * the values go to sessionStorage on submit (this tab only, never the URL) and come back only while `restore` is true.
 */
export function KeepFields({ formId, names, restore }: { formId: string; names: string[]; restore: boolean }) {
  useEffect(() => {
    const form = document.getElementById(formId) as HTMLFormElement | null
    if (!form) return
    const key = `keep:${formId}`
    try {
      if (restore) {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? '{}') as Record<string, string>
        for (const n of names) {
          const el = form.elements.namedItem(n) as HTMLInputElement | null
          if (el && !el.value && typeof saved[n] === 'string') el.value = saved[n]
        }
      } else sessionStorage.removeItem(key)
    } catch { /* storage blocked: nothing to keep */ }
    const save = () => {
      const v: Record<string, string> = {}
      for (const n of names) { const el = form.elements.namedItem(n) as HTMLInputElement | null; if (el) v[n] = el.value }
      try { sessionStorage.setItem(key, JSON.stringify(v)) } catch { /* ignore */ }
    }
    form.addEventListener('submit', save)
    return () => form.removeEventListener('submit', save)
  }, [formId, names, restore])
  return null
}
