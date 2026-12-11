'use client'

import qrcode from 'qrcode-generator'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT, type UseT } from '@/i18n/client'
import { savedAt } from '@/lib/savedAt'
import { AdmIcon } from './AdmIcon'

/** The cache the wallet keeps on the phone for use without a connection. The service worker reads the same one. */
export const WALLET_CACHE = 'wallet-v2'

/**
 * Keeps the wallet on the phone: the page itself is saved by the service worker when it loads;
 * this saves the documents and receipts behind it, and says when what is shown is the saved copy.
 */
export function WalletOffline({ urls, stamp }: { urls: string[]; stamp?: string }) {
  const { t, fmt } = useT()
  const [offline, setOffline] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  useEffect(() => {
    // The service worker stamps what it saved; without that, the time the page itself was made is the best guess.
    savedAt().then((at) => { if (at) setSaved(fmt.date(at, { weekday: 'long', hour: 'numeric', minute: '2-digit' })) }).catch(() => {})
    const update = () => setOffline(!navigator.onLine)
    update()
    window.addEventListener('online', update); window.addEventListener('offline', update)
    if (navigator.onLine && 'caches' in window) {
      caches.open(WALLET_CACHE).then(async (cache) => {
        for (const url of urls) {
          try { const res = await fetch(url, { credentials: 'same-origin' }); if (res.ok) await cache.put(url, res) } catch { /* try again next visit */ }
        }
      }).catch(() => {})
    }
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update) }
  }, [urls, fmt])
  if (!offline) return <p className="wallet-saved"><AdmIcon name="check" size={15} /> {t('portal.wallet.saved')}</p>
  return <p className="wallet-offline">{t('portal.wallet.offline')}{saved ?? stamp ? <> · {t('portal.wallet.updated')} <bdi>{saved ?? stamp}</bdi></> : null}.</p>
}

/** Signing out of a shared phone also removes the saved wallet from it. */
export function PortalLogout() {
  const { t } = useT()
  return (
    <form method="post" action="/portal/do/logout" onSubmit={(e) => {
      // Waits for the saved copies (passport, visa, receipts) to go before leaving: on a shared phone the next person
      // must not open them offline. Every wallet cache name goes, so an older one left by an earlier version goes too.
      // It also sends this phone's push endpoint, so the trip's notices stop coming to it.
      if (!('caches' in window) && !('serviceWorker' in navigator)) return
      e.preventDefault()
      const form = e.currentTarget
      const field = form.elements.namedItem('endpoint') as HTMLInputElement | null
      const leave = () => form.submit()
      const wait = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
      const endpoint = 'serviceWorker' in navigator
        ? Promise.race([navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription() ?? null), wait])
          .then((sub) => { if (sub && field) field.value = sub.endpoint }, () => {})
        : Promise.resolve()
      const wallet = 'caches' in window
        ? caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith('wallet-')).map((n) => caches.delete(n)))).then(() => {}, () => {})
        : Promise.resolve()
      Promise.all([endpoint, wallet]).then(leave, leave)
    }}>
      <input type="hidden" name="endpoint" defaultValue="" />
      <button className="linkish" type="submit">{t('portal.wallet.logout')}</button>
    </form>
  )
}

/**
 * The boarding code: small on the pass, full screen on a tap so the supervisor's scanner reads it at once.
 * The code is drawn on the server (the same SVG), so it shows even before this script loads.
 */
export function QrZoom({ svg, name }: { svg: string; name: string }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])
  return (
    <>
      <button type="button" className="wpass-qr" onClick={() => setOpen(true)} aria-label={t('portal.wallet.qr.open', { name })} dangerouslySetInnerHTML={{ __html: svg }} />
      {open && createPortal(
        <div className="wshow wqr-full" role="dialog" aria-modal="true" aria-label={t('portal.wallet.qr.title', { name })}>
          <p><b>{name}</b></p>
          <span className="wqr-big" style={{ display: 'block', inlineSize: 'min(84vw, 70vh)', padding: 16, background: '#fff', borderRadius: 20 }} dangerouslySetInnerHTML={{ __html: svg }} />
          <p>{t('portal.wallet.qr.hint')}</p>
          <button type="button" className="btn" onClick={() => setOpen(false)} autoFocus>{t('portal.labels.done')}</button>
        </div>,
        document.body,
      )}
    </>
  )
}

