'use client'

import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/i18n/client'

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
type Install = 'done' | 'prompt' | 'ios' | 'inapp' | 'manual'
type Push = 'done' | 'ask' | 'wait' | 'blocked' | 'unsupported' | 'error'

const SNOOZE_KEY = 'siraj.setup.snooze'
const SKIP_KEY = 'siraj.setup.skip'
const DAY = 86_400_000

function toKey(b64url: string) {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
/** WhatsApp, Instagram, Facebook, Snapchat, TikTok and other in-app browsers: no install, often no push. */
const isInApp = () => /FBAN|FBAV|Instagram|WhatsApp|Snapchat|musical_ly|TikTok|Line\/|; wv\)/i.test(navigator.userAgent)
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function subscribe(): Promise<boolean> {
  const reg = await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const { publicKey } = await (await fetch('/api/push')).json()
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) })
  }
  const res = await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(sub) })
  return res.ok
}

function readInstall(prompt: InstallEvent | null): Install {
  if (isStandalone()) return 'done'
  if (isInApp()) return 'inapp'
  if (prompt) return 'prompt'
  if (isIos()) return 'ios'
  return 'manual'
}

async function readPush(installed: boolean): Promise<Push> {
  if (!pushSupported()) return isIos() && !installed ? 'wait' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  // On the iPhone push only works from the installed app; Android browsers allow it either way.
  if (isIos() && !installed) return 'wait'
  if (Notification.permission !== 'granted') return 'ask'
  // Already allowed: make sure this phone is saved and tied to this booking.
  try { return (await subscribe()) ? 'done' : 'error' } catch { return 'error' }
}

/**
 * ADR-012: «جهّز جوالك للرحلة». A full-screen, two-step setup on phones (not desktop) for pilgrims who travel with us:
 * install the app, then turn on reminders. `soft` can be put off for 24h on this phone; `firm` (from three days
 * before departure to the return day) comes back on every open until done. Never a lock: a phone that can't do a
 * step is let through, and «تُهت؟» and offline use are never covered.
 */
