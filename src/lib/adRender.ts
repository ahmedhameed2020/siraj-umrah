// Draws the luxury ad templates on a canvas, in the browser. Canvas (not a page screenshot) so the
// image comes out the same on every phone, Safari included, and Arabic is shaped by the browser.
import qrcode from 'qrcode-generator'
import { QUIZ, SERIES, type AdFacts, type Template } from './ads'

export type Format = 'story' | 'post'
export const SIZES: Record<Format, { w: number; h: number }> = { story: { w: 1080, h: 1920 }, post: { w: 1080, h: 1350 } }

export const FONTS_URL = 'https://fonts.googleapis.com/css2?family=Aref+Ruqaa:wght@700&family=Amiri:wght@400;700&family=Reem+Kufi:wght@700&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=El+Messiri:wght@500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap'
const RUQAA = '"Aref Ruqaa", serif', AMIRI = '"Amiri", serif', KUFI = '"Reem Kufi", sans-serif'
const SERIF = '"Cormorant Garamond", serif', HEAD = '"El Messiri", sans-serif', BODY = '"IBM Plex Sans Arabic", sans-serif'

const GOLD = ['#F6E3A8', '#D9B45A', '#A77B25']
const MAROON = '#6E1433', GREEN = '#14402F', IVORY = '#F7F1E4'

type Ctx = CanvasRenderingContext2D
interface Scene { c: Ctx; w: number; h: number; f: AdFacts; ar: boolean; story: boolean; photo: HTMLImageElement; emblem: HTMLImageElement; qr: boolean; part: number }

/** Makes sure the fonts' stylesheet is on the page and has loaded, so the browser knows the fonts exist. */
function fontSheet() {
  let link = document.querySelector<HTMLLinkElement>(`link[href="${FONTS_URL}"]`)
  if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.href = FONTS_URL; document.head.appendChild(link) }
  if (link.sheet) return Promise.resolve()
  const el = link
  return new Promise<void>((resolve) => {
    const done = () => resolve()
    el.addEventListener('load', done, { once: true }); el.addEventListener('error', done, { once: true })
    setTimeout(done, 5000)
  })
}

export async function loadFonts() {
  await fontSheet()
  const sample = 'لبيك عمرة Aa 18'
  // allSettled: one font failing must not stop the wait for the others.
  await Promise.allSettled([
    `700 40px ${RUQAA}`, `400 40px ${AMIRI}`, `700 40px ${AMIRI}`, `700 40px ${KUFI}`, `600 40px ${SERIF}`, `italic 600 40px ${SERIF}`, `500 40px ${SERIF}`,
    `600 40px ${HEAD}`, `700 40px ${HEAD}`, `400 40px ${BODY}`, `500 40px ${BODY}`, `600 40px ${BODY}`,
  ].map((font) => document.fonts.load(font, sample)))
}

export const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image(); img.decoding = 'async'; img.onload = () => resolve(img); img.onerror = reject; img.src = src
})

// ---------- drawing helpers ----------

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) { c.beginPath(); c.roundRect(x, y, w, h, r) }

/** Draws the image to fill the box, cropped, keeping the chosen point of the photo in view. */
function cover(c: Ctx, img: HTMLImageElement | HTMLCanvasElement, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5) {
  const iw = img.width, ih = img.height
  const s = Math.max(w / iw, h / ih)
  const sw = w / s, sh = h / s
  c.drawImage(img, (iw - sw) * fx, (ih - sh) * fy, sw, sh, x, y, w, h)
}

/** A soft blurred copy of a picture, made by shrinking and enlarging it (works where canvas filters do not). */
function blurred(img: HTMLImageElement | HTMLCanvasElement, w: number, h: number, fx: number, fy: number) {
  const small = document.createElement('canvas'); small.width = Math.max(8, Math.round(w / 14)); small.height = Math.max(8, Math.round(h / 14))
  const sc = small.getContext('2d')!; sc.imageSmoothingQuality = 'high'; cover(sc, img, 0, 0, small.width, small.height, fx, fy)
  const big = document.createElement('canvas'); big.width = w; big.height = h
  const bc = big.getContext('2d')!; bc.imageSmoothingQuality = 'high'; bc.drawImage(small, 0, 0, w, h)
  return big
}

interface T { size: number; fam: string; weight?: number | string; italic?: boolean; color?: string | CanvasGradient; align?: CanvasTextAlign; dir?: CanvasDirection; max?: number; shadow?: [string, number]; track?: number }
const font = (o: T, size = o.size) => `${o.italic ? 'italic ' : ''}${o.weight ?? 400} ${size}px ${o.fam}`

/** Writes one line; shrinks it to fit `max` if needed. Returns the width drawn. */
function txt(s: Scene, text: string, x: number, y: number, o: T) {
  const { c } = s
  c.save()
  c.direction = o.dir ?? (s.ar ? 'rtl' : 'ltr')
  c.textAlign = o.align ?? 'center'
  c.textBaseline = 'alphabetic'
  let size = o.size
  c.font = font(o, size)
  if (o.max) while (c.measureText(text).width + (o.track ?? 0) * text.length > o.max && size > o.size * 0.55) { size -= 1; c.font = font(o, size) }
  c.fillStyle = o.color ?? '#fff'
  if (o.shadow) { c.shadowColor = o.shadow[0]; c.shadowBlur = o.shadow[1]; c.shadowOffsetY = o.shadow[1] / 4 }
  let width: number
  if (o.track) {
    // Letter spacing, drawn by hand (Latin labels only).
    width = [...text].reduce((a, ch) => a + c.measureText(ch).width + o.track!, -o.track)
    let cx = c.textAlign === 'center' ? x - width / 2 : (c.textAlign === 'right' || (c.textAlign === 'start' && c.direction === 'rtl') || (c.textAlign === 'end' && c.direction === 'ltr')) ? x - width : x
    c.textAlign = 'left'; c.direction = 'ltr'
    for (const ch of text) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + o.track }
  } else { width = c.measureText(text).width; c.fillText(text, x, y) }
  c.restore()
  return width
}

/** Splits text into lines no wider than `max`. */
function wrap(s: Scene, text: string, max: number, o: T, lines = 2): string[] {
  const { c } = s
  c.save(); c.font = font(o)
  const out: string[] = []; let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (c.measureText(next).width > max && line) { out.push(line); line = word } else line = next
  }
  if (line) out.push(line)
  c.restore()
  if (out.length > lines) return [...out.slice(0, lines - 1), out.slice(lines - 1).join(' ')]
  return out
}

function gold(c: Ctx, y0: number, y1: number) {
  const g = c.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, GOLD[0]); g.addColorStop(0.45, GOLD[1]); g.addColorStop(1, GOLD[2])
  return g
}

/** A rounded button with centred text. x is the button's centre. */
function pill(s: Scene, text: string, cx: number, cy: number, o: { size: number; fam: string; weight?: number; fill: string | CanvasGradient; color: string; padX: number; h: number; stroke?: string }) {
  const { c } = s
  c.save(); c.font = `${o.weight ?? 700} ${o.size}px ${o.fam}`
  const w = c.measureText(text).width + o.padX * 2
  rr(c, cx - w / 2, cy - o.h / 2, w, o.h, o.h / 2)
  if (o.fill !== 'none') { c.fillStyle = o.fill; c.fill() }
  if (o.stroke) { c.lineWidth = 2.5; c.strokeStyle = o.stroke; c.stroke() }
  c.restore()
  txt(s, text, cx, cy + o.size * 0.36, { size: o.size, fam: o.fam, weight: o.weight ?? 700, color: o.color })
  return w
}
const pillWidth = (s: Scene, text: string, size: number, fam: string, padX: number, weight = 700) => { s.c.save(); s.c.font = `${weight} ${size}px ${fam}`; const w = s.c.measureText(text).width + padX * 2; s.c.restore(); return w }