export interface PassData {
  name: string; booking: string; trip: string; dates: string; card: string; phone: string
  bus: string; seat: string; time: string; makkah: string | null; madinah: string | null; supervisor: string | null; supervisorPhone: string | null
  /** The page's direction: the picture is laid out the same way. */
  dir?: 'rtl' | 'ltr'
}

/** Draws the travel pass as a picture the pilgrim keeps in their photos. */
async function drawPass(d: PassData, t: UseT['t']): Promise<Blob> {
  const W = 1080
  const rows = [d.makkah, d.madinah, d.supervisor].filter(Boolean).length + (d.supervisorPhone ? 0.45 : 0)
  const H = Math.round(750 + rows * 120 + 20 + 420 + 220)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')!
  await Promise.allSettled(['700 40px "El Messiri"', '600 40px "IBM Plex Sans Arabic"', '500 40px "IBM Plex Sans Arabic"'].map((f) => document.fonts.load(f, `${t('common.brand.full')} 18`)))
  const emblem = await new Promise<HTMLImageElement | null>((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = '/media/emblem.jpg' })
  const HEAD = '"El Messiri", "IBM Plex Sans Arabic", sans-serif', BODY = '"IBM Plex Sans Arabic", sans-serif'
  const GREEN = '#14402F', MAROON = '#6E1433', GOLD = '#D9B45A'
  // Drawn for right-to-left; a left-to-right page mirrors the positions and the alignment.
  const rtl = (d.dir ?? 'rtl') === 'rtl'
  const text = (s: string, px: number, py: number, font: string, color: string, align: CanvasTextAlign = 'right', max?: number, dir: CanvasDirection = rtl ? 'rtl' : 'ltr') => {
    if (!rtl) { px = W - px; align = align === 'right' ? 'left' : align === 'left' ? 'right' : align }
    x.direction = dir; x.textAlign = align; x.font = font; x.fillStyle = color
    let size = Number(font.match(/(\d+)px/)?.[1] ?? 30)
    if (max) while (x.measureText(s).width > max && size > 18) { size -= 1; x.font = font.replace(/\d+px/, `${size}px`) }
    x.fillText(s, px, py)
  }

  x.fillStyle = '#FBF6EA'; x.fillRect(0, 0, W, H)
  x.fillStyle = MAROON; x.fillRect(0, 0, W, 250)
  x.fillStyle = GOLD; x.fillRect(0, 250, W, 6)
  if (emblem) { x.save(); x.beginPath(); const ex = rtl ? W - 130 : 130; x.arc(ex, 125, 66, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.clip(); x.drawImage(emblem, ex - 66, 59, 132, 132); x.restore() }
  text(t('common.brand.full'), W - 222, 118, `700 50px ${HEAD}`, '#fff', 'right', W - 300)
  text(`${d.trip} · ${d.dates}`, W - 222, 180, `500 32px ${BODY}`, '#F3DC97', 'right', W - 300)

  text(t('portal.wallet.pass.cardTitle'), W - 70, 340, `600 30px ${BODY}`, '#8A7A5A')
  text(d.name, W - 70, 420, `700 76px ${HEAD}`, MAROON, 'right', W - 140)

  // Bus, seat, time in three boxes.
  const boxes: [string, string][] = [[t('portal.wallet.pass.bus'), d.bus], [t('portal.wallet.pass.seat'), d.seat], [t('portal.wallet.pass.time'), d.time]]
  const bw = (W - 140 - 40) / 3
  boxes.forEach(([label, value], i) => {
    const right = W - 70 - bw * (i + 1) - 20 * i
    const bx = rtl ? right : W - right - bw
    x.fillStyle = '#fff'; x.beginPath(); x.roundRect(bx, 470, bw, 200, 26); x.fill()
    x.strokeStyle = '#EADFC4'; x.lineWidth = 2; x.stroke()
    text(label, rtl ? bx + bw / 2 : W - (bx + bw / 2), 530, `500 30px ${BODY}`, '#7C8A83', 'center')
    text(value, rtl ? bx + bw / 2 : W - (bx + bw / 2), 630, `700 84px ${HEAD}`, MAROON, 'center', bw - 30, value.match(/^[\d:]+$/) ? 'ltr' : rtl ? 'rtl' : 'ltr')
  })

  let y = 750
  const SUP = t('portal.wallet.pass.supervisor')
  for (const [label, value] of [[t('portal.labels.makkah'), d.makkah], [t('portal.labels.madinah'), d.madinah], [SUP, d.supervisor]] as const) {
    if (!value) continue
    text(label, W - 70, y, `500 28px ${BODY}`, '#7C8A83')
    text(value, W - 70, y + 50, `600 40px ${BODY}`, GREEN, 'right', W - 140)
    y += 120
    if (label === SUP && d.supervisorPhone) { text(d.supervisorPhone, W - 70, y - 10, `600 38px ${BODY}`, MAROON, 'right', W - 140, 'ltr'); y += 54 }
  }

  // The boarding code, large, for the supervisor's scanner.
  const qr = qrcode(0, 'M'); qr.addData(d.card); qr.make()
  const n = qr.getModuleCount(), size = 420, cell = size / n, qx = (W - size) / 2, qy = y + 30
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(qx - 30, qy - 30, size + 60, size + 60, 30); x.fill()
  x.fillStyle = GREEN
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) x.fillRect(qx + col * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell))
  text(t('portal.wallet.pass.scan'), W / 2, qy + size + 80, `600 32px ${BODY}`, GREEN, 'center')
  x.direction = 'ltr'; x.textAlign = 'center'; x.font = `500 28px ${BODY}`; x.fillStyle = '#8A7A5A'
  x.fillText(`${d.booking}  ·  ${d.phone}`, W / 2, H - 40)

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png'))
}

