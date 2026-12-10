'use client'

import { useState } from 'react'

/** The form's words in the visitor's language, handed down by the /pay page (site.pay.*). */
export interface ReceiptWords {
  file: string; amount: string; optional: string; note: string; send: string; sending: string
  errors: Record<string, string>
}

/**
 * The receipt upload on /pay. A plain multipart form that posts to /api/receipt and comes back to /pay without page
 * script; with script it sends the same form by XHR to show upload progress, then opens /pay?sent=1.
 */
export function ReceiptForm({ error, words: W }: { error?: string; words: ReceiptWords }) {
  const [progress, setProgress] = useState<number | null>(null)
  const [problem, setProblem] = useState<string | null>(error ? W.errors[error] ?? W.errors.network : null)

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    if (typeof XMLHttpRequest === 'undefined') return
    e.preventDefault()
    const form = e.currentTarget
    const xhr = new XMLHttpRequest()
    xhr.open('POST', form.action)
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100)) }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) { window.location.assign('/pay?sent=1'); return }
      let code = 'network'
      try { code = (JSON.parse(xhr.responseText) as { error?: string }).error ?? code } catch { /* not JSON */ }
      if (code === 'signed_out') { window.location.assign('/login'); return }
      setProgress(null); setProblem(W.errors[code] ?? W.errors.network)
    }
    xhr.onerror = () => { setProgress(null); setProblem(W.errors.network) }
    setProblem(null); setProgress(0)
    xhr.send(new FormData(form))
  }

  const busy = progress !== null
  return (
    <form method="post" action="/api/receipt" encType="multipart/form-data" className="pay-receipt" onSubmit={submit}>
      {problem && <p className="pay-error" role="alert">{problem}</p>}
      <label className="f">{W.file}
        <input name="file" type="file" accept="image/*,application/pdf,.heic,.heif" required disabled={busy} />
      </label>
      <label className="f">{W.amount} <small>{W.optional}</small>
        <input name="amount" type="text" inputMode="numeric" dir="ltr" autoComplete="off" disabled={busy} />
      </label>
      <label className="f">{W.note} <small>{W.optional}</small>
        <input name="note" type="text" maxLength={300} disabled={busy} />
      </label>
      {busy && <progress className="pay-progress" max={100} value={progress} aria-label={W.sending}>{progress}%</progress>}
      <button className="btn" type="submit" disabled={busy}>{busy ? W.sending : W.send}</button>
    </form>
  )
}
