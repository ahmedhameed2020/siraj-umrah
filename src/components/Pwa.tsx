'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useT } from '@/i18n/client'

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const DISMISS_KEY = 'siraj.install.dismissed'
const ASK_AGAIN_DAYS = 7

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Date.now() - at < ASK_AGAIN_DAYS * 86_400_000
  } catch { return false }
}

/**
 * Registers the service worker everywhere; offers to add the app to the home screen only inside the
 * pilgrim portal (/portal*), where it matters: the wallet and guide open in the Haram without internet.
 */
export function Pwa() {
  const { t } = useT()
  const path = usePathname() ?? ''
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [iosHint, setIosHint] = useState(false)

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
    // Back on the network: let the worker see whether the saved guide was corrected or withdrawn meanwhile (ADR-014).
    const recheck = () => navigator.serviceWorker?.controller?.postMessage({ type: 'guide-check' })
    window.addEventListener('online', recheck)
    return () => window.removeEventListener('online', recheck)
  }, [])

  useEffect(() => {

    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
    // Signed-in phones get «جهّز جوالك للرحلة» (SetupGate, ADR-012) instead of this banner.
    if (standalone || recentlyDismissed() || (matchMedia('(pointer: coarse)').matches && document.querySelector('.p-shell.has-tabs'))) return

    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as InstallEvent) }
    const onInstalled = () => { setInstallEvent(null); setIosHint(false) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)

    // Safari on iPhone has no install event: the only way is Share → Add to Home Screen.
    const ua = navigator.userAgent
    const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
    if (ios && !/CriOS|FxiOS|EdgiOS/.test(ua)) setIosHint(true)

    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if ((!installEvent && !iosHint) || !path.startsWith('/portal')) return null

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* private mode: ask again next visit */ }
    setInstallEvent(null); setIosHint(false)
  }
  const install = async () => {
    if (!installEvent) return
    await installEvent.prompt()
    const { outcome } = await installEvent.userChoice
    if (outcome === 'dismissed') dismiss(); else setInstallEvent(null)
  }

  return (
    <div className="install" role="dialog" aria-label={t('shell.install.label')}>
      <img src="/icons/icon-192.png" alt="" />
      {installEvent ? (
        <>
          <p><b>{t('shell.install.title')}</b>{t('shell.install.offline')}</p>
          <button className="btn" onClick={install}>{t('shell.install.button')}</button>
        </>
      ) : (
        <p><b>{t('shell.install.iosTitle')}</b>{t('shell.install.iosHint')}</p>
      )}
      <button className="close" onClick={dismiss} aria-label={t('shell.install.close')}>×</button>
    </div>
  )
}