/**
 * Saves the pass to the phone's photos. The picture is drawn ahead of time, because phones only allow the share
 * sheet straight after a tap: drawing first and sharing afterwards was refused without a word. Where sharing is not
 * offered, or is refused, the picture opens full screen to be kept with a long press, which works on every phone.
 */
export function SavePassImage({ data }: { data: PassData }) {
  const { t } = useT()
  // The instruction with the phone's two menu items in bold: «… {save} … {add}.»
  const holdParts = t('portal.wallet.pass.hold').split(/(\{save\}|\{add\})/)
  const [file, setFile] = useState<File | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const key = JSON.stringify(data)
  useEffect(() => {
    let stale = false
    drawPass(data, t).then((blob) => { if (!stale) setFile(new File([blob], `siraj-${data.booking}.png`, { type: 'image/png' })) }).catch(() => {})
    return () => { stale = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => () => { if (shown) URL.revokeObjectURL(shown) }, [shown])

  const show = () => { if (file) setShown(URL.createObjectURL(file)) }
  const save = () => {
    if (!file) return
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file] }).catch((e: unknown) => {
        // Closing the sheet is a choice; anything else means sharing did not work here.
        if (!(e instanceof DOMException && e.name === 'AbortError')) show()
      })
    } else show()
  }
  return (
    <>
      <button type="button" className="wsave" onClick={save} disabled={!file}>
        <AdmIcon name="download" size={16} />{file ? t('portal.wallet.pass.save') : t('portal.wallet.pass.preparing')}
      </button>
      {shown && createPortal(
        <div className="wshow" role="dialog" aria-modal="true" aria-label={t('portal.wallet.pass.dialog')}>
          <p>{holdParts.map((part, i) => (part === '{save}' ? <b key={i}>{t('portal.wallet.pass.saveImage')}</b> : part === '{add}' ? <b key={i}>{t('portal.wallet.pass.addPhotos')}</b> : part))}</p>
          <img src={shown} alt={t('portal.wallet.pass.alt', { name: data.name })} />
          <button type="button" className="btn" onClick={() => setShown(null)}>{t('portal.labels.done')}</button>
        </div>,
        // On the page body: the wallet sits inside an animated block, which would trap a fixed layer inside it.
        document.body,
      )}
    </>
  )
}
