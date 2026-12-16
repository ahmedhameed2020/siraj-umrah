import type { Illustration } from './types'

/**
 * Precision diagrams only (category D): places, paths and counting. People are never drawn here, see docs/guide/VISUAL-ASSET-MANIFEST.md.
 * SVG text inlined by the server only when approved (never a public file before that).
 * Colours are CSS variables (--il-*), set for light, dark and print, so one drawing serves the app and the PDFs.
 */
const T = (x: number, y: number, t: string, size = 14, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="600" text-anchor="middle" direction="rtl" fill="var(--il-ink)" ${extra}>${t}</text>`
const wrap = (w: number, h: number, body: string) => `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" font-family="inherit">${body}</svg>`
const n = (x: number) => Number(x.toFixed(1))

/** Seen from above: east corner (Black Stone) bottom right, then counter-clockwise: Iraqi, Shami, Yemeni. The Hijr is between Iraqi and Shami. */
const kaaba = (x: number, y: number, w: number, h: number) => `
<path d="M${x + 4} ${y - 22} A${w / 2 - 2} ${w / 2 - 2} 0 0 1 ${x + w - 4} ${y - 22}" fill="none" stroke="var(--il-gold)" stroke-width="8"/>
<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="var(--il-dark)"/><path d="M${x} ${y + 26}h${w}" stroke="var(--il-gold)" stroke-width="5"/>
<rect x="${x + w - 5}" y="${y + h - 46}" width="7" height="22" fill="var(--il-gold)"/>
<circle cx="${x}" cy="${y + h}" r="6" fill="var(--il-gold)"/><circle cx="${x + w}" cy="${y + h}" r="10" fill="var(--il-paper)" stroke="var(--il-dark)" stroke-width="5"/>`
/** An arrow head on the ellipse at angle t (degrees, 0 = right, clockwise on screen), pointing counter-clockwise. */
function arrow(cx: number, cy: number, rx: number, ry: number, t: number) {
  const a = (t * Math.PI) / 180
  const deg = (Math.atan2(-ry * Math.cos(a), rx * Math.sin(a)) * 180) / Math.PI
  return `<path transform="translate(${n(cx + rx * Math.cos(a))} ${n(cy + ry * Math.sin(a))}) rotate(${n(deg)})" d="M-6-8L5 0L-6 8"/>`
}
const tawaf = wrap(350, 400, `
<ellipse cx="175" cy="200" rx="140" ry="178" fill="none" stroke="var(--il-soft)" stroke-width="34"/>
<ellipse cx="175" cy="200" rx="140" ry="178" fill="none" stroke="var(--il-ink)" stroke-width="2.5" stroke-dasharray="1 10" stroke-linecap="round"/>
<g fill="none" stroke="var(--il-ink)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${[8, -60, -120, 180, 118].map((t) => arrow(175, 200, 140, 178, t)).join('')}</g>
${kaaba(124, 160, 102, 122)}<path d="M233 289L294 350" stroke="var(--il-mark)" stroke-width="4" stroke-linecap="round"/><rect x="250" y="212" width="12" height="12" rx="3" fill="var(--il-gold)"/>
${T(175, 133, 'حجر إسماعيل')}${T(175, 238, 'الكعبة', 17, 'style="fill:#fff"')}${T(260, 203, 'المقام', 13)}${T(118, 306, 'الركن اليماني')}${T(198, 326, 'الحجر الأسود')}`)

const hijr = wrap(350, 250, `
<path d="M88 236 C60 60 290 60 262 236" fill="none" stroke="var(--il-ok)" stroke-width="6" stroke-linecap="round"/><path d="M96 208l-9 18-13-15" fill="none" stroke="var(--il-ok)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M120 166 H232" stroke="var(--il-mark)" stroke-width="5" stroke-dasharray="3 10" stroke-linecap="round"/><path d="M166 157l18 18M184 157l-18 18" stroke="var(--il-mark)" stroke-width="5" stroke-linecap="round"/>
<path d="M128 158 A48 46 0 0 1 222 158" fill="none" stroke="var(--il-gold)" stroke-width="9"/><rect x="124" y="184" width="102" height="66" fill="var(--il-dark)"/><path d="M124 204H226" stroke="var(--il-gold)" stroke-width="5"/>
${T(175, 140, 'حجر إسماعيل', 13)}${T(175, 234, 'الكعبة', 16, 'style="fill:#fff"')}${T(175, 78, 'الصحيح: من الخارج', 15)}`)

const hill = (x: number, label: string) => `<path d="M${x - 34} 70 Q${x} 14 ${x + 34} 70Z" fill="var(--il-soft)" stroke="var(--il-ink)" stroke-width="2"/>${T(x, 92, label, 17)}`
const say = wrap(350, 150, `${hill(308, 'الصفا')}${hill(42, 'المروة')}
<path d="M268 60H84" stroke="var(--il-ink)" stroke-width="3" stroke-linecap="round"/><path d="M234 60H176" stroke="var(--il-ok)" stroke-width="9" stroke-linecap="round"/>
<path d="M112 50l-12 10 12 10" fill="none" stroke="var(--il-ink)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M205 70v30" stroke="var(--il-ok)" stroke-width="2"/>${T(205, 118, 'بين العلمين الأخضرين', 14)}${T(205, 138, 'يسرع الرجل', 13, 'opacity=".8"')}`)
const sayCount = wrap(350, 330, `${T(300, 22, 'الصفا', 17)}${T(50, 22, 'المروة', 17)}<path d="M300 34V318M50 34V318" stroke="var(--il-soft)" stroke-width="6" stroke-linecap="round"/>
${[1, 2, 3, 4, 5, 6, 7].map((k) => { const y = 24 + k * 40, go = k % 2 === 1, last = k === 7
  return `<path d="M${go ? 288 : 62} ${y}H${go ? 72 : 278}" stroke="var(${last ? '--il-gold' : '--il-ink'})" stroke-width="3" stroke-linecap="round"/><path d="M${go ? 82 : 268} ${y - 8}l${go ? -10 : 10} 8 ${go ? 10 : -10} 8" fill="none" stroke="var(${last ? '--il-gold' : '--il-ink'})" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="175" cy="${y}" r="15" fill="var(--il-paper)" stroke="var(--il-ink)" stroke-width="2"/>${T(175, y + 6, String(k), 16)}` }).join('')}`)

/** Places by rough latitude and longitude, to be checked by the geography reviewer before publishing. */
const PLACES = { makkah: [21.42, 39.83], hulayfah: [24.41, 39.54], juhfah: [22.7, 39.15], qarn: [21.63, 40.42], yalamlam: [20.55, 39.87], irq: [21.93, 40.43] } as const
const at = ([lat, lon]: readonly [number, number]) => [n(175 + (lon - 39.83) * 118), n(330 - (lat - 20.4) * 70)] as const
const spot = (k: keyof typeof PLACES, label: string, sub: string, dx: number, dy: number) => { const [x, y] = at(PLACES[k]); return `<circle cx="${x}" cy="${y}" r="7" fill="var(--il-gold)" stroke="var(--il-ink)" stroke-width="2"/>${T(x + dx, y + dy, label, 14)}${sub ? T(x + dx, y + dy + 16, sub, 12, 'opacity=".85"') : ''}` }
const [mx, my] = at(PLACES.makkah)
const miqat = wrap(350, 370, `<g stroke="var(--il-ink)" stroke-width="1.5" stroke-dasharray="3 6" opacity=".6">${(Object.keys(PLACES) as (keyof typeof PLACES)[]).filter((k) => k !== 'makkah').map((k) => { const [x, y] = at(PLACES[k]); return `<path d="M${x} ${y}L${mx} ${my}"/>` }).join('')}</g>
<rect x="${mx - 11}" y="${my - 11}" width="22" height="22" rx="2" fill="var(--il-dark)"/><path d="M${mx - 11} ${my - 4}h22" stroke="var(--il-gold)" stroke-width="3"/>${T(mx - 34, my + 8, 'مكة', 16)}
${spot('hulayfah', 'ذو الحليفة', 'القادم من المدينة', 66, 2)}${spot('juhfah', 'الجحفة', 'الشام ومصر والمغرب', 2, -28)}${spot('irq', 'ذات عرق', 'العراق', 48, -10)}${spot('qarn', 'قرن المنازل', 'السيل الكبير: نجد والطائف', 4, 26)}${spot('yalamlam', 'يلملم', 'اليمن', 0, 26)}`)

export const ILLUSTRATIONS: Illustration[] = [
  { id: 'miqat-map', title: 'المواقيت حول مكة', alt: 'خريطة تقريبية: ذو الحليفة شمالًا، والجحفة في الشمال الغربي، وذات عرق وقرن المنازل شرقًا، ويلملم جنوبًا', svg: miqat, roles: ['sharia', 'geography'] },
  { id: 'tawaf', title: 'مسار الطواف من أعلى', alt: 'يبدأ الشوط من الحجر الأسود والكعبة عن يسار الطائف، ويمر خارج حجر إسماعيل ثم بالركن اليماني، وينتهي عند الحجر الأسود', svg: tawaf, roles: ['sharia', 'geography'] },
  { id: 'hijr', title: 'الطواف خارج حجر إسماعيل', alt: 'المسار الصحيح من خارج حجر إسماعيل، والمرور بينه وبين الكعبة خطأ', svg: hijr, roles: ['sharia'] },
  { id: 'say', title: 'مسار السعي', alt: 'من الصفا إلى المروة، وبينهما علمان أخضران يسرع الرجل بينهما', svg: say, roles: ['sharia', 'geography'] },
  { id: 'say-count', title: 'عد الأشواط السبعة', alt: 'الشوط الأول من الصفا إلى المروة، والثاني من المروة إلى الصفا، وهكذا حتى السابع وينتهي عند المروة', svg: sayCount, roles: ['sharia'] },
]
