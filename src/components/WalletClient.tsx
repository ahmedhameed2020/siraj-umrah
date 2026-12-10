'use client'

import qrcode from 'qrcode-generator'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { savedAt } from '@/lib/savedAt'
import { AdmIcon } from './AdmIcon'

/** The cache the wallet keeps on the phone for use without a connection. The service worker reads the same one. */
export const WALLET_CACHE = 'wallet-v1'

/**
 * Keeps the wallet on the phone: the page itself is saved by the service worker when it loads;
 * this saves the documents and receipts behind it, and says when what is shown is the saved copy.
 */
export function WalletOffline({ urls, stamp }: { urls: string[]; stamp?: string }) {
  const [offline, setOffline] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  useEffect(() => {
    // The service worker stamps what it saved; without that, the time the page itself was made is the best guess.
    savedAt().then((at) => { if (at) setSaved(at.toLocaleString('ar-QA-u-nu-latn', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })) }).catch(() => {})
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
  }, [urls])
  if (!offline) return <p className="wallet-saved"><AdmIcon name="check" size={15} /> محفوظة على هذا الجوال، وتفتح حتى بدون إنترنت.</p>
  return <p className="wallet-offline">أنت غير متصل الآن. هذه آخر نسخة محفوظة من حافظتك{saved ?? stamp ? <> · آخر تحديث: <bdi>{saved ?? stamp}</bdi></> : null}.</p>
}

/** Signing out of a shared phone also removes the saved wallet from it. */
export function PortalLogout() {
  return (
    <form method="post" action="/portal/do/logout" onSubmit={() => { if ('caches' in window) void caches.delete(WALLET_CACHE) }}>
      <button className="linkish" type="submit">خروج من هذا الجهاز</button>
    </form>
  )
}

const QR_WORDS = { open: (name: string) => `كبّر رمز ${name}`, title: (name: string) => `رمز الصعود · ${name}`, hint: 'اعرضه على المشرف عند باب الحافلة. ارفع سطوع الشاشة إن لزم.', done: 'تم' }

/**
 * The boarding code: small on the pass, full screen on a tap so the supervisor's scanner reads it at once.
 * The code is drawn on the server (the same SVG), so it shows even before this script loads.
 */
export function QrZoom({ svg, name }: { svg: string; name: string }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])
  return (
    <>
      <button type="button" className="wpass-qr" onClick={() => setOpen(true)} aria-label={QR_WORDS.open(name)} dangerouslySetInnerHTML={{ __html: svg }} />
      {open && createPortal(
        <div className="wshow wqr-full" role="dialog" aria-modal="true" aria-label={QR_WORDS.title(name)}>
          <p><b>{name}</b></p>
          <span className="wqr-big" style={{ display: 'block', inlineSize: 'min(84vw, 70vh)', padding: 16, background: '#fff', borderRadius: 20 }} dangerouslySetInnerHTML={{ __html: svg }} />
          <p>{QR_WORDS.hint}</p>
          <button type="button" className="btn" onClick={() => setOpen(false)} autoFocus>{QR_WORDS.done}</button>
        </div>,
        document.body,
      )}
    </>
  )
}

export interface PassData {
  name: string; booking: string; trip: string; dates: string; card: string; phone: string
  bus: string; seat: string; time: string; makkah: string | null; madinah: string | null; supervisor: string | null; supervisorPhone: string | null
}