/** The registration link as a QR code on a white card. */
function qr(s: Scene, x: number, y: number, size: number, color = GREEN, radius = 18) {
  const { c } = s
  const q = qrcode(0, 'M'); q.addData(s.f.link); q.make()
  const n = q.getModuleCount(), pad = size * 0.08, cell = (size - pad * 2) / n
  c.save(); rr(c, x, y, size, size, radius); c.fillStyle = '#fff'; c.fill(); c.fillStyle = color
  for (let r = 0; r < n; r++) for (let col = 0; col < n; col++) if (q.isDark(r, col)) c.fillRect(x + pad + col * cell, y + pad + r * cell, Math.ceil(cell), Math.ceil(cell))
  c.restore()
}

function emblem(s: Scene, cx: number, cy: number, d: number, ring?: string, square = false) {
  const { c } = s
  c.save()
  if (square) rr(c, cx - d / 2, cy - d / 2, d, d, d * 0.24); else { c.beginPath(); c.arc(cx, cy, d / 2, 0, Math.PI * 2) }
  c.fillStyle = '#fff'; c.fill(); c.clip()
  c.drawImage(s.emblem, cx - d / 2, cy - d / 2, d, d)
  c.restore()
  if (ring) { c.save(); if (square) rr(c, cx - d / 2, cy - d / 2, d, d, d * 0.24); else { c.beginPath(); c.arc(cx, cy, d / 2, 0, Math.PI * 2) } c.lineWidth = 3; c.strokeStyle = ring; c.stroke(); c.restore() }
}

/**
 * The campaign's mark and name side by side, centred on cx (or starting at cx when align is 'start').
 * Returns the lockup's width.
 */
function brand(s: Scene, cx: number, cy: number, o: { d: number; size: number; color: string | CanvasGradient; ring?: string; gap?: number; align?: 'center' | 'start'; square?: boolean; sub?: { text: string; color: string; size: number } }) {
  const { c } = s
  const gap = o.gap ?? o.d * 0.28
  c.save(); c.font = `700 ${o.size}px ${HEAD}`; const nameW = c.measureText(s.f.brand).width
  let subW = 0; if (o.sub) { c.font = `500 ${o.sub.size}px ${BODY}`; subW = c.measureText(o.sub.text).width }
  c.restore()
  const textW = Math.max(nameW, subW)
  const total = o.d + gap + textW
  // In Arabic the mark sits on the right of the name; in English on the left.
  const left = o.align === 'start' ? (s.ar ? cx - total : cx) : cx - total / 2
  const markX = s.ar ? left + total - o.d / 2 : left + o.d / 2
  emblem(s, markX, cy, o.d, o.ring, o.square)
  const textX = s.ar ? left + textW : left + o.d + gap
  const nameY = o.sub ? cy - o.sub.size * 0.15 : cy + o.size * 0.34
  txt(s, s.f.brand, textX, nameY, { size: o.size, fam: HEAD, weight: 700, color: o.color, align: s.ar ? 'right' : 'left' })
  if (o.sub) txt(s, o.sub.text, textX, cy + o.sub.size * 1.15, { size: o.sub.size, fam: BODY, weight: 500, color: o.sub.color, align: s.ar ? 'right' : 'left' })
  return total
}

/** The phone number and site, phone always left-to-right. */
function contact(s: Scene, x: number, y: number, o: { align: CanvasTextAlign; phone: number; site: number; color: string; siteColor: string }) {
  txt(s, s.f.phone, x, y, { size: o.phone, fam: BODY, weight: 600, color: o.color, align: o.align, dir: 'ltr' })
  txt(s, s.f.site, x, y + o.site * 1.45, { size: o.site, fam: BODY, weight: 500, color: o.siteColor, align: o.align, dir: 'ltr' })
}

/** Left/right edge helpers: `start(x)` is x pixels in from the reading start, `end(x)` from the reading end. */
const start = (s: Scene, x: number) => (s.ar ? s.w - x : x)
const end = (s: Scene, x: number) => (s.ar ? x : s.w - x)
const alignStart = (s: Scene): CanvasTextAlign => (s.ar ? 'right' : 'left')
const alignEnd = (s: Scene): CanvasTextAlign => (s.ar ? 'left' : 'right')

// Paths are made on first use: this module is also imported on the server, where Path2D does not exist.
function kaaba(c: Ctx, cx: number, cy: number, size: number) {
  c.save(); c.translate(cx - size / 2, cy - size / 2); c.scale(size / 40, size / 40)
  c.fillStyle = '#141414'; c.fill(new Path2D('M8 13 20 8l12 5v17l-12 5-12-5z'))
  c.fillStyle = GOLD[1]; c.fill(new Path2D('M8 17.5l12 5 12-5v2.4l-12 5-12-5z')); c.fill(new Path2D('M23.5 26.6l3.5-1.4v6.2l-3.5 1.4z'))
  c.restore()
}

// ---------- the templates ----------

