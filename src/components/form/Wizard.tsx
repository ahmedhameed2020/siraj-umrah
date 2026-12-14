'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface WizardStep { id: string; title: string; hint?: string; content: ReactNode }

/**
 * One form in steps, so a long form is never a long page. `create`: go forward step by step, each step checked
 * before the next, and the last step sends. `edit`: the steps are tabs, any can be opened, and the save bar
 * (inside the last child, `footer`) sends everything. Without script every step shows, one under the other.
 * A field the browser or the server refuses opens its own step.
 */
export function Wizard({ steps, mode, submitLabel = 'إضافة', start = 0, footer, invalidSteps = [] }: {
  steps: WizardStep[]; mode: 'create' | 'edit'; submitLabel?: string; start?: number; footer?: ReactNode
  /** Steps holding a field the server refused: marked, so every one gets fixed and not only the first. */
  invalidSteps?: number[]
}) {
  const [ready, setReady] = useState(false)
  const [cur, setCur] = useState(Math.min(Math.max(start, 0), steps.length - 1))
  // Steps with a refused field can be opened in any order to fix them.
  const [seen, setSeen] = useState(Math.max(start, ...invalidSteps))
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { setReady(true) }, [])

  // A field the browser refuses sits in a hidden step: open that step so the message shows on the field.
  useEffect(() => {
    const form = root.current?.closest('form')
    if (!form) return
    const onInvalid = (e: Event) => {
      const panel = (e.target as HTMLElement).closest<HTMLElement>('[data-wz-step]')
      const i = panel ? Number(panel.dataset.wzStep) : -1
      if (i >= 0) setCur((c) => (c === i ? c : i))
    }
    form.addEventListener('invalid', onInvalid, true)
    return () => form.removeEventListener('invalid', onInvalid, true)
  }, [])

  const panel = (i: number) => root.current?.querySelector<HTMLElement>(`[data-wz-step="${i}"]`)
  const stepValid = (i: number) => {
    const fields = panel(i)?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea') ?? []
    for (const f of Array.from(fields)) if (!f.checkValidity()) { f.reportValidity(); return false }
    return true
  }
  const go = (i: number) => {
    setCur(i); setSeen((s) => Math.max(s, i))
    requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const next = () => { if (stepValid(cur)) go(cur + 1) }
  const last = cur === steps.length - 1
  const canOpen = (i: number) => mode === 'edit' || i <= seen

  return (
    <div ref={root} className={`wz ${mode}${ready ? ' ready' : ''}`}>
      <ol className="wz-steps" role={mode === 'edit' ? 'tablist' : undefined} aria-label="الخطوات">
        {steps.map((s, i) => (
          <li key={s.id} className={[i === cur ? 'on' : mode === 'create' && i < cur ? 'done' : '', invalidSteps.includes(i) ? 'bad' : ''].filter(Boolean).join(' ') || undefined}>
            <button type="button" role={mode === 'edit' ? 'tab' : undefined} aria-selected={mode === 'edit' ? i === cur : undefined}
              aria-current={mode === 'create' && i === cur ? 'step' : undefined} disabled={!canOpen(i)} onClick={() => go(i)}>
              <span className="wz-n" aria-hidden="true">{mode === 'create' && i < cur ? '✓' : i + 1}</span>
              <span className="wz-t">{s.title}</span>{invalidSteps.includes(i) && <span className="wz-bad">يحتاج تصحيحًا</span>}
            </button>
          </li>
        ))}
      </ol>
      {steps.map((s, i) => (
        <section key={s.id} data-wz-step={i} className="wz-panel" hidden={ready && i !== cur} aria-label={s.title}>
          <header className="wz-panel-head"><h2>{s.title}</h2>{s.hint && <p>{s.hint}</p>}<span className="wz-count">{i + 1} من {steps.length}</span></header>
          <div className="fx-body">{s.content}</div>
        </section>
      ))}
      {mode === 'create' ? (
        <div className="wz-nav">
          {cur > 0 && ready ? <button type="button" className="fx-btn ghost" onClick={() => go(cur - 1)}>السابق</button> : <span />}
          {!ready || last
            ? <button type="submit" className="fx-btn primary">{submitLabel}</button>
            : <button type="button" className="fx-btn primary" onClick={next}>التالي: {steps[cur + 1].title}</button>}
        </div>
      ) : footer}
    </div>
  )
}
