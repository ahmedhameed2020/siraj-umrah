'use client'

import { useRef } from 'react'

/**
 * A submit button that asks first. With `unlessField`, it asks only when that form field no longer
 * holds the given value (e.g. an admin being moved to a smaller role); otherwise it submits straight away.
 */
export function ConfirmSubmit({ label, title, body, confirm, danger = false, className, unlessField }: {
  label: string; title: string; body: string; confirm: string; danger?: boolean; className?: string
  unlessField?: { name: string; value: string }
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const ask = (e: React.MouseEvent) => {
    const form = button.current?.form
    if (!form || !dialog.current?.showModal) return // no dialog support: submit as a plain button
    if (unlessField && (form.elements.namedItem(unlessField.name) as HTMLSelectElement | null)?.value === unlessField.value) return
    if (!form.reportValidity()) return
    e.preventDefault()
    dialog.current.showModal()
  }
  return (
    <>
      <button ref={button} type="submit" className={className} onClick={ask}>{label}</button>
      <dialog ref={dialog} className="adm-confirm">
        <h2 className={danger ? 'danger' : undefined}>{title}</h2>
        <p>{body}</p>
        <div className="adm-confirm-actions">
          <button type="button" className={danger ? 'btn danger' : 'btn'} onClick={() => { dialog.current?.close(); button.current?.form?.submit() }}>{confirm}</button>
          <button type="button" className="back" onClick={() => dialog.current?.close()}>إلغاء</button>
        </div>
      </dialog>
    </>
  )
}