/** 1 — Royal: the Haram at night between bands of deep navy, a double gold frame, calligraphy in gold. */
function royal(s: Scene) {
  const { c, w, h, f, ar, story } = s
  const NAVY = '#040A1C'
  c.fillStyle = NAVY; c.fillRect(0, 0, w, h)
  const py = story ? 600 : 256, ph = story ? 860 : 675
  cover(c, s.photo, 0, py, w, ph, 0.5, 0.85)
  const g = c.createLinearGradient(0, py, 0, py + ph)
  g.addColorStop(0, NAVY); g.addColorStop(0.16, 'rgba(4,10,28,0)'); g.addColorStop(0.75, 'rgba(4,10,28,0)'); g.addColorStop(1, NAVY)
  c.fillStyle = g; c.fillRect(0, py - 1, w, ph + 2)

  // Frame and corners.
  c.save(); c.strokeStyle = 'rgba(217,180,90,.85)'; c.lineWidth = 2; c.strokeRect(34, 34, w - 68, h - 68)
  c.strokeStyle = 'rgba(217,180,90,.45)'; c.lineWidth = 1; c.strokeRect(45, 45, w - 90, h - 90)
  c.strokeStyle = GOLD[1]; c.lineWidth = 3.5
  for (const [x, y, dx, dy] of [[24, 24, 1, 1], [w - 24, 24, -1, 1], [24, h - 24, 1, -1], [w - 24, h - 24, -1, -1]]) {
    c.beginPath(); c.moveTo(x + 50 * dx, y); c.lineTo(x, y); c.lineTo(x, y + 50 * dy); c.stroke()
  }
  c.restore()

  // The campaign, large, at the top.
  const top = story ? 150 : 104
  brand(s, w / 2, top, { d: story ? 96 : 80, size: story ? 46 : 40, color: gold(c, top - 24, top + 24), ring: GOLD[1] })

  // Headline and line under it.
  const hy = story ? 410 : 330
  if (ar) txt(s, 'لبيك اللهم عمرة', w / 2, hy, { size: story ? 150 : 138, fam: RUQAA, weight: 700, color: gold(c, hy - 130, hy + 20), max: w - 160, shadow: ['rgba(0,0,0,.5)', 18] })
  else txt(s, 'Labbayk Allahumma Umrah', w / 2, hy - 10, { size: story ? 92 : 84, fam: SERIF, weight: 600, italic: true, color: gold(c, hy - 90, hy), max: w - 170 })
  const oy = hy + (story ? 56 : 48)
  c.save(); c.strokeStyle = GOLD[1]; c.lineWidth = 1.5
  for (const dir of [-1, 1]) { const gl = c.createLinearGradient(w / 2 + dir * 30, 0, w / 2 + dir * 190, 0); gl.addColorStop(0, GOLD[1]); gl.addColorStop(1, 'rgba(217,180,90,0)'); c.strokeStyle = gl; c.beginPath(); c.moveTo(w / 2 + dir * 28, oy); c.lineTo(w / 2 + dir * 190, oy); c.stroke() }
  c.fillStyle = GOLD[1]; c.beginPath(); c.moveTo(w / 2, oy - 10); c.lineTo(w / 2 + 10, oy); c.lineTo(w / 2, oy + 10); c.lineTo(w / 2 - 10, oy); c.fill()
  c.restore()
  txt(s, ar ? 'من الدوحة إلى بيت الله الحرام' : 'From Doha to the House of Allah', w / 2, oy + (story ? 78 : 68), { size: story ? 50 : 44, fam: ar ? AMIRI : SERIF, weight: ar ? 400 : 500, color: '#F3EBD6', shadow: ['rgba(0,0,0,.6)', 12], max: w - 200 })

  // Facts, call to action and licence at the bottom.
  const lic = h - (story ? 110 : 96)
  const cta = lic - (story ? 120 : 96)
  const fb = cta - (story ? 104 : 86), ft = fb - (story ? 150 : 128)
  const facts: [string, string][] = [
    [ar ? 'الموعد' : 'Dates', f.dates],
    [ar ? 'الوجهة' : 'Destination', f.cities],
    f.price ? [ar ? 'السعر' : 'Price', f.price] : [ar ? 'السفر' : 'Travel', ar ? 'برًّا من الدوحة' : 'By road from Doha'],
  ]
  c.save(); c.strokeStyle = 'rgba(217,180,90,.5)'; c.lineWidth = 1.2
  c.beginPath(); c.moveTo(90, ft); c.lineTo(w - 90, ft); c.moveTo(90, fb); c.lineTo(w - 90, fb); c.stroke()
  const colW = (w - 180) / 3
  c.strokeStyle = 'rgba(217,180,90,.35)'
  for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(90 + colW * i, ft + 26); c.lineTo(90 + colW * i, fb - 26); c.stroke() }
  c.restore()
  facts.forEach(([label, value], i) => {
    const cx = ar ? w - 90 - colW * (i + 0.5) : 90 + colW * (i + 0.5)
    txt(s, label, cx, ft + (fb - ft) * 0.4, { size: story ? 26 : 23, fam: BODY, weight: 500, color: GOLD[1] })
    txt(s, value, cx, ft + (fb - ft) * 0.78, { size: story ? 38 : 34, fam: HEAD, weight: 600, color: '#fff', max: colW - 24 })
  })
  if (f.badge) pill(s, f.badge, w / 2, ft - (story ? 64 : 50), { size: story ? 32 : 28, fam: HEAD, fill: 'rgba(4,10,28,.7)', stroke: GOLD[1], color: GOLD[0], padX: 30, h: story ? 64 : 56 })

  const btnText = ar ? 'احجز مقعدك' : 'Book your seat'
  const bh = story ? 86 : 76, bs = story ? 40 : 36
  const bw = pillWidth(s, btnText, bs, HEAD, 48)
  pill(s, btnText, start(s, 90 + bw / 2), cta, { size: bs, fam: HEAD, fill: gold(c, cta - bh / 2, cta + bh / 2), color: '#1A1305', padX: 48, h: bh })
  const qs = story ? 150 : 124
  let cx = end(s, 90)
  if (s.qr) { qr(s, ar ? 90 : w - 90 - qs, cta - qs / 2, qs, '#040A1C', 14); cx = end(s, 90 + qs + 22) }
  contact(s, cx, cta - 4, { align: alignEnd(s), phone: story ? 38 : 34, site: story ? 25 : 22, color: '#fff', siteColor: GOLD[1] })
  txt(s, f.license, w / 2, lic, { size: story ? 24 : 21, fam: BODY, weight: 500, color: 'rgba(243,235,214,.78)', max: w - 180 })
}

/** 2 — Glass: the Kaaba at dawn, a frosted card holding the facts. */
function glass(s: Scene) {
  const { c, w, h, f, ar, story } = s
  const DEEP = '#2B140B'
  const ph = story ? 1400 : h
  c.fillStyle = DEEP; c.fillRect(0, 0, w, h)
  // In the post the photo is drawn a little larger and higher so the Kaaba clears the card.
  if (story) cover(c, s.photo, 0, 0, w, ph, 0.5, 0.6); else cover(c, s.photo, 0, -260, w, h + 260, 0.5, 0.6)
  const g = c.createLinearGradient(0, 0, 0, ph)
  g.addColorStop(0, 'rgba(255,246,235,.42)'); g.addColorStop(0.38, 'rgba(255,246,235,0)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, story ? DEEP : 'rgba(30,15,10,.6)')
  c.fillStyle = g; c.fillRect(0, 0, w, ph)

  // Brand in a light pill, then the headline in deep maroon over the bright sky.
  const by = story ? 140 : 96
  c.save(); c.font = `700 ${story ? 42 : 38}px ${HEAD}`
  const bw = (story ? 72 : 64) + 18 + c.measureText(f.brand).width + 56
  c.restore()
  rr(c, w / 2 - bw / 2, by - (story ? 52 : 46), bw, story ? 104 : 92, 60); c.fillStyle = 'rgba(255,255,255,.72)'; c.fill()
  brand(s, w / 2, by, { d: story ? 72 : 64, size: story ? 42 : 38, color: MAROON, gap: 18 })

  const ky = by + (story ? 140 : 118)
  txt(s, f.tripName, w / 2, ky, { size: story ? 34 : 30, fam: HEAD, weight: 600, color: '#8A5A1E', max: w - 200 })
  const head = { size: story ? 124 : 112, fam: ar ? KUFI : SERIF, weight: 700, color: '#4A0E22' }
  const lines = wrap(s, f.seasonLine, w - 180, head)
  lines.forEach((line, i) => txt(s, line, w / 2, ky + (story ? 140 : 124) + i * head.size * 1.08, { ...head, max: w - 160 }))

  // The frosted card.
  const cw = w - 120, chh = story ? 470 : 410
  const cy = h - (story ? 110 : 60) - chh, cx0 = 60
  if (f.badge) pill(s, f.badge, w / 2, cy - (story ? 60 : 50), { size: story ? 32 : 28, fam: HEAD, fill: gold(c, cy - 90, cy - 20), color: '#2A1606', padX: 30, h: story ? 64 : 56 })
  c.save(); rr(c, cx0, cy, cw, chh, 40); c.clip()
  // What lies behind the card, blurred.
  const behind = document.createElement('canvas'); behind.width = w; behind.height = h
  const bc = behind.getContext('2d')!; bc.drawImage(c.canvas, 0, 0)
  const crop = document.createElement('canvas'); crop.width = cw; crop.height = chh
  crop.getContext('2d')!.drawImage(behind, cx0, cy, cw, chh, 0, 0, cw, chh)
  c.drawImage(blurred(crop, cw, chh, 0.5, 0.5), cx0, cy)
  c.fillStyle = 'rgba(38,18,10,.46)'; c.fillRect(cx0, cy, cw, chh)
  c.restore()
  rr(c, cx0, cy, cw, chh, 40); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,255,255,.38)'; c.stroke()

  const pad = 48, qs = s.qr ? (story ? 220 : 196) : 0
  const gridW = cw - pad * 2 - (qs ? qs + 34 : 0)
  const facts: [string, string][] = [
    [ar ? 'الموعد' : 'Dates', f.dates], [ar ? 'المدة' : 'Duration', f.length],
    [ar ? 'الوجهة' : 'Destination', f.cities], f.price ? [ar ? 'السعر' : 'Price', f.price] : [ar ? 'السكن' : 'Hotel', ar ? 'قريب من الحرم' : 'Near the Haram'],
  ]
  const rowH = story ? 118 : 104, colW = gridW / 2
  facts.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2)
    const x = ar ? cx0 + cw - pad - col * colW : cx0 + pad + col * colW
    const y = cy + pad + row * rowH
    txt(s, label, x, y + 24, { size: story ? 25 : 22, fam: BODY, weight: 500, color: 'rgba(255,255,255,.8)', align: alignStart(s) })
    txt(s, value, x, y + (story ? 72 : 66), { size: story ? 38 : 34, fam: HEAD, weight: 600, color: '#fff', align: alignStart(s), max: colW - 20 })
  })
  const btY = cy + chh - pad - (story ? 44 : 38)
  const btn = ar ? 'سجّل الآن' : 'Register now'
  const btw = pillWidth(s, btn, story ? 38 : 34, HEAD, 44)
  const btx = ar ? cx0 + cw - pad - btw / 2 : cx0 + pad + btw / 2
  pill(s, btn, btx, btY, { size: story ? 38 : 34, fam: HEAD, fill: MAROON, color: '#fff', padX: 44, h: story ? 84 : 76 })
  const phoneX = ar ? cx0 + cw - pad - btw - 28 : cx0 + pad + btw + 28
  txt(s, f.phone, phoneX, btY + 12, { size: story ? 34 : 31, fam: BODY, weight: 600, color: '#fff', align: alignStart(s), dir: 'ltr', max: gridW - btw - 30 })
  if (qs) {
    const qx = ar ? cx0 + pad : cx0 + cw - pad - qs, qy = cy + (chh - qs - 34) / 2
    qr(s, qx, qy, qs, GREEN, 22)
    txt(s, ar ? 'امسح للتسجيل' : 'Scan to register', qx + qs / 2, qy + qs + 30, { size: story ? 22 : 20, fam: BODY, weight: 600, color: '#fff' })
  }
  if (story) txt(s, f.license, w / 2, h - 56, { size: 24, fam: BODY, weight: 500, color: 'rgba(255,240,220,.75)', max: w - 160 })
}