/** Draws the travel pass as a picture the pilgrim keeps in their photos. */
async function drawPass(d: PassData): Promise<Blob> {
  const W = 1080
  const rows = [d.makkah, d.madinah, d.supervisor].filter(Boolean).length + (d.supervisorPhone ? 0.45 : 0)
  const H = Math.round(750 + rows * 120 + 20 + 420 + 220)
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const x = c.getContext('2d')!
  await Promise.allSettled(['700 40px "El Messiri"', '600 40px "IBM Plex Sans Arabic"', '500 40px "IBM Plex Sans Arabic"'].map((f) => document.fonts.load(f, 'حملة 18')))
  const emblem = await new Promise<HTMLImageElement | null>((resolve) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => resolve(null); i.src = '/media/emblem.jpg' })
  const HEAD = '"El Messiri", "IBM Plex Sans Arabic", sans-serif', BODY = '"IBM Plex Sans Arabic", sans-serif'
  const GREEN = '#14402F', MAROON = '#6E1433', GOLD = '#D9B45A'
  const text = (s: string, px: number, py: number, font: string, color: string, align: CanvasTextAlign = 'right', max?: number, dir: CanvasDirection = 'rtl') => {
    x.direction = dir; x.textAlign = align; x.font = font; x.fillStyle = color
    let size = Number(font.match(/(\d+)px/)?.[1] ?? 30)
    if (max) while (x.measureText(s).width > max && size > 18) { size -= 1; x.font = font.replace(/\d+px/, `${size}px`) }
    x.fillText(s, px, py)
  }

  x.fillStyle = '#FBF6EA'; x.fillRect(0, 0, W, H)
  x.fillStyle = MAROON; x.fillRect(0, 0, W, 250)
  x.fillStyle = GOLD; x.fillRect(0, 250, W, 6)
  if (emblem) { x.save(); x.beginPath(); x.arc(W - 130, 125, 66, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.clip(); x.drawImage(emblem, W - 196, 59, 132, 132); x.restore() }
  text('حملة سراج الحرمين للعمرة', W - 222, 118, `700 50px ${HEAD}`, '#fff', 'right', W - 300)
  text(`${d.trip} · ${d.dates}`, W - 222, 180, `500 32px ${BODY}`, '#F3DC97', 'right', W - 300)

  text('بطاقة المعتمر', W - 70, 340, `600 30px ${BODY}`, '#8A7A5A')
  text(d.name, W - 70, 420, `700 76px ${HEAD}`, MAROON, 'right', W - 140)

  // Bus, seat, time in three boxes.
  const boxes: [string, string][] = [['الحافلة', d.bus], ['المقعد', d.seat], ['الساعة', d.time]]
  const bw = (W - 140 - 40) / 3
  boxes.forEach(([label, value], i) => {
    const bx = W - 70 - bw * (i + 1) - 20 * i
    x.fillStyle = '#fff'; x.beginPath(); x.roundRect(bx, 470, bw, 200, 26); x.fill()
    x.strokeStyle = '#EADFC4'; x.lineWidth = 2; x.stroke()
    text(label, bx + bw / 2, 530, `500 30px ${BODY}`, '#7C8A83', 'center')
    text(value, bx + bw / 2, 630, `700 84px ${HEAD}`, MAROON, 'center', bw - 30, value.match(/^[\d:]+$/) ? 'ltr' : 'rtl')
  })

  let y = 750
  for (const [label, value] of [['مكة المكرمة', d.makkah], ['المدينة المنورة', d.madinah], ['مشرف الحافلة', d.supervisor]] as const) {
    if (!value) continue
    text(label, W - 70, y, `500 28px ${BODY}`, '#7C8A83')
    text(value, W - 70, y + 50, `600 40px ${BODY}`, GREEN, 'right', W - 140)
    y += 120
    if (label === 'مشرف الحافلة' && d.supervisorPhone) { text(d.supervisorPhone, W - 70, y - 10, `600 38px ${BODY}`, MAROON, 'right', W - 140, 'ltr'); y += 54 }
  }

  // The boarding code, large, for the supervisor's scanner.
  const qr = qrcode(0, 'M'); qr.addData(d.card); qr.make()
  const n = qr.getModuleCount(), size = 420, cell = size / n, qx = (W - size) / 2, qy = y + 30
  x.fillStyle = '#fff'; x.beginPath(); x.roundRect(qx - 30, qy - 30, size + 60, size + 60, 30); x.fill()
  x.fillStyle = GREEN
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (qr.isDark(r, col)) x.fillRect(qx + col * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell))
  text('يمسحه المشرف عند الصعود إلى الحافلة', W / 2, qy + size + 80, `600 32px ${BODY}`, GREEN, 'center')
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
  const [file, setFile] = useState<File | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const key = JSON.stringify(data)
  useEffect(() => {
    let stale = false
    drawPass(data).then((blob) => { if (!stale) setFile(new File([blob], `siraj-${data.booking}.png`, { type: 'image/png' })) }).catch(() => {})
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
        <AdmIcon name="download" size={16} />{file ? 'احفظ بطاقتي كصورة' : 'جارٍ تجهيز البطاقة…'}
      </button>
      {shown && createPortal(
        <div className="wshow" role="dialog" aria-modal="true" aria-label="بطاقتي">
          <p>اضغط مطوّلًا على البطاقة، ثم اختر <b>«حفظ الصورة»</b> أو <b>«إضافة إلى الصور»</b>.</p>
          <img src={shown} alt={`بطاقة ${data.name}`} />
          <button type="button" className="btn" onClick={() => setShown(null)}>تم</button>
        </div>,
        // On the page body: the wallet sits inside an animated block, which would trap a fixed layer inside it.
        document.body,
      )}
    </>
  )
}
