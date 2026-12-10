'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { prepareImage as prepare } from '@/components/prepareImage'
import { useT } from '@/i18n/client'
import { requiredKinds, type DocumentKind } from '@/lib/documents'

interface Person { id: string; name_ar: string; resident: boolean; ownVisa?: boolean }
type State = 'idle' | 'busy' | 'done' | string

/** Upload errors the server answers with, by code (`common.upload.errors`). */
const ERROR_CODES = ['bad_file', 'too_large', 'wrong_code', 'locked', 'not_found', 'invalid'] as const
type ErrorCode = (typeof ERROR_CODES)[number]
const isErrorCode = (v: string | undefined): v is ErrorCode => (ERROR_CODES as readonly string[]).includes(v ?? '')

export function DocumentUploads({ bookingId, accessCode, pilgrims, initial, notes = {} }: {
  bookingId: string; accessCode?: string; pilgrims: Person[]
  /** What the server already has, keyed `pilgrimId.kind`; overrides what this tab remembers. */
  initial?: Record<string, 'done'>
  /** Staff remarks on documents that must be re-taken, keyed the same way. */
  notes?: Record<string, string>
}) {
  const router = useRouter()
  const { t } = useT()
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
    try { blob = await prepare(file) } catch { return set(key, t('common.upload.errors.unreadable')) }
    const form = new FormData()
    form.set('bookingId', bookingId); if (accessCode) form.set('accessCode', accessCode); form.set('pilgrimId', pilgrimId); form.set('kind', kind); form.set('file', blob, 'document')
    try {
      const response = await fetch('/api/documents', { method: 'POST', body: form })
      const result = (await response.json()) as { ok: boolean; error?: string }
      set(key, result.ok ? 'done' : t(`common.upload.errors.${isErrorCode(result.error) ? result.error : 'invalid'}`))
      // The signed-in portal shows counts, the stage and the wallet from the server: fetch them again.
      if (result.ok && !accessCode) router.refresh()
    } catch { set(key, t('common.upload.errors.offline')) }
  }

  const all = pilgrims.flatMap((p) => requiredKinds(p.resident, p.ownVisa).map((k) => `${p.id}.${k}`))
  const doneCount = all.filter((k) => states[k] === 'done').length

  return (
    <section className="docs">
      <div className="docs-head">
        <strong>{t('common.upload.title')}</strong>
        <span>{doneCount === all.length ? t('common.upload.done') : t('common.upload.count', { done: doneCount, all: all.length })}</span>
      </div>
      <p className="reg-hint">{t('common.upload.hint')}</p>
      {pilgrims.map((p) => (
        <div key={p.id} className="docs-person">
          {pilgrims.length > 1 && <div className="docs-name">{p.name_ar}</div>}
          {requiredKinds(p.resident, p.ownVisa).map((kind) => {
            const state = states[`${p.id}.${kind}`] ?? 'idle'
            const failed = !['idle', 'busy', 'done'].includes(state)
            return (
              <div key={kind}>
                <label className={`up ${state === 'done' ? 'ok' : ''}`}>
                  <span><strong>{t(`common.upload.kind.${kind}`)}</strong><br /><small>{t(`common.upload.kindHint.${kind}`)}</small></span>
                  <span className="up-act">{state === 'busy' ? t('common.upload.busy') : state === 'done' ? t('common.upload.uploaded') : t('common.upload.pick')}</span>
                  <input type="file" accept={kind === 'passport' || kind === 'visa' ? 'image/*,application/pdf' : 'image/*'} disabled={state === 'busy'}
                    onChange={(e) => { void send(p.id, kind, e.target.files?.[0]); e.target.value = '' }} />
                </label>
                {failed && <span className="field-error" role="alert">{state}</span>}
                {state !== 'done' && state !== 'busy' && !failed && notes[`${p.id}.${kind}`] && <span className="field-error">{t('common.upload.note', { note: notes[`${p.id}.${kind}`] })}</span>}
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}
