'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { prepareImage as prepare } from '@/components/prepareImage'
import { KIND_NAMES, requiredKinds, type DocumentKind } from '@/lib/documents'

interface Person { id: string; name_ar: string; resident: boolean; ownVisa?: boolean }
type State = 'idle' | 'busy' | 'done' | string

const HINTS: Record<DocumentKind, string> = {
  passport: 'صفحة البيانات كاملة وواضحة',
  residence: 'البطاقة الشخصية القطرية، الوجه الأمامي',
  photo: 'خلفية بيضاء، الوجه واضح',
  visa: 'تأشيرة العمرة كاملة: صورة أو ملف PDF',
}
const ERRORS: Record<string, string> = {
  bad_file: 'هذا الملف ليس صورة ولا PDF. صوّر المستند بكاميرا الجوال.',
  too_large: 'الملف أكبر من 8 ميجا. صوّره بالكاميرا بدل رفع ملف كبير.',
  wrong_code: 'تعذّر التحقق من الحجز. أعد تحميل الصفحة وحاول مرة أخرى.',
  locked: 'محاولات كثيرة. انتظر ربع ساعة ثم حاول.',
  not_found: 'الحجز غير موجود.',
  invalid: 'تعذّر رفع الملف.',
}
export function DocumentUploads({ bookingId, accessCode, pilgrims, initial, notes = {} }: {
  bookingId: string; accessCode?: string; pilgrims: Person[]
  /** What the server already has, keyed `pilgrimId.kind`; overrides what this tab remembers. */
  initial?: Record<string, 'done'>
  /** Staff remarks on documents that must be re-taken, keyed the same way. */
  notes?: Record<string, string>
}) {
  const router = useRouter()
  const storeKey = `siraj.docs.${bookingId}`
  const [states, setStates] = useState<Record<string, State>>({})
  useEffect(() => {
    if (initial) return setStates(initial)
    try { setStates(JSON.parse(sessionStorage.getItem(storeKey) ?? '{}')) } catch { /* nothing remembered */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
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
    form.set('bookingId', bookingId); if (accessCode) form.set('accessCode', accessCode); form.set('pilgrimId', pilgrimId); form.set('kind', kind); form.set('file', blob, 'document')
    try {
      const response = await fetch('/api/documents', { method: 'POST', body: form })
      const result = (await response.json()) as { ok: boolean; error?: string }
      set(key, result.ok ? 'done' : ERRORS[result.error ?? ''] ?? ERRORS.invalid)
      // The signed-in portal shows counts, the stage and the wallet from the server: fetch them again.
      if (result.ok && !accessCode) router.refresh()
    } catch { set(key, 'انقطع الاتصال. حاول مرة أخرى.') }
  }

  const all = pilgrims.flatMap((p) => requiredKinds(p.resident, p.ownVisa).map((k) => `${p.id}.${k}`))
  const doneCount = all.filter((k) => states[k] === 'done').length

  return (
    <section className="docs">
      <div className="docs-head">
        <strong>ارفع المستندات</strong>
        <span>{doneCount === all.length ? 'اكتملت المستندات ✓' : `${doneCount} من ${all.length}`}</span>
      </div>
      <p className="reg-hint">صوّرها بكاميرا الجوال الآن، أو ارجع لاحقًا من «متابعة حجزي». لا يراها إلا موظفو الحملة.</p>
      {pilgrims.map((p) => (
        <div key={p.id} className="docs-person">
          {pilgrims.length > 1 && <div className="docs-name">{p.name_ar}</div>}
          {requiredKinds(p.resident, p.ownVisa).map((kind) => {
            const state = states[`${p.id}.${kind}`] ?? 'idle'
            const failed = !['idle', 'busy', 'done'].includes(state)
            return (
              <div key={kind}>
                <label className={`up ${state === 'done' ? 'ok' : ''}`}>
                  <span><strong>{KIND_NAMES[kind]}</strong><br /><small>{HINTS[kind]}</small></span>
                  <span className="up-act">{state === 'busy' ? 'جارٍ الرفع…' : state === 'done' ? '✓ تم · تغيير' : 'التقط أو ارفع'}</span>
                  <input type="file" accept={kind === 'passport' || kind === 'visa' ? 'image/*,application/pdf' : 'image/*'} disabled={state === 'busy'}
                    onChange={(e) => { void send(p.id, kind, e.target.files?.[0]); e.target.value = '' }} />
                </label>
                {failed && <span className="field-error" role="alert">{state}</span>}
                {state !== 'done' && state !== 'busy' && !failed && notes[`${p.id}.${kind}`] && <span className="field-error">ملاحظة المكتب: {notes[`${p.id}.${kind}`]}. أعد التصوير.</span>}
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}