/** 3 — Arch: ivory paper with a faint pattern, the Prophet's Mosque through a mihrab window. */
function arch(s: Scene) {
  const { c, w, h, f, ar, story } = s
  c.fillStyle = IVORY; c.fillRect(0, 0, w, h)
  // Faint interlocking circles.
  c.save(); c.strokeStyle = 'rgba(169,132,44,.10)'; c.lineWidth = 1.5
  for (let y = 0; y < h + 80; y += 80) for (let x = 0; x < w + 80; x += 80) { c.beginPath(); c.arc(x, y, 40, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(x + 40, y + 40, 40, 0, Math.PI * 2); c.stroke() }
  c.restore()

  const footH = story ? 170 : (s.qr ? 150 : 118)
  const bt = story ? 120 : 82
  brand(s, w / 2, bt, { d: story ? 92 : 76, size: story ? 48 : 42, color: GREEN, square: true, gap: 20 })

  const wx = 150, ww = w - 300, wy = story ? 230 : 160, wh = story ? 1000 : 680
  const path = () => { c.beginPath(); c.moveTo(wx, wy + ww / 2); c.arc(wx + ww / 2, wy + ww / 2, ww / 2, Math.PI, 0); c.lineTo(wx + ww, wy + wh - 18); c.quadraticCurveTo(wx + ww, wy + wh, wx + ww - 18, wy + wh); c.lineTo(wx + 18, wy + wh); c.quadraticCurveTo(wx, wy + wh, wx, wy + wh - 18); c.closePath() }
  c.save(); c.shadowColor = 'rgba(60,40,10,.28)'; c.shadowBlur = 50; c.shadowOffsetY = 22; path(); c.fillStyle = '#ddd'; c.fill(); c.restore()
  c.save(); path(); c.clip(); cover(c, s.photo, wx, wy, ww, wh, 0.58, 0.6); c.restore()
  // Gold outline set a little away from the window.
  c.save(); c.strokeStyle = '#C9A24E'; c.lineWidth = 3
  const o = 14
  c.beginPath(); c.moveTo(wx - o, wy + ww / 2); c.arc(wx + ww / 2, wy + ww / 2, ww / 2 + o, Math.PI, 0); c.lineTo(wx + ww + o, wy + wh + o); c.lineTo(wx - o, wy + wh + o); c.closePath(); c.stroke()
  c.restore()
  if (f.badge) pill(s, f.badge, w / 2, wy + wh + o, { size: story ? 32 : 28, fam: HEAD, fill: MAROON, color: '#fff', padX: 30, h: story ? 66 : 58 })

  const ty = wy + wh + (story ? 120 : 96) + (f.badge ? 16 : 0)
  const kick = ar ? (f.cities.includes('المدينة') ? 'عمرة وزيارة' : 'عمرة برًّا') : (f.cities.includes('Madinah') ? 'Umrah & Ziyarah' : 'Umrah by road')
  txt(s, kick, w / 2, ty, { size: story ? 38 : 34, fam: ar ? AMIRI : SERIF, weight: ar ? 700 : 600, italic: !ar, color: '#A9842C' })
  const head = ar ? (f.cities.includes('المدينة') ? 'من الدوحة إلى الحرمين' : 'من الدوحة إلى بيت الله') : (f.cities.includes('Madinah') ? 'From Doha to the Two Holy Mosques' : 'From Doha to the House of Allah')
  txt(s, head, w / 2, ty + (story ? 104 : 90), { size: story ? 92 : 80, fam: ar ? KUFI : SERIF, weight: 700, color: MAROON, max: w - 140 })
  const row = [f.dates, f.price ?? f.cities, ar ? 'مشرف يرافقك' : 'A supervisor with you']
  const rs = story ? 31 : 28
  c.save(); c.font = `600 ${rs}px ${BODY}`
  const ws = row.map((r) => c.measureText(r).width + 48)
  c.restore()
  const total = ws.reduce((a, b) => a + b, 0)
  let x = ar ? w / 2 + total / 2 : w / 2 - total / 2
  const ry = ty + (story ? 180 : 156)
  row.forEach((r, i) => {
    const cx = ar ? x - ws[i] / 2 : x + ws[i] / 2
    txt(s, r, cx, ry, { size: rs, fam: BODY, weight: 600, color: GREEN })
    x = ar ? x - ws[i] : x + ws[i]
    if (i < row.length - 1) { c.fillStyle = '#C9A24E'; c.fillRect(x - 1, ry - rs, 2, rs + 8) }
  })
  if (story) txt(s, f.license, w / 2, ry + 80, { size: 25, fam: BODY, weight: 500, color: '#7A6A4E', max: w - 160 })

  // Green footer: button, phone and site, and the QR code.
  const fy = h - footH
  c.fillStyle = GREEN; c.fillRect(0, fy, w, footH)
  c.fillStyle = '#C9A24E'; c.fillRect(0, fy, w, 4)
  const mid = fy + footH / 2 + 2
  const btn = ar ? 'سجّل الآن' : 'Register now'
  const bs = story ? 38 : 32
  const bw = pillWidth(s, btn, bs, HEAD, 40)
  pill(s, btn, start(s, 70 + bw / 2), mid, { size: bs, fam: HEAD, fill: '#C9A24E', color: '#1A1305', padX: 40, h: story ? 84 : 70 })
  const qs = s.qr ? footH - 30 : 0
  if (qs) qr(s, ar ? 70 : w - 70 - qs, fy + 15, qs, GREEN, 12)
  contact(s, end(s, 70 + (qs ? qs + 24 : 0)), mid - 6, { align: alignEnd(s), phone: story ? 36 : 31, site: story ? 24 : 21, color: '#F3E7C6', siteColor: '#C9A24E' })
}

/** 4 — Umrah pass: the trip as a boarding pass under the Kaaba at dawn. */
function ticket(s: Scene) {
  const { c, w, h, f, ar, story } = s
  const BG = '#0F2A20'
  c.fillStyle = BG; c.fillRect(0, 0, w, h)
  const ph = story ? 1250 : Math.round(h * 0.62)
  cover(c, s.photo, 0, 0, w, ph, 0.5, 0.45)
  const g = c.createLinearGradient(0, 0, 0, ph)
  g.addColorStop(0, 'rgba(10,20,15,.55)'); g.addColorStop(0.35, 'rgba(10,20,15,0)'); g.addColorStop(0.7, 'rgba(15,42,32,.15)'); g.addColorStop(1, BG)
  c.fillStyle = g; c.fillRect(0, 0, w, ph)

  // The campaign first, then the headline.
  const top = story ? 140 : 100
  brand(s, start(s, 70), top, { d: story ? 84 : 72, size: story ? 42 : 36, color: '#fff', ring: GOLD[1], align: 'start' })
  const head = { size: story ? 112 : 92, fam: HEAD, weight: 700, color: '#fff', align: alignStart(s), shadow: ['rgba(0,0,0,.45)', 20] as [string, number] }
  const lines = ar ? ['تذكرتك إلى', 'بيت الله'] : ['Your pass to', 'the House of Allah']
  lines.forEach((l, i) => txt(s, l, start(s, 70), top + (story ? 190 : 156) + i * head.size * 1.12, { ...head, fam: ar ? HEAD : SERIF, weight: ar ? 700 : 600 }))
  if (f.badge) pill(s, f.badge, start(s, 70 + pillWidth(s, f.badge, story ? 32 : 28, HEAD, 30) / 2), top + (story ? 190 : 156) + head.size * 1.12 + (story ? 90 : 74), { size: story ? 32 : 28, fam: HEAD, fill: gold(c, 0, h), color: '#2A1606', padX: 30, h: story ? 64 : 56 })

  // The pass.
  const px = 60, pw = w - 120, phh = story ? 640 : 560
  const py = h - (story ? 150 : 70) - phh
  const stub = story ? 270 : 250
  c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 60; c.shadowOffsetY = 26; rr(c, px, py, pw, phh, 34); c.fillStyle = '#FBF6EA'; c.fill(); c.restore()
  const sx = ar ? px : px + pw - stub
  c.save(); rr(c, px, py, pw, phh, 34); c.clip(); c.fillStyle = MAROON; c.fillRect(sx, py, stub, phh); c.restore()
  // Tear line and notches.
  const tear = ar ? px + stub : px + pw - stub
  c.save(); c.setLineDash([10, 9]); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(tear, py + 30); c.lineTo(tear, py + phh - 30); c.stroke(); c.restore()
  c.fillStyle = BG; for (const y of [py, py + phh]) { c.beginPath(); c.arc(tear, y, 24, 0, Math.PI * 2); c.fill() }

  // Main part of the pass.
  const mx0 = ar ? px + stub : px, mw = pw - stub, pad = 44
  const mStart = ar ? mx0 + mw - pad : mx0 + pad, mEnd = ar ? mx0 + pad : mx0 + mw - pad
  const ty = py + (story ? 70 : 62)
  brand(s, mStart, ty - 10, { d: story ? 54 : 46, size: story ? 30 : 26, color: MAROON, align: 'start', gap: 12 })
  // Stamp.
  c.save(); c.translate(mEnd + (ar ? 62 : -62), ty + 18); c.rotate(-0.24)
  c.strokeStyle = 'rgba(110,20,51,.55)'; c.lineWidth = 2.5; c.beginPath(); c.arc(0, 0, 54, 0, Math.PI * 2); c.stroke(); c.lineWidth = 1.2; c.beginPath(); c.arc(0, 0, 47, 0, Math.PI * 2); c.stroke()
  c.restore()
  c.save(); c.translate(mEnd + (ar ? 62 : -62), ty + 18); c.rotate(-0.24)
  const stampScene = s
  txt(stampScene, ar ? 'عمرة' : 'UMRAH', 0, ar ? 4 : 2, { size: ar ? 34 : 22, fam: ar ? RUQAA : SERIF, weight: 700, color: 'rgba(110,20,51,.7)', track: ar ? 0 : 2 })
  txt(stampScene, f.hijriYear, 0, 28, { size: 16, fam: BODY, weight: 600, color: 'rgba(110,20,51,.7)' })
  c.restore()

  const ry = py + (story ? 250 : 215)
  const codeSize = story ? 80 : 72
  txt(s, 'DOH', mStart, ry, { size: codeSize, fam: SERIF, weight: 600, color: GREEN, align: alignStart(s), dir: 'ltr' })
  txt(s, ar ? 'الدوحة' : 'Doha', mStart, ry + 46, { size: story ? 30 : 27, fam: BODY, weight: 600, color: '#1E2A24', align: alignStart(s) })
  txt(s, 'MKH', mEnd, ry, { size: codeSize, fam: SERIF, weight: 600, color: GREEN, align: alignEnd(s), dir: 'ltr' })
  txt(s, f.destination, mEnd, ry + 46, { size: story ? 30 : 27, fam: BODY, weight: 600, color: '#1E2A24', align: alignEnd(s) })
  c.save(); c.font = `600 ${codeSize}px ${SERIF}`; const codeW = c.measureText('DOH').width; c.restore()
  const pathA = Math.min(mStart, mEnd) + codeW + 26, pathB = Math.max(mStart, mEnd) - codeW - 26, pathY = ry - codeSize * 0.33
  c.save(); c.setLineDash([12, 10]); c.strokeStyle = '#C9A24E'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(pathA, pathY); c.lineTo(pathB, pathY); c.stroke(); c.restore()
  const mid = (pathA + pathB) / 2
  c.beginPath(); c.arc(mid, pathY, 38, 0, Math.PI * 2); c.fillStyle = '#FBF6EA'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#C9A24E'; c.stroke()
  kaaba(c, mid, pathY, 46)

  const fy = ry + (story ? 96 : 84)
  c.save(); c.setLineDash([8, 7]); c.strokeStyle = '#D8C9A6'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(mx0 + pad, fy); c.lineTo(mx0 + mw - pad, fy); c.stroke(); c.restore()
  const fields: [string, string][] = ar
    ? [['الانطلاق', f.depart], ['العودة', f.back], ['الصعود', 'مقر الحملة'], ['الرحلة', 'عمرة برًّا'], ['المشرف', 'يرافقك دائمًا'], f.price ? ['السعر', f.price] : ['المقاعد', 'محدودة']]
    : [['Departure', f.depart], ['Return', f.back], ['Boarding', 'Campaign office'], ['Trip', 'Umrah by road'], ['Supervisor', 'Always with you'], f.price ? ['Price', f.price] : ['Seats', 'Limited']]
  const colW = (mw - pad * 2) / 3, rowH = story ? 118 : 104
  fields.forEach(([label, value], i) => {
    const col = i % 3, row = Math.floor(i / 3)
    const x = ar ? mx0 + mw - pad - col * colW : mx0 + pad + col * colW
    const y = fy + 44 + row * rowH
    txt(s, label, x, y, { size: story ? 24 : 21, fam: BODY, weight: 500, color: '#7C8A83', align: alignStart(s) })
    txt(s, value, x, y + (story ? 48 : 44), { size: story ? 34 : 30, fam: HEAD, weight: 600, color: GREEN, align: alignStart(s), max: colW - 14 })
  })

  // Stub: QR, call to action, phone.
  const scx = sx + stub / 2
  const qs = s.qr ? (story ? 190 : 170) : 0
  const blockH = qs + (qs ? 30 : 0) + 50 + 44
  let y = py + (phh - blockH) / 2
  if (qs) { qr(s, scx - qs / 2, y, qs, GREEN, 16); y += qs + 30 }
  txt(s, ar ? 'احجز الآن' : 'Book now', scx, y + 38, { size: story ? 38 : 34, fam: HEAD, weight: 700, color: '#fff', max: stub - 30 })
  txt(s, f.phone, scx, y + 88, { size: story ? 25 : 22, fam: BODY, weight: 600, color: '#fff', dir: 'ltr', max: stub - 24 })
  if (story) txt(s, f.license, w / 2, h - 70, { size: 25, fam: BODY, weight: 500, color: 'rgba(243,235,214,.75)', max: w - 160 })
}

/** 5 — Prayer: raised hands under the night sky, a single line of calligraphy. */
function dua(s: Scene) {
  const { c, w, h, f, ar, story } = s
  const NIGHT = '#05081A'
  c.fillStyle = NIGHT; c.fillRect(0, 0, w, h)
  const py = story ? 330 : 0, ph = story ? 1300 : h
  cover(c, s.photo, 0, py, w, ph, 0.4, 0.5)
  const g = c.createLinearGradient(0, py, 0, py + ph)
  if (story) { g.addColorStop(0, NIGHT); g.addColorStop(0.2, 'rgba(5,8,26,.1)'); g.addColorStop(0.7, 'rgba(5,8,26,.15)'); g.addColorStop(1, NIGHT) }
  else { g.addColorStop(0, 'rgba(5,8,26,.72)'); g.addColorStop(0.42, 'rgba(5,8,26,.1)'); g.addColorStop(0.58, 'rgba(5,8,26,.05)'); g.addColorStop(0.8, 'rgba(5,8,26,.84)'); g.addColorStop(1, 'rgba(5,8,26,.97)') }
  c.fillStyle = g; c.fillRect(0, py, w, ph)

  const ty = story ? 150 : 120
  txt(s, ar ? 'مقعدك في الحرم ينتظرك' : 'YOUR SEAT AT THE HARAM IS WAITING', w / 2, ty, { size: story ? 30 : 26, fam: ar ? HEAD : SERIF, weight: 600, color: 'rgba(243,220,151,.9)', track: ar ? 0 : 4, max: w - 160 })
  const hy = ty + (story ? 170 : 150)
  if (ar) txt(s, 'ودعوةٌ هناك… تنتظرك', w / 2, hy, { size: story ? 120 : 110, fam: RUQAA, weight: 700, color: gold(c, hy - 110, hy + 20), max: w - 140, shadow: ['rgba(0,0,0,.55)', 18] })
  else txt(s, 'A prayer awaits you there', w / 2, hy - 6, { size: story ? 90 : 82, fam: SERIF, weight: 600, italic: true, color: gold(c, hy - 80, hy), max: w - 150 })
  txt(s, ar ? `عمرة برًّا من الدوحة · ${f.dates}` : `Umrah by road from Doha · ${f.dates}`, w / 2, hy + (story ? 92 : 82), { size: story ? 44 : 40, fam: ar ? AMIRI : SERIF, weight: ar ? 400 : 500, color: 'rgba(255,255,255,.9)', max: w - 160, shadow: ['rgba(0,0,0,.6)', 12] })
  if (f.badge) pill(s, f.badge, w / 2, hy + (story ? 180 : 160), { size: story ? 30 : 27, fam: HEAD, fill: 'rgba(5,8,26,.55)', stroke: GOLD[1], color: GOLD[0], padX: 30, h: story ? 62 : 54 })

  // Bottom: the campaign, and how to register. The post puts them side by side; the story stacks them.
  const btn = ar ? 'سجّل الآن' : 'Register now'
  if (story) {
    const by = h - 400
    brand(s, w / 2, by, { d: 104, size: 46, color: gold(c, by - 44, by), ring: GOLD[1], sub: { text: f.licenseShort, color: 'rgba(255,255,255,.82)', size: 26 } })
    c.save(); c.strokeStyle = 'rgba(217,180,90,.45)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(160, by + 110); c.lineTo(w - 160, by + 110); c.stroke(); c.restore()
    const qs = s.qr ? 170 : 0, bs = 36, bw = pillWidth(s, btn, bs, HEAD, 34)
    c.save(); c.font = `600 34px ${BODY}`; const pw = c.measureText(f.phone).width; c.restore()
    const blockW = Math.max(bw, pw), gap = qs ? 40 : 0, total = qs + gap + blockW
    const left = w / 2 - total / 2, rowY = h - 175
    const blockX = ar ? left + blockW / 2 + (qs ? 0 : 0) : left + qs + gap + blockW / 2
    const qx = ar ? left + blockW + gap : left
    if (qs) qr(s, qx, rowY - qs / 2, qs, NIGHT, 16)
    pill(s, btn, qs ? blockX : w / 2, rowY - 34, { size: bs, fam: HEAD, fill: 'none', stroke: GOLD[1], color: GOLD[0], padX: 34, h: 74 })
    txt(s, f.phone, qs ? blockX : w / 2, rowY + 58, { size: 34, fam: BODY, weight: 600, color: '#fff', dir: 'ltr' })
    return
  }
  const by = h - 120
  brand(s, start(s, 76), by, { d: 86, size: 36, color: gold(c, by - 40, by), ring: GOLD[1], align: 'start', sub: { text: f.licenseShort, color: 'rgba(255,255,255,.82)', size: 22 } })
  const qs = s.qr ? 130 : 0
  if (qs) qr(s, ar ? 76 : w - 76 - qs, by - qs / 2 - 8, qs, NIGHT, 14)
  const ex = end(s, 76 + (qs ? qs + 26 : 0))
  const bs = 30, bw = pillWidth(s, btn, bs, HEAD, 32)
  pill(s, btn, ar ? ex + bw / 2 : ex - bw / 2, by - 28, { size: bs, fam: HEAD, fill: 'none', stroke: GOLD[1], color: GOLD[0], padX: 32, h: 62 })
  txt(s, f.phone, ex, by + 42, { size: 28, fam: BODY, weight: 600, color: '#fff', align: alignEnd(s), dir: 'ltr' })
}


/** Dark photo backdrop shared by the newer templates: the picture, then a wash so text always reads. */
function backdrop(s: Scene, tone: string, top = 0.55, bottom = 0.92, fx = 0.5, fy = 0.5) {
  const { c, w, h } = s
  c.fillStyle = tone; c.fillRect(0, 0, w, h)
  cover(c, s.photo, 0, 0, w, h, fx, fy)
  const g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, `rgba(4,12,9,${top})`); g.addColorStop(0.45, 'rgba(4,12,9,.25)'); g.addColorStop(1, `rgba(4,12,9,${bottom})`)
  c.fillStyle = g; c.fillRect(0, 0, w, h)
}

