'use client'

import { useEffect, useState } from 'react'
import { KIND_NAMES, requiredKinds, type DocumentKind } from '@/lib/documents'

interface Person { id: string; name_ar: string; resident: boolean }
type State = 'idle' | 'busy' | 'done' | string

const HINTS: Record<DocumentKind, string> = {
  passport: 'صفحة البيانات كاملة وواضحة',
  residence: 'البطاقة الشخصية القطرية، الوجه الأمامي',
  photo: 'خلفية بيضاء، الوجه واضح',
}
const ERRORS: Record<string, string> = {
  bad_file: 'هذا الملف ليس صورة ولا PDF. صوّر المستند بكاميرا الجوال.',
  too_large: 'الملف أكبر من 8 ميجا. صوّره بالكاميرا بدل رفع ملف كبير.',
  wrong_code: 'تعذّر التحقق من الحجز. أعد تحميل الصفحة وحاول مرة أخرى.',
  locked: 'محاولات كثيرة. انتظر ربع ساعة ثم حاول.',
  not_found: 'الحجز غير موجود.',
  invalid: 'تعذّر رفع الملف.',
}
const MAX_SIDE = 2000

/** Phone cameras produce 5–12 MB photos: shrink them in the browser so the upload is quick on mobile data. */
async function prepare(file: File): Promise<Blob> {
  if (file.type === 'application/pdf') return file
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el); el.onerror = () => reject(new Error('decode')); el.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale); canvas.height = Math.round(image.naturalHeight * scale)
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('encode')
    return blob
  } finally { URL.revokeObjectURL(url) }
}

export function DocumentUploads({ bookingId, accessCode, pilgrims }: { bookingId: string; accessCode: string; pilgrims: Person[] }) {
  const storeKey = `siraj.docs.${bookingId}`
  const [states, setStates] = useState<Record<string, State>>({})
  useEffect(() => {
    try { setStates(JSON.parse(sessionStorage.getItem(storeKey) ?? '{}')) } catch { /* nothing remembered */ }
  }, [storeKey])
  const set = (key: string, state: State) => setStates((all) => {
    const next = { ...all, [key]: state }
    try { sessionStorage.setItem(storeKey, JSON.stringify(Object.fromEntries(Object.entries(next).filter(([, v]) => v === 'done')))) } catch { /* fine */ }
    return next
  })

  async function send(pilgrimId: string, kind: DocumentKind, file: File | undefined) {
    if (!file) return
    const key = `${pilgrimId}.${kind}`
    set(key, 'busy')
    let blob: Blob
    try { blob = await prepare(file) } catch { return set(key, 'تعذّر قراءة هذه الصورة. صوّر المستند بكاميرا الجوال مباشرة.') }
    const form = new FormData()
    form.set('bookingId', bookingId); form.set('accessCode', accessCode); form.set('pilgrimId', pilgrimId); form.set('kind', kind); form.set('file', blob, 'document')
    try {
      const response = await fetch('/api/documents', { method: 'POST', body: form })
      const result = (await response.json()) as { ok: boolean; error?: string }
      set(key, result.ok ? 'done' : ERRORS[result.error ?? ''] ?? ERRORS.invalid)
    } catch { set(key, 'انقطع الاتصال. حاول مرة أخرى.') }
  }

  const all = pilgrims.flatMap((p) => requiredKinds(p.resident).map((k) => `${p.id}.${k}`))
  const doneCount = all.filter((k) => states[k] === 'done').length

  return (
    <section className="docs">
      <div className="docs-head">
        <strong>ارفع المستندات</strong>
        <span>{doneCount === all.length ? 'اكتملت المستندات ✓' : `${doneCount} من ${all.length}`}</span>
      </div>
      <p className="reg-hint">صوّرها بكاميرا الجوال الآن، أو أرسلها لاحقًا على واتساب. لا يراها إلا موظفو الحملة.</p>
      {pilgrims.map((p) => (
        <div key={p.id} className="docs-person">
          {pilgrims.length > 1 && <div className="docs-name">{p.name_ar}</div>}
          {requiredKinds(p.resident).map((kind) => {
            const state = states[`${p.id}.${kind}`] ?? 'idle'
            const failed = !['idle', 'busy', 'done'].includes(state)
            return (
              <div key={kind}>
                <label className={`up ${state === 'done' ? 'ok' : ''}`}>
                  <span><strong>{KIND_NAMES[kind]}</strong><br /><small>{HINTS[kind]}</small></span>
                  <span className="up-act">{state === 'busy' ? 'جارٍ الرفع…' : state === 'done' ? '✓ تم · تغيير' : 'التقط أو ارفع'}</span>
                  <input type="file" accept={kind === 'passport' ? 'image/*,application/pdf' : 'image/*'} disabled={state === 'busy'}
                    onChange={(e) => { void send(p.id, kind, e.target.files?.[0]); e.target.value = '' }} />
                </label>
                {failed && <span className="field-error" role="alert">{state}</span>}
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}
