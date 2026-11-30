'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { prepareImage } from './prepareImage'

const ERRORS: Record<string, string> = {
  bad_file: 'الملف ليس صورة ولا PDF.', too_large: 'الملف أكبر من 8 ميجا.', not_found: 'غير مسموح أو غير موجود.', invalid: 'تعذّر الرفع.',
}

/** Lets a staff member attach or replace one document for a pilgrim, then refreshes the page. */
export function StaffDocUpload({ pilgrimId, kind, label, className = 'adm-link' }: { pilgrimId: string; kind: string; label: string; className?: string }) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | string>('idle')

  async function send(file: File | undefined) {
    if (!file) return
    setState('busy')
    let blob: Blob
    try { blob = await prepareImage(file) } catch { return setState('تعذّر قراءة الصورة.') }
    const form = new FormData()
    form.set('pilgrimId', pilgrimId); form.set('kind', kind); form.set('file', blob, 'document')
    try {
      const result = (await (await fetch('/admin/documents/upload', { method: 'POST', body: form })).json()) as { ok: boolean; error?: string }
      if (!result.ok) return setState(ERRORS[result.error ?? ''] ?? ERRORS.invalid)
      setState('idle'); router.refresh()
    } catch { setState('انقطع الاتصال.') }
  }

  return (
    <>
      <label className={`${className} adm-upload`}>
        {state === 'busy' ? 'جارٍ الرفع…' : label}
        <input type="file" accept={kind === 'passport' || kind === 'visa' ? 'image/*,application/pdf' : 'image/*'} disabled={state === 'busy'} onChange={(e) => { void send(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      {state !== 'idle' && state !== 'busy' && <small role="alert">{state}</small>}
    </>
  )
}
