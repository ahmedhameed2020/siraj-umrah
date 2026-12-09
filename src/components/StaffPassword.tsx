'use client'

import { useEffect, useRef, useState } from 'react'
import { CopyButton } from './CopyButton'

/*
 * A colleague's temporary password: made on the admin's own device, kept in this tab only until the
 * page after saving shows it once. It never goes into a URL or a cookie, and the server stores its hash only.
 */
const KEY = 'siraj-staff-pass'
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'

function makePassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length])
  return [0, 4, 8].map((i) => chars.slice(i, i + 4).join('')).join('-')
}

/** The password field of the add / reset forms, filled with a fresh password the admin may change. */
export function PasswordField({ minLength }: { minLength: number }) {
  const [value, setValue] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setValue(makePassword())
    const form = input.current?.form
    const keep = () => { try { sessionStorage.setItem(KEY, input.current?.value ?? '') } catch { /* private mode: shown in the field already */ } }
    form?.addEventListener('submit', keep)
    return () => form?.removeEventListener('submit', keep)
  }, [])
  return (
    <span className="staff-pass-field">
      <input ref={input} name="password" type="text" dir="ltr" autoComplete="off" spellCheck={false} minLength={minLength} required
        value={value} onChange={(e) => setValue(e.target.value)} aria-label="كلمة المرور المؤقتة" />
      <button type="button" className="back" onClick={() => setValue(makePassword())}>توليد غيرها</button>
    </span>
  )
}

/** Shown once on the page the save lands on: the password, a copy button and a ready WhatsApp message. */
export function PasswordReveal({ name, email, phone }: { name: string; email: string; phone: string | null }) {
  const [password, setPassword] = useState<string | null>(null)
  useEffect(() => {
    try {
      const kept = sessionStorage.getItem(KEY)
      sessionStorage.removeItem(KEY)
      if (kept) setPassword(kept)
    } catch { /* nothing kept */ }
  }, [])
  if (!password) return null
  const message = [
    `السلام عليكم ${name}،`,
    'هذه بيانات دخولك إلى لوحة موظفي سراج الحرمين:',
    `الرابط: ${window.location.origin}/admin/login`,
    `البريد: ${email}`,
    `كلمة المرور المؤقتة: ${password}`,
    'سيُطلب منك تغييرها عند أول دخول.',
  ].join('\n')
  const digits = (phone ?? '').replace(/\D/g, '')
  return (
    <div className="staff-pass-once" role="status">
      <b>كلمة المرور المؤقتة</b>
      <code dir="ltr">{password}</code>
      <div className="staff-pass-actions">
        <CopyButton value={password} label="نسخ" />
        {digits
          ? <a className="btn staff-wa" href={`https://wa.me/${digits}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">أرسل له بيانات الدخول على واتساب</a>
          : <CopyButton value={message} label="نسخ رسالة بيانات الدخول" />}
      </div>
      <small>لن تظهر كلمة المرور مرة أخرى بعد مغادرة الصفحة.{digits ? '' : ' أضف رقم جواله لترسلها على واتساب مباشرة.'}</small>
    </div>
  )
}