/** Bottom strip shared by the newer templates: brand on one side, how to book on the other. */
function footer(s: Scene, y: number) {
  const { c, w, story } = s
  c.save(); c.strokeStyle = 'rgba(217,180,90,.5)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(70, y - (story ? 90 : 76)); c.lineTo(w - 70, y - (story ? 90 : 76)); c.stroke(); c.restore()
  brand(s, start(s, 70), y, { d: story ? 78 : 66, size: story ? 34 : 30, color: '#fff', ring: GOLD[1], align: 'start', sub: { text: s.f.licenseShort, color: 'rgba(255,255,255,.75)', size: story ? 22 : 19 } })
  const qs = s.qr ? (story ? 140 : 118) : 0
  if (qs) qr(s, s.ar ? 70 : w - 70 - qs, y - qs / 2, qs, GREEN, 14)
  contact(s, end(s, 70 + (qs ? qs + 22 : 0)), y - 6, { align: alignEnd(s), phone: story ? 32 : 28, site: story ? 22 : 19, color: '#fff', siteColor: GOLD[1] })
}

/** 6 — Countdown: days until the bus leaves, in huge gold numerals, and how full the coach already is. */
function countdown(s: Scene) {
  const { c, w, h, f, ar, story } = s
  backdrop(s, '#06120E', 0.7, 0.95, 0.5, 0.7)
  const top = story ? 170 : 110
  txt(s, f.tripName, w / 2, top, { size: story ? 40 : 34, fam: HEAD, weight: 600, color: GOLD[0], max: w - 160 })
  txt(s, ar ? 'تنطلق الحافلة بعد' : 'The coach leaves in', w / 2, top + (story ? 90 : 72), { size: story ? 46 : 40, fam: ar ? AMIRI : SERIF, weight: 700, color: '#fff' })
  const ny = top + (story ? 470 : 360)
  const num = String(f.daysToGo)
  txt(s, num, w / 2, ny, { size: story ? 420 : 320, fam: SERIF, weight: 600, color: gold(c, ny - 330, ny), shadow: ['rgba(0,0,0,.5)', 30], dir: 'ltr' })
  txt(s, ar ? (f.daysToGo === 1 ? 'يوم' : f.daysToGo === 2 ? 'يومين' : f.daysToGo <= 10 ? 'أيام' : 'يومًا') : (f.daysToGo === 1 ? 'day' : 'days'), w / 2, ny + (story ? 120 : 96), { size: story ? 64 : 54, fam: HEAD, weight: 700, color: '#fff' })
  // How full the coach is (only once someone has booked: an empty bar sells nothing).
  if (f.seatsTotal > 0 && f.seatsTaken > 0) {
    const by = ny + (story ? 240 : 170), bw = w - 240, bx = 120, bh = story ? 26 : 22
    const share = Math.min(1, f.seatsTaken / f.seatsTotal)
    rr(c, bx, by, bw, bh, bh / 2); c.fillStyle = 'rgba(255,255,255,.18)'; c.fill()
    const fw = Math.max(bh, bw * share)
    rr(c, ar ? bx + bw - fw : bx, by, fw, bh, bh / 2); c.fillStyle = gold(c, by, by + bh); c.fill()
    const left = f.seatsTotal - f.seatsTaken
    txt(s, ar ? `اكتمل ${Math.round(share * 100)}٪ من المقاعد · بقي ${left}` : `${Math.round(share * 100)}% of seats taken · ${left} left`, w / 2, by + bh + (story ? 58 : 48), { size: story ? 34 : 30, fam: BODY, weight: 600, color: '#fff', max: w - 160 })
  }
  txt(s, f.dates + (ar ? ` · ${f.cities}` : ` · ${f.cities}`), w / 2, h - (story ? 330 : 230), { size: story ? 38 : 32, fam: HEAD, weight: 600, color: GOLD[0], max: w - 160 })
  footer(s, h - (story ? 150 : 100))
}

