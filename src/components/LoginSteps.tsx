'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'

export interface LoginStepsText {
  stepId: string
  stepPhone: string
  qidQ: string
  qidHint: string
  passQ: string
  passHint: string
  usePass: string
  useQid: string
  next: string
  phoneQ: string
  phoneHint: string
  yourId: string
  edit: string
  go: string
}

/**
 * The pilgrim sign-in, one question per screen: their ID first, then the mobile they registered with.
 * Many pilgrims are elderly and on a phone, so each screen holds one big field and one button.
 * Before the script runs (or without it) both questions show together and the form posts as a plain form.
 */
export function LoginSteps({ formId, text, error }: { formId: string; text: LoginStepsText; error: string | null }) {
  const [ready, setReady] = useState(false)
  const [step, setStep] = useState<1 | 2>(1)
  const [passport, setPassport] = useState(false)
  const [shownId, setShownId] = useState('')
  const idRef = useRef<HTMLInputElement>(null)
  const phoneRef = useRef<HTMLInputElement>(null)
  const moved = useRef(false)

  useEffect(() => setReady(true), [])
  // Focus follows the step the pilgrim moved to, never on first load (that would pop the keyboard over the page).
  useEffect(() => {
    if (!moved.current) return
    ;(step === 1 ? idRef : phoneRef).current?.focus()
  }, [step])

  const toPhone = () => {
    const id = idRef.current
    if (!id) return
    id.value = id.value.trim()
    if (!id.reportValidity()) return
    setShownId(id.value)
    moved.current = true
    setStep(2)
  }
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (ready && step === 1) { e.preventDefault(); toPhone() }
  }
  const switchKind = () => {
    setPassport((p) => !p)
    moved.current = true
    idRef.current?.focus()
  }

  const showId = !ready || step === 1
  const showPhone = !ready || step === 2
  return (
    <form id={formId} method="post" action="/portal/do/login" className="lg-form" onSubmit={onSubmit}>
      <ol className="lg-steps" hidden={!ready}>
        <li className={step === 1 ? 'on' : 'done'} aria-current={step === 1 ? 'step' : undefined}><i>1</i><span>{text.stepId}</span></li>
        <li className="lg-thread" aria-hidden="true" />
        <li className={step === 2 ? 'on' : ''} aria-current={step === 2 ? 'step' : undefined}><i>2</i><span>{text.stepPhone}</span></li>
      </ol>

      {error && <p className="lg-error" role="alert">{error}</p>}

      <div className="lg-q" hidden={!showId}>
        <label htmlFor="lg-id">{passport ? text.passQ : text.qidQ}</label>
        <p id="lg-id-hint">{passport ? text.passHint : text.qidHint}</p>
        <input
          ref={idRef} id="lg-id" name="id" type="text" dir="ltr" required aria-describedby="lg-id-hint"
          inputMode={passport ? 'text' : 'numeric'} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        />
        {ready && <button type="button" className="lg-alt" onClick={switchKind}>{passport ? text.useQid : text.usePass}</button>}
        {ready && <button type="button" className="lg-go" onClick={toPhone}>{text.next}</button>}
      </div>

      <div className="lg-q" hidden={!showPhone}>
        {ready && (
          <p className="lg-chosen">
            <span>{text.yourId}: <b dir="ltr">{shownId}</b></span>
            <button type="button" onClick={() => { moved.current = true; setStep(1) }}>{text.edit}</button>
          </p>
        )}
        <label htmlFor="lg-phone">{text.phoneQ}</label>
        <p id="lg-phone-hint">{text.phoneHint}</p>
        <input
          ref={phoneRef} id="lg-phone" name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" maxLength={20}
          required={!ready || step === 2} aria-describedby="lg-phone-hint"
        />
        <button className="lg-go" type="submit">{text.go}</button>
      </div>
    </form>
  )
}
