'use client'

import { useEffect, useRef, useState } from 'react'

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']

/** «الجمعة 18 ديسمبر 2026» for 2026-12-18. */
export function arabicDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const d = new Date(`${iso}T12:00:00Z`)
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/**
 * A date shown in Arabic words, picked with the phone's or browser's own calendar. The real date input sits
 * on top, see-through, so it posts the same field and works without script; the words are drawn under it.
 */
export function DateField({ name, defaultValue = '', required, invalid, placeholder = 'اختر اليوم', min, max }: {
  name: string; defaultValue?: string; required?: boolean; invalid?: boolean; placeholder?: string; min?: string; max?: string
}) {
  const [value, setValue] = useState(defaultValue)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const form = input.current?.form
    const reset = () => setTimeout(() => setValue(input.current?.value ?? ''), 0)
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [])
  return (
    <span className={`fx-date${value ? '' : ' empty'}`}>
      <span className="fx-date-text" aria-hidden="true">{value ? arabicDate(value) : placeholder}</span>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4" /></svg>
      <input ref={input} type="date" name={name} defaultValue={defaultValue} required={required} aria-invalid={invalid || undefined} min={min} max={max}
        onChange={(e) => setValue(e.target.value)}
        onClick={(e) => { try { (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.() } catch { /* older browsers open it themselves */ } }} />
    </span>
  )
}

/**
 * The form's save bar, stuck to the bottom of the screen. It says when something changed and offers to undo;
 * without script it is a plain save button.
 */
export function SaveBar({ label = 'حفظ التغييرات', alwaysOn = false }: { label?: string; alwaysOn?: boolean }) {
  const bar = useRef<HTMLDivElement>(null)
  const [dirty, setDirty] = useState(false)
  useEffect(() => {
    const form = bar.current?.closest('form')
    if (!form) return
    const snap = () => new URLSearchParams(new FormData(form) as unknown as Record<string, string>).toString()
    const first = snap()
    const check = () => setDirty(snap() !== first)
    const reset = () => setTimeout(check, 0)
    form.addEventListener('input', check); form.addEventListener('change', check); form.addEventListener('reset', reset)
    return () => { form.removeEventListener('input', check); form.removeEventListener('change', check); form.removeEventListener('reset', reset) }
  }, [])
  const live = dirty || alwaysOn
  return (
    <div ref={bar} className={`fx-save${live ? ' live' : ''}`}>
      <span className="fx-save-state" aria-live="polite">{dirty ? 'تعديلات لم تُحفظ' : alwaysOn ? '' : 'لا تعديلات'}</span>
      <span className="fx-save-actions">
        {dirty && <button type="reset" className="fx-btn ghost">تراجع</button>}
        <button type="submit" className="fx-btn primary">{label}</button>
      </span>
    </div>
  )
}