/** 7 — Route: the road from Doha drawn as a line of stops, the bus on its way. */
function route(s: Scene) {
  const { c, w, h, f, ar, story } = s
  backdrop(s, '#0B1E17', 0.75, 0.96, 0.5, 0.6)
  const top = story ? 160 : 100
  txt(s, ar ? 'خريطة رحلتك' : 'Your journey', w / 2, top, { size: story ? 40 : 34, fam: HEAD, weight: 600, color: GOLD[0] })
  txt(s, ar ? 'من الدوحة إلى بيت الله' : 'From Doha to the House of Allah', w / 2, top + (story ? 100 : 82), { size: story ? 82 : 64, fam: ar ? KUFI : SERIF, weight: 700, color: '#fff', max: w - 140, shadow: ['rgba(0,0,0,.5)', 16] })
  const stops = f.route
  const y0 = top + (story ? 240 : 170), y1 = h - (story ? 360 : 250)
  const step = (y1 - y0) / Math.max(1, stops.length - 1)
  const lx = start(s, 150)
  c.save(); c.setLineDash([14, 12]); c.strokeStyle = GOLD[1]; c.lineWidth = 5; c.beginPath(); c.moveTo(lx, y0); c.lineTo(lx, y1); c.stroke(); c.restore()
  stops.forEach((st, i) => {
    const y = y0 + i * step
    const big = i === 2
    c.beginPath(); c.arc(lx, y, big ? 34 : 22, 0, Math.PI * 2); c.fillStyle = big ? '#FBF6EA' : GREEN; c.fill(); c.lineWidth = 4; c.strokeStyle = GOLD[1]; c.stroke()
    if (big) kaaba(c, lx, y, 40)
    const tx = start(s, 150 + 70)
    txt(s, st.place, tx, y - 4, { size: story ? 50 : 42, fam: HEAD, weight: 700, color: '#fff', align: alignStart(s), max: w - 300 })
    txt(s, st.note, tx, y + (story ? 48 : 40), { size: story ? 30 : 26, fam: BODY, weight: 500, color: 'rgba(255,255,255,.82)', align: alignStart(s), max: w - 300 })
  })
  // The bus between the first two stops.
  const busY = y0 + step * 0.5
  c.save(); c.translate(lx, busY)
  rr(c, -30, -20, 60, 40, 10); c.fillStyle = GOLD[1]; c.fill()
  c.fillStyle = '#0B1E17'; c.fillRect(-22, -12, 18, 12); c.fillRect(4, -12, 18, 12)
  c.beginPath(); c.arc(-16, 22, 7, 0, Math.PI * 2); c.arc(16, 22, 7, 0, Math.PI * 2); c.fill()
  c.restore()
  footer(s, h - (story ? 150 : 100))
}

