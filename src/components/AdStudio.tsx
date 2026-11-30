'use client'

import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ANGLE_NAMES, adAngles, type Ad, type AdAngle, type AdInput } from '@/lib/ads'
import { AdmIcon } from './AdmIcon'

type Format = 'story' | 'post' | 'square'
type Lang = 'ar' | 'en'
const SIZES: Record<Format, { w: number; h: number; label: string; hint: string }> = {
  story: { w: 1080, h: 1920, label: 'ستوري وحالة', hint: '9:16' },
  post: { w: 1080, h: 1350, label: 'منشور', hint: '4:5' },
  square: { w: 1080, h: 1080, label: 'مربع', hint: '1:1' },
}
const GREEN = '#14402F', MAROON = '#6E1433', GOLD = '#E2C87A'
const HEAD = '"El Messiri", "IBM Plex Sans Arabic", sans-serif'
const BODY = '"IBM Plex Sans Arabic", sans-serif'

export interface Photo { key: string; src: string; label: string }
interface Props { input: AdInput; photos: Photo[]; trips: { id: string; label: string }[] }

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src
})

/** Breaks text into lines that fit the width, at most `max` lines. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > width && line) { lines.push(line); line = w } else line = next
  }
  if (line) lines.push(line)
  return lines.slice(0, max)
}

function pill(ctx: CanvasRenderingContext2D, cx: number, y: number, text: string, font: string, fill: string, color: string, padX: number, h: number) {
  ctx.font = font
  const w = ctx.measureText(text).width + padX * 2
  ctx.fillStyle = fill
  ctx.beginPath(); ctx.roundRect(cx - w / 2, y, w, h, h / 2); ctx.fill()
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(text, cx, y + h / 2 + 2)
  return w
}

/** Draws one ad on the canvas: the photo, a calm shade for the words, the message, and how to register. */
async function draw(canvas: HTMLCanvasElement, ad: Ad, lang: Lang, format: Format, photo: string, opts: { qr: boolean; phone: string; link: string }) {
  const { w, h } = SIZES[format]
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')!
  await Promise.all([document.fonts.load(`700 80px "El Messiri"`), document.fonts.load(`500 40px "IBM Plex Sans Arabic"`), document.fonts.load(`600 40px "IBM Plex Sans Arabic"`)]).catch(() => {})
  const [bg, emblem] = await Promise.all([load(photo), load('/media/emblem.jpg')])

  // Photo, covering the whole frame.
  const scale = Math.max(w / bg.width, h / bg.height)
  ctx.drawImage(bg, (w - bg.width * scale) / 2, (h - bg.height * scale) / 2, bg.width * scale, bg.height * scale)
  // Shade: light at the top for the logo, deep green from the middle down for the words.
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.25)
  top.addColorStop(0, 'rgba(10,30,22,.55)'); top.addColorStop(1, 'rgba(10,30,22,0)')
  ctx.fillStyle = top; ctx.fillRect(0, 0, w, h * 0.25)
  const startShade = format === 'square' ? 0.28 : 0.38
  const bottom = ctx.createLinearGradient(0, h * startShade, 0, h)
  bottom.addColorStop(0, 'rgba(12,38,28,0)'); bottom.addColorStop(0.35, 'rgba(12,38,28,.78)'); bottom.addColorStop(1, 'rgba(12,38,28,.96)')
  ctx.fillStyle = bottom; ctx.fillRect(0, h * startShade, w, h * (1 - startShade))

  const t = lang === 'ar' ? ad : { ...ad, ...ad.en }
  ctx.direction = lang === 'ar' ? 'rtl' : 'ltr'
  ctx.textAlign = 'center'
  const cx = w / 2
  const k = format === 'square' ? 0.84 : 1

  // Logo and name at the top.
  const logo = 96 * k
  ctx.save()
  ctx.beginPath(); ctx.roundRect(cx - logo / 2 - 6, 52, logo + 12, logo + 12, 24); ctx.fillStyle = '#fff'; ctx.fill()
  ctx.drawImage(emblem, cx - logo / 2, 58, logo, logo)
  ctx.restore()
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'alphabetic'
  ctx.font = `700 ${38 * k}px ${HEAD}`
  ctx.fillText(lang === 'ar' ? 'حملة سراج الحرمين للعمرة' : 'Siraj Al-Haramain Umrah', cx, 58 + logo + 62 * k)

  // The message, laid from the bottom up so it always sits in the shade.
  const pad = 80
  const qrSize = opts.qr ? 170 * k : 0
  let y = h - 70 * k
  // Footer: phone and site, with the QR code beside them.
  ctx.font = `600 ${36 * k}px ${BODY}`; ctx.fillStyle = '#fff'
  const footer = `${opts.phone}  ·  sirajumrah.com`
  if (opts.qr) {
    const qr = qrcode(0, 'M'); qr.addData(opts.link); qr.make()
    const n = qr.getModuleCount(), cell = Math.floor((qrSize - 20) / n), size = cell * n + 20
    const qx = lang === 'ar' ? pad : w - pad - size, qy = y - size + 10
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(qx, qy, size, size, 16); ctx.fill()
    ctx.fillStyle = GREEN
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(qx + 10 + c * cell, qy + 10 + r * cell, cell, cell)
    ctx.textAlign = lang === 'ar' ? 'right' : 'left'
    const tx = lang === 'ar' ? w - pad : pad
    ctx.fillStyle = '#fff'; ctx.font = `600 ${34 * k}px ${BODY}`; ctx.direction = 'ltr'
    ctx.fillText(opts.phone, tx, y - 46 * k)
    ctx.fillStyle = GOLD; ctx.font = `500 ${30 * k}px ${BODY}`
    ctx.fillText('sirajumrah.com', tx, y)
    ctx.direction = lang === 'ar' ? 'rtl' : 'ltr'
    ctx.textAlign = 'center'
    y = qy - 40 * k
  } else {
    ctx.direction = 'ltr'; ctx.fillText(footer, cx, y); ctx.direction = lang === 'ar' ? 'rtl' : 'ltr'
    y -= 70 * k
  }

  // Call to action.
  const ctaH = 92 * k
  y -= ctaH
  pill(ctx, cx, y, t.cta, `700 ${44 * k}px ${HEAD}`, MAROON, '#fff', 64, ctaH)
  ctx.textBaseline = 'alphabetic'

  // Points, one line each.
  ctx.font = `500 ${36 * k}px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.92)'
  const pts = format === 'square' ? t.points.slice(0, 2) : t.points
  y -= 44 * k
  for (const p of [...pts].reverse()) { y -= 54 * k; ctx.fillText(`•  ${p}`, cx, y + 40 * k) }

  // Dates and, if chosen, the price.
  y -= 40 * k
  const dateText = ad.price && lang === 'ar' ? `${t.dates}  ·  ${ad.price}` : t.dates
  const chipH = 70 * k
  y -= chipH
  pill(ctx, cx, y, dateText, `600 ${36 * k}px ${BODY}`, GOLD, GREEN, 36, chipH)
  ctx.textBaseline = 'alphabetic'

  // Sub line, headline and the small line above it.
  ctx.font = `500 ${40 * k}px ${BODY}`; ctx.fillStyle = 'rgba(255,255,255,.9)'
  const subLines = wrap(ctx, t.sub, w - pad * 2, 2)
  y -= 34 * k
  for (const line of [...subLines].reverse()) { ctx.fillText(line, cx, y); y -= 54 * k }
  const headSize = (format === 'story' ? 104 : 92) * k
  ctx.font = `700 ${headSize}px ${HEAD}`; ctx.fillStyle = '#fff'
  const headLines = wrap(ctx, t.headline, w - pad * 2, 3)
  y -= 14 * k
  for (const line of [...headLines].reverse()) { ctx.fillText(line, cx, y); y -= headSize * 1.18 }
  ctx.font = `600 ${38 * k}px ${BODY}`; ctx.fillStyle = GOLD
  ctx.fillText(t.kicker, cx, y + 10 * k)
}

export function AdStudio({ input, photos, trips }: Props) {
  const [showPrice, setShowPrice] = useState(false)
  const ads = useMemo(() => adAngles({ ...input, showPrice }), [input, showPrice])
  const [angle, setAngle] = useState<AdAngle>(ads[0].angle)
  const ad = ads.find((a) => a.angle === angle) ?? ads[0]
  const [format, setFormat] = useState<Format>('story')
  const [lang, setLang] = useState<Lang>('ar')
  const [qr, setQr] = useState(true)
  const [own, setOwn] = useState<Photo[]>([])
  const all = [...own, ...photos]
  const [photoKey, setPhotoKey] = useState<string>('')
  const photo = all.find((p) => p.key === (photoKey || ad.photo)) ?? all[0]
  const [caption, setCaption] = useState<'whatsapp' | 'instagram' | 'english'>('whatsapp')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const link = `${input.site}/register?trip=${encodeURIComponent(input.trip.id)}`

  useEffect(() => {
    if (!canvas.current || !photo) return
    let stale = false
    setBusy(true)
    draw(canvas.current, ad, lang, format, photo.src, { qr, phone: input.phone, link }).catch(() => {}).finally(() => { if (!stale) setBusy(false) })
    return () => { stale = true }
  }, [ad, lang, format, photo, qr, input.phone, link])

  const fileName = `siraj-${input.trip.id}-${ad.angle}-${format}${lang === 'en' ? '-en' : ''}.png`
  const blob = () => new Promise<Blob>((resolve, reject) => canvas.current?.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png'))
  const text = ad[caption]
  const download = async () => {
    const url = URL.createObjectURL(await blob())
    const a = document.createElement('a'); a.href = url; a.download = fileName; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const share = async () => {
    const file = new File([await blob()], fileName, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text }) } catch { /* the person closed the share sheet */ }
    } else await download()
  }
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* blocked */ } }
  const addPhoto = (file?: File) => {
    if (!file) return
    const p = { key: `own-${Date.now()}`, src: URL.createObjectURL(file), label: 'صورتك' }
    setOwn((cur) => [p, ...cur]); setPhotoKey(p.key)
  }

  return (
    <div className="ad-studio">
      {trips.length > 1 && (
        <nav className="adm-trips" aria-label="الرحلة">
          {trips.map((t) => <a key={t.id} className="chip" href={`/admin/ads?trip=${encodeURIComponent(t.id)}`} aria-current={t.id === input.trip.id ? 'true' : undefined}>{t.label}</a>)}
        </nav>
      )}

      <div className="ad-layout">
        <div className="ad-preview">
          <canvas ref={canvas} className={`fmt-${format}${busy ? ' busy' : ''}`} aria-label="معاينة الإعلان" />
          <div className="ad-actions">
            <button type="button" className="btn" onClick={share}><AdmIcon name="chat" size={18} />مشاركة</button>
            <button type="button" className="back" onClick={download}><AdmIcon name="download" size={18} />تحميل الصورة</button>
          </div>
        </div>

        <div className="ad-controls">
          <h3>نوع الإعلان</h3>
          <div className="chips">
            {ads.map((a) => <button key={a.angle} type="button" className="chip" aria-pressed={a.angle === ad.angle} onClick={() => { setAngle(a.angle); setPhotoKey('') }}>{ANGLE_NAMES[a.angle]}</button>)}
          </div>
          {ad.angle === 'urgent' && <p className="reg-hint">ظهر لأن {input.seatsLeft <= 15 ? `المقاعد الباقية ${input.seatsLeft}` : 'موعد التسجيل قريب'}.</p>}

          <h3>المقاس</h3>
          <div className="chips">
            {(Object.keys(SIZES) as Format[]).map((f) => <button key={f} type="button" className="chip" aria-pressed={f === format} onClick={() => setFormat(f)}>{SIZES[f].label} <small dir="ltr">{SIZES[f].hint}</small></button>)}
          </div>

          <h3>اللغة</h3>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
            <button type="button" className="chip" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
          </div>

          <h3>الصورة</h3>
          <div className="ad-photos">
            {all.map((p) => (
              <button key={p.key} type="button" aria-pressed={p.key === photo?.key} onClick={() => setPhotoKey(p.key)} title={p.label}>
                <img src={p.src} alt={p.label} />
              </button>
            ))}
            <label className="ad-photo-add" title="صورة من جهازك">
              <AdmIcon name="plus" size={22} /><span>من جهازك</span>
              <input type="file" accept="image/*" onChange={(e) => { addPhoto(e.target.files?.[0]); e.target.value = '' }} />
            </label>
          </div>

          <div className="ad-toggles">
            <label className="adm-check"><input type="checkbox" checked={qr} onChange={(e) => setQr(e.target.checked)} /> <span>رمز QR للتسجيل</span></label>
            <label className="adm-check"><input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} /> <span>إظهار السعر</span></label>
          </div>

          <h3>النص المرافق</h3>
          <div className="chips">
            <button type="button" className="chip" aria-pressed={caption === 'whatsapp'} onClick={() => setCaption('whatsapp')}>واتساب</button>
            <button type="button" className="chip" aria-pressed={caption === 'instagram'} onClick={() => setCaption('instagram')}>إنستجرام وفيسبوك</button>
            <button type="button" className="chip" aria-pressed={caption === 'english'} onClick={() => setCaption('english')}>English</button>
          </div>
          <pre className="msg-preview ad-caption" dir={caption === 'english' ? 'ltr' : 'rtl'}>{text}</pre>
          <button type="button" className="back btool wide-btn" onClick={copy}><AdmIcon name="docs" size={18} /><span>{copied ? 'تم النسخ ✓' : 'انسخ النص'}</span></button>
        </div>
      </div>
    </div>
  )
}