export function SetupGate({ mode }: { mode: 'soft' | 'firm' }) {
  const { t } = useT()
  const path = usePathname() ?? ''
  const [open, setOpen] = useState(false)
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [install, setInstall] = useState<Install>('manual')
  const [push, setPush] = useState<Push>('wait')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const refresh = useCallback(async (ev: InstallEvent | null) => {
    const i = readInstall(ev)
    setInstall(i)
    const p = await readPush(i === 'done')
    setPush(p)
    return { i, p }
  }, [])

  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches || !navigator.onLine) return
    if (isStandalone()) fetch('/api/app-seen', { method: 'POST' }).catch(() => {})
    let ev: InstallEvent | null = null
    const onPrompt = (e: Event) => { e.preventDefault(); ev = e as InstallEvent; setInstallEvent(ev); setInstall(readInstall(ev)) }
    const onInstalled = () => { ev = null; setInstallEvent(null); void refresh(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    void refresh(null).then(({ i, p }) => {
      const pending = i !== 'done' || (p !== 'done' && p !== 'unsupported')
      if (!pending) return
      try {
        if (mode === 'soft' && Date.now() - Number(localStorage.getItem(SNOOZE_KEY) ?? 0) < DAY) return
        if (mode === 'firm' && sessionStorage.getItem(SKIP_KEY)) return
      } catch { /* storage blocked: ask */ }
      setOpen(true)
    })
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled) }
  }, [mode, refresh])

  if (!open || path.startsWith('/portal/lost')) return null

  const installed = install === 'done'
  const ready = installed && (push === 'done' || push === 'unsupported')

  const doInstall = async () => {
    if (!installEvent) return
    setBusy(true)
    try {
      await installEvent.prompt()
      const { outcome } = await installEvent.userChoice
      if (outcome === 'accepted') { setInstallEvent(null); await refresh(null) }
    } finally { setBusy(false) }
  }
  const turnOn = async () => {
    setBusy(true)
    try {
      const p = await Notification.requestPermission()
      if (p !== 'granted') { setPush(p === 'denied' ? 'blocked' : 'ask'); return }
      setPush((await subscribe()) ? 'done' : 'error')
    } catch { setPush('error') } finally { setBusy(false) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(location.origin + '/portal'); setCopied(true) } catch { /* no clipboard */ }
  }
  const later = () => {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now())) } catch { /* private mode */ }
    setOpen(false)
  }
  const skip = () => {
    try { sessionStorage.setItem(SKIP_KEY, '1') } catch { /* private mode */ }
    setOpen(false)
  }

  return (
    <div className="p-setup" role="dialog" aria-modal="true" aria-labelledby="p-setup-h">
      <div className="p-setup-card">
        <header className="p-setup-head">
          <small>{mode === 'firm' ? t('shell.setup.eyebrowFirm') : t('shell.setup.eyebrowSoft')}</small>
          <h2 id="p-setup-h">{ready ? t('shell.setup.ready') : t('shell.setup.title')}</h2>
          {!ready && <p>{t('shell.setup.lead')}</p>}
        </header>

        <ol className="p-setup-steps" aria-live="polite">
          <li className={installed ? 'done' : 'now'}>
            <i aria-hidden="true">{installed ? '✓' : '1'}</i>
            <div>
              <b>{t('shell.setup.step1')}</b>
              {installed && <small>{t('shell.setup.step1Done')}</small>}
              {install === 'prompt' && <button type="button" className="p-setup-go" disabled={busy} onClick={doInstall}>{t('shell.setup.install')}</button>}
              {install === 'ios' && <small>{t('shell.setup.iosHow')}</small>}
              {install === 'manual' && <small>{t('shell.setup.manual')}</small>}
              {install === 'inapp' && <>
                <small>{t('shell.setup.inApp')}</small>
                <button type="button" className="p-setup-alt" onClick={copy}>{copied ? t('shell.setup.copied') : t('shell.setup.copy')}</button>
              </>}
            </div>
          </li>
          <li className={push === 'done' ? 'done' : push === 'wait' ? 'later' : 'now'}>
            <i aria-hidden="true">{push === 'done' ? '✓' : '2'}</i>
            <div>
              <b>{t('shell.setup.step2')}</b>
              {push === 'done' && <small>{t('shell.setup.step2Done')}</small>}
              {push === 'wait' && <small>{t('shell.setup.step2Wait')}</small>}
              {(push === 'ask' || push === 'error') && <>
                <small>{t('shell.setup.step2Hint')}</small>
                <button type="button" className="p-setup-go" disabled={busy} onClick={turnOn}>{t('shell.setup.turnOn')}</button>
                {push === 'error' && <small className="bad" role="alert">{t('shell.setup.error')}</small>}
              </>}
              {push === 'blocked' && <>
                <small className="bad">{t('shell.setup.blocked')}</small>
                <small>{isIos() ? t('portal.notify.blockedIos') : t('portal.notify.blockedAndroid')}</small>
                <button type="button" className="p-setup-alt" onClick={() => void refresh(installEvent)}>{t('shell.setup.recheck')}</button>
              </>}
              {push === 'unsupported' && <small>{t('shell.setup.unsupported')}</small>}
            </div>
          </li>
        </ol>

        <footer className="p-setup-foot">
          {ready
            ? <button type="button" className="p-setup-go" onClick={() => setOpen(false)}>{t('shell.setup.continue')}</button>
            : mode === 'soft'
              ? <button type="button" className="p-setup-later" onClick={later}>{t('shell.setup.later')} <small>· {t('shell.setup.laterHint')}</small></button>
              : <button type="button" className="p-setup-later" onClick={skip}>{t('shell.setup.skip')}</button>}
        </footer>
      </div>
    </div>
  )
}