/** 8 — Quiz: one easy question for a WhatsApp status; people answer in reply, which starts a conversation. */
function quiz(s: Scene) {
  const { c, w, h, ar, story } = s
  const item = QUIZ[s.part % QUIZ.length]
  backdrop(s, '#0A0F1E', 0.82, 0.9, 0.5, 0.5)
  const top = story ? 210 : 130
  pill(s, ar ? 'سؤال اليوم' : 'Question of the day', w / 2, top, { size: story ? 36 : 30, fam: HEAD, fill: gold(c, top - 40, top + 40), color: '#1A1305', padX: 40, h: story ? 80 : 68 })
  const q = { size: story ? 104 : 86, fam: ar ? KUFI : SERIF, weight: 700, color: '#fff', shadow: ['rgba(0,0,0,.5)', 18] as [string, number] }
  const lines = wrap(s, ar ? item.q : item.qEn, w - 180, q, 3)
  const qy = top + (story ? 300 : 200)
  lines.forEach((l, i) => txt(s, l, w / 2, qy + i * q.size * 1.15, { ...q, max: w - 140 }))
  const ay = qy + lines.length * q.size * 1.15 + (story ? 120 : 70)
  txt(s, ar ? 'جاوب في الرد ✍️' : 'Answer in a reply ✍️', w / 2, ay + (story ? 40 : 30), { size: story ? 50 : 42, fam: HEAD, weight: 700, color: GOLD[0] })
  txt(s, ar ? 'وإن كانت العمرة في نيتك، رحلتنا القادمة ' + s.f.dates : 'And if Umrah is on your mind, our next trip: ' + s.f.dates, w / 2, ay + (story ? 120 : 90), { size: story ? 32 : 28, fam: BODY, weight: 500, color: '#fff', max: w - 160 })
  footer(s, h - (story ? 150 : 100))
}

/** 9 — Calendar: every open trip on one card, so one image answers «when is your next trip?». */
function calendar(s: Scene) {
  const { c, w, h, f, ar, story } = s
  c.fillStyle = IVORY; c.fillRect(0, 0, w, h)
  const ph = story ? 640 : 420
  cover(c, s.photo, 0, 0, w, ph, 0.55, 0.55)
  const g = c.createLinearGradient(0, 0, 0, ph); g.addColorStop(0, 'rgba(20,64,47,.35)'); g.addColorStop(1, 'rgba(20,64,47,.95)')
  c.fillStyle = g; c.fillRect(0, 0, w, ph)
  brand(s, w / 2, story ? 140 : 90, { d: story ? 80 : 66, size: story ? 40 : 34, color: '#fff', ring: GOLD[1] })
  txt(s, ar ? 'رحلاتنا القادمة' : 'Our upcoming trips', w / 2, ph - (story ? 90 : 60), { size: story ? 96 : 76, fam: ar ? KUFI : SERIF, weight: 700, color: '#fff' })
  const trips = f.upcoming.length ? f.upcoming : [{ name: f.tripName, dates: f.dates, full: false }]
  const list = trips.slice(0, story ? 6 : 4)
  const rowH = story ? 150 : 120
  const free = h - (story ? 260 : 190) - ph
  const y0 = ph + Math.max(story ? 60 : 40, (free - list.length * rowH) / 2)
  list.forEach((t, i) => {
    const y = y0 + i * rowH
    rr(c, 60, y, w - 120, rowH - 20, 24); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 2; c.strokeStyle = t.full ? '#D8C9A6' : GOLD[1]; c.stroke()
    txt(s, t.dates, start(s, 100), y + (rowH - 20) / 2 + 14, { size: story ? 44 : 36, fam: HEAD, weight: 700, color: t.full ? '#9AA39E' : MAROON, align: alignStart(s) })
    txt(s, t.full ? (ar ? 'اكتملت' : 'Full') : t.name, end(s, 100), y + (rowH - 20) / 2 + 12, { size: story ? 32 : 27, fam: BODY, weight: 600, color: t.full ? '#9AA39E' : GREEN, align: alignEnd(s), max: (w - 240) / 2 })
  })
  const fy = h - (story ? 150 : 100)
  c.fillStyle = GREEN; c.fillRect(0, fy - (story ? 110 : 90), w, h)
  footer(s, fy)
}

/** 10 — Series: three stories for the same trip, posted on three days: before, on the road, arrived. */
function series(s: Scene) {
  const { c, w, h, f, ar, story } = s
  const part = SERIES[s.part % SERIES.length]
  backdrop(s, '#0B1E17', 0.6, 0.9, 0.5, 0.55)
  const top = story ? 200 : 130
  // Three dots: which part this is.
  for (let i = 0; i < 3; i++) {
    const x = w / 2 + (ar ? 1 : -1) * (i - 1) * 46
    c.beginPath(); c.arc(x, top, i === s.part % 3 ? 14 : 9, 0, Math.PI * 2); c.fillStyle = i === s.part % 3 ? GOLD[1] : 'rgba(255,255,255,.4)'; c.fill()
  }
  txt(s, `${s.part % 3 + 1}/3 · ${ar ? part.ar : part.en}`, w / 2, top + (story ? 80 : 66), { size: story ? 40 : 34, fam: HEAD, weight: 600, color: GOLD[0] })
  const head = { size: story ? 120 : 96, fam: ar ? RUQAA : SERIF, weight: 700, color: gold(c, 0, h), shadow: ['rgba(0,0,0,.55)', 20] as [string, number] }
  const lines = wrap(s, ar ? part.head : part.headEn, w - 160, head, 3)
  const hy = h / 2 - (lines.length - 1) * head.size * 0.6
  lines.forEach((l, i) => txt(s, l, w / 2, hy + i * head.size * 1.2, { ...head, max: w - 140 }))
  txt(s, `${f.tripName} · ${f.dates}`, w / 2, hy + lines.length * head.size * 1.2 + (story ? 30 : 20), { size: story ? 36 : 30, fam: BODY, weight: 600, color: '#fff', max: w - 160 })
  footer(s, h - (story ? 150 : 100))
}

/** 11 — Quote: a pilgrim's own words, exactly as written (the size shrinks to fit; the words are never cut). */
function quote(s: Scene) {
  const { c, w, h, f, ar, story } = s
  backdrop(s, GREEN, 0.86, 0.94, 0.5, 0.4)
  c.fillStyle = 'rgba(8,28,21,.55)'; c.fillRect(0, 0, w, h) // the words must read cleanly over any photo
  const top = story ? 220 : 140
  txt(s, ar ? 'قالوا عن رحلتنا' : 'What our pilgrims say', w / 2, top, { size: story ? 40 : 34, fam: HEAD, weight: 600, color: GOLD[0] })
  const words = f.quote?.text ?? (ar ? 'رأيك بعد الرحلة يظهر هنا' : 'Your words after the trip appear here')
  const room = h - top - (story ? 520 : 340)
  let size = story ? 76 : 62
  let lines: string[] = []
  for (; size >= 30; size -= 4) {
    lines = wrap(s, words, w - 200, { size, fam: ar ? AMIRI : SERIF, weight: 700 }, 99)
    if (lines.length * size * 1.55 <= room) break
  }
  const block = lines.length * size * 1.55
  const y0 = top + (story ? 140 : 90) + Math.max(0, (room - block) / 2)
  txt(s, ar ? '”' : '“', w / 2, y0 + size * 0.35, { size: size * 2.4, fam: SERIF, weight: 700, color: GOLD[1] })
  lines.forEach((l, i) => txt(s, l, w / 2, y0 + size * 1.45 + i * size * 1.55, { size, fam: ar ? AMIRI : SERIF, weight: 700, color: '#fff', shadow: ['rgba(0,0,0,.45)', 14] }))
  const by = y0 + size * 1.45 + block + (story ? 40 : 24)
  if (f.quote) txt(s, f.quote.by, w / 2, by, { size: story ? 36 : 30, fam: HEAD, weight: 600, color: GOLD[0], max: w - 160 })
  txt(s, `${f.tripName} · ${f.dates}`, w / 2, by + (story ? 90 : 64), { size: story ? 34 : 28, fam: BODY, weight: 600, color: '#fff', max: w - 160 })
  footer(s, h - (story ? 150 : 100))
}

/** Where each template has room for the coupon, as a share of the height. */
const COUPON_AT: Record<Template, number> = { royal: 0.53, glass: 0.4, arch: 0.42, ticket: 0.43, dua: 0.58, countdown: 0.74, route: 0.845, quiz: 0.67, calendar: 0.8, series: 0.72, quote: 0.13 }

/** The coupon as a torn-ticket tag, slightly tilted, on any template. */
function couponTag(s: Scene, template: Template) {
  const { c, w, h, f, story } = s
  if (!f.coupon) return
  const size = story ? 32 : 28, th = story ? 74 : 64
  c.save(); c.font = `700 ${size}px ${HEAD}`
  const tw = c.measureText(f.coupon).width + 80
  c.translate(w / 2, h * COUPON_AT[template]); c.rotate(-0.045)
  c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 18; c.shadowOffsetY = 6
  rr(c, -tw / 2, -th / 2, tw, th, 12); c.fillStyle = MAROON; c.fill()
  c.shadowColor = 'transparent'
  c.setLineDash([9, 7]); c.lineWidth = 2.5; c.strokeStyle = GOLD[0]; rr(c, -tw / 2 + 8, -th / 2 + 8, tw - 16, th - 16, 8); c.stroke()
  c.fillStyle = 'rgba(0,0,0,.25)'
  for (const x of [-tw / 2, tw / 2]) { c.beginPath(); c.arc(x, 0, 11, 0, Math.PI * 2); c.fill() }
  txt(s, f.coupon, 0, size * 0.36, { size, fam: HEAD, weight: 700, color: '#fff' })
  c.restore()
}

const DRAW: Record<Template, (s: Scene) => void> = { royal, glass, arch, ticket, dua, countdown, route, quiz, calendar, series, quote }

export async function renderAd(canvas: HTMLCanvasElement, o: { template: Template; format: Format; facts: AdFacts; photo: string; qr: boolean; part?: number }) {
  const { w, h } = SIZES[o.format]
  await loadFonts()
  const [photo, mark] = await Promise.all([loadImage(o.photo), loadImage('/media/emblem.jpg')])
  canvas.width = w; canvas.height = h
  const c = canvas.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  const scene = { c, w, h, f: o.facts, ar: o.facts.lang === 'ar', story: o.format === 'story', photo, emblem: mark, qr: o.qr, part: o.part ?? 0 }
  DRAW[o.template](scene)
  couponTag(scene, o.template)
}
