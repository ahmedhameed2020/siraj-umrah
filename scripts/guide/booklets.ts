/**
 * The PDF editions (ADR-014), printed by Chrome from the same records as the app, so shaping, marks and selection are the
 * browser's own. Unless --published is given they hold drafts, say so on every page, and must not be handed to pilgrims.
 * Two passes: the first finds the page of each chapter, the second writes the contents list with page numbers.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import qrcode from 'qrcode-generator'
import { buildGuide, type PublishedGuide, type View } from '../../src/content/guide/engine'
import pictures from '../../src/content/guide/data/pictures.json'
import { RECORDS } from '../../src/content/guide/records'
import { DRAWING_VARS, FONT_CSS } from './print-css'
import { esc } from './report'

const SITE = 'https://sirajumrah.com/guide'
const TAG = 'معك في كل خطوة إلى بيت الله الحرام', SIGN = 'إهداء من سراج الحرمين لضيوف الرحمن'
const RULING: Record<string, string> = { pillar: 'ركن', obligation: 'واجب', sunnah: 'سنة', prohibited: 'محظور', permissible: 'جائز', custom: 'عادة شائعة', difference: 'فيه خلاف' }
interface Edition { file: string; name: string; w: number; h: number; print: boolean; brief: boolean }
const EDITIONS: Edition[] = [
  { file: 'rafiq-mobile', name: 'الدليل الشامل للجوال', w: 108, h: 192, print: false, brief: false },
  { file: 'rafiq-quick', name: 'المرجع السريع', w: 108, h: 192, print: false, brief: true },
  { file: 'rafiq-print-a5', name: 'الدليل الشامل للطباعة', w: 148, h: 210, print: true, brief: false },
]

const picture = (r?: View) => { const f = r?.picture && (pictures as Record<string, { data: string }>)[r.picture.src.split('/').at(-1)!.slice(0, 6)]; return f ? `data:image/webp;base64,${f.data}` : undefined }
const quotes = (r: View) => r.quotes.map((q) => `<blockquote class="${q.kind}">${q.kind === 'quran' ? `﴿${q.text}﴾` : q.text}<cite>${esc(q.ref)}</cite></blockquote>`).join('')
const lines = (b: string[]) => (b.length > 1 ? `<ul>${b.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : b.map((x) => `<p>${esc(x)}</p>`).join(''))
function card(r: View, e: Edition) {
  const src = r.sources.map((s) => { const t = `${esc(s.title)}${s.at ? `، ${esc(s.at)}` : ''}`; return !e.print && s.url ? `<a href="${esc(s.url)}">${t}</a>` : t }).join('؛ ')
  return `<article class="${r.kind}"><h3>${esc(r.title)}${r.ruling ? ` <span class="tag ${r.ruling}">${RULING[r.ruling]}</span>` : ''}</h3>
${picture(r) && r.id !== 'welcome.hello' ? `<div class="picw${r.picture!.labels ? '' : ' low'}"><img class="pic" src="${picture(r)}" alt="${esc(r.picture!.alt)}">${(r.picture!.labels ?? []).map((l, i) => `<b style="left:${l.x}%;top:${l.y}%">${i + 1}</b>`).join('')}</div>${r.picture!.labels ? `<ol class="names">${r.picture!.labels.map((l) => `<li>${esc(l.text)}</li>`).join('')}</ol>` : ''}` : ''}${r.dua ? `<p class="when">${esc(r.dua.when)}${r.dua.repeat ? ` <b>${esc(r.dua.repeat)}</b>` : ''}</p>` : ''}${lines(r.body)}${r.notice ? `<p class="warnbox"><b>تنبيه:</b> ${esc(r.notice)}</p>` : ''}${r.correct ? `<p class="right"><b>التصرف الصحيح:</b> ${esc(r.correct)}</p>` : ''}${r.why ? `<p>${esc(r.why)}</p>` : ''}
${r.men ? `<p class="who"><b>للرجل:</b> ${esc(r.men)}</p>` : ''}${r.women ? `<p class="who"><b>للمرأة:</b> ${esc(r.women)}</p>` : ''}${quotes(r)}${r.drawing ? `<figure class="draw">${r.drawing.svg}<figcaption>${esc(r.drawing.title)}</figcaption></figure>` : ''}
${r.difference && !e.brief ? `<p class="dif"><b>عند العلماء:</b> ${esc(r.difference)}</p>` : ''}${src && !e.brief ? `<p class="src">المصدر: ${src}</p>` : ''}</article>`
}
const qr = (url: string) => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }

function html(e: Edition, g: PublishedGuide, pages: Record<string, number>) {
  const brief = new Set(RECORDS.filter((r) => r.editions.includes('brief')).map((r) => r.id))
  const recs = g.records.filter((r) => !e.brief || brief.has(r.id))
  const chapters = g.chapters.filter((c) => recs.some((r) => r.chapter === c.n))
  const review = recs.filter((r) => r.review), cover = picture(g.records.find((r) => r.id === 'welcome.hello'))
  const body = e.brief
    ? chapters.map((c) => { const rs = recs.filter((r) => r.chapter === c.n); const steps = rs.filter((r) => r.review), drawn = rs.filter((r) => r.drawing && ['tawaf.start', 'say.start'].includes(r.id))
      return `<section class="ch" id="c${c.n}"><h2>${esc(c.title)}</h2>${steps.length ? `<ol class="rev">${steps.map((r) => `<li>${esc(r.review!)}</li>`).join('')}</ol>` : ''}${drawn.map((r) => `<figure class="draw">${r.drawing!.svg}</figure>`).join('')}${rs.filter((r) => r.dua).map((r) => card(r, e)).join('')}</section>` }).join('')
    : chapters.map((c) => `<section class="ch" id="c${c.n}"><h2><i>${c.n}</i>${esc(c.title)}</h2>${recs.filter((r) => r.chapter === c.n).map((r) => card(r, e)).join('')}</section>`).join('')
  const toc = `<nav class="toc"><h2>المحتويات</h2><ol>${chapters.map((c) => `<li><a href="#c${c.n}"><span>${esc(c.title)}</span><b>${pages[`c${c.n}`] ?? ''}</b></a></li>`).join('')}</ol></nav>`
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رفيق المعتمر: ${e.name}</title><style>${FONT_CSS}${css(e, g.preview)}</style></head><body>
${cover ? `<section class="cover photo" style="background-image:linear-gradient(#123D35 22%,#123d35d9 42%,#123d3500 64%,#123d35cc 100%),url(${cover})">` : '<section class="cover"><div class="arc"></div>'}<h1>رفيق المعتمر</h1><p class="tag1">${TAG}</p><p class="ed">${e.name}</p>${g.preview ? '<p class="draft">نسخة مراجعة داخلية. لم يعتمدها مراجع شرعي، ولا توزَّع على المعتمرين.</p>' : ''}<p class="sign">${SIGN}</p></section>
${e.brief && chapters.length < 8 ? '' : toc}${body}
<section class="ch last"><h2>للمساعدة</h2><table class="nums">${[['الطوارئ الموحد', '911'], ['الإسعاف', '997'], ['الشرطة', '999'], ['الدفاع المدني', '998'], ['وزارة الصحة', '937'], ['أمن الطرق', '996'], ['حوادث المرور', '993']].map(([n, v]) => `<tr><th>${n}</th><td>${e.print ? `<b>${v}</b>` : `<a href="tel:${v}"><b>${v}</b></a>`}</td></tr>`).join('')}</table>
<table><tr><th>اسمي</th><td></td></tr><tr><th>الحافلة</th><td></td></tr><tr><th>فندق مكة</th><td></td></tr><tr><th>فندق المدينة</th><td></td></tr><tr><th>المشرف وهاتفه</th><td></td></tr><tr><th>نقطة اللقاء</th><td></td></tr></table>
<div class="qr">${qr(SITE)}<p>النسخة الأحدث على<br><a href="${SITE}">sirajumrah.com/guide</a></p></div><p class="ver">إصدار المحتوى: <bdi dir="ltr">${g.version}</bdi>. إن اختلفت نسختك عن الموقع فالموقع هو المعتمد.</p></section></body></html>`
}
/** Page one of the work: every hard thing on one page, so shaping and embedding are judged before any booklet. */
function proof(g: PublishedGuide) {
  const pick = (id: string) => g.records.find((r) => r.id === id)!
  const e = { ...EDITIONS[0]!, name: 'صفحة اختبار' }
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رفيق المعتمر: صفحة اختبار</title><style>${FONT_CSS}${css(e, true)}@page:first{margin:10mm 8mm 13mm}.ch{break-before:auto}</style></head><body><section class="ch"><h2>اختبار العربية</h2>${card(pick('say.start'), e)}${card(pick('dua.safa'), e)}<p>أرقام مختلطة: 7 أشواط، الآية ١٥٨، رقم 997، وكلمة Nusuk داخل السطر.</p><p><a href="#there">رابط داخلي إلى الصفحة التالية</a></p></section><section class="ch" id="there" style="break-before:page"><h2>وصل الرابط</h2>${card(pick('tawaf.start'), e)}</section></body></html>`
}

const css = (e: Edition, draft: boolean) => {
  const b = e.print ? 12 : 13.5, m = e.print ? '15mm 14mm 17mm' : '10mm 8mm 13mm'
  return `${DRAWING_VARS}
@page{size:${e.w}mm ${e.h}mm;margin:${m};@bottom-center{content:counter(page)"${draft ? '   ·   نسخة مراجعة غير معتمدة' : ''}";font:${e.print ? 8.5 : 9}pt 'IBM Plex Sans Arabic';color:#5b665f}}@page:first{margin:0;@bottom-center{content:''}}
*{box-sizing:border-box}body{margin:0;font:${b}pt/1.75 'IBM Plex Sans Arabic';color:#202923;-webkit-print-color-adjust:exact}
h1,h2,h3{font-family:'El Messiri','IBM Plex Sans Arabic';color:#123D35;line-height:1.45;break-after:avoid}h2{font-size:${b * 1.75}pt;margin:0 0 4mm;border-bottom:.5mm solid #B89B5E;padding-bottom:1.5mm;display:flex;gap:3mm;align-items:baseline}h2 i{font-style:normal;color:#735A24}h3{font-size:${b * 1.2}pt;margin:0 0 1mm}p{margin:1mm 0;orphans:3;widows:3}ul{margin:1mm 0;padding-inline-start:5mm}li::marker{color:#735A24}a{color:#123D35}
.cover{height:${e.h}mm;background:#123D35;color:#fff;padding:0 ${e.print ? 18 : 12}mm;position:relative;overflow:hidden;display:flex;flex-direction:column}.arc{position:absolute;width:${e.w * 1.5}mm;height:${e.w * 1.5}mm;border:.7mm solid #B89B5E;border-radius:50%;inset-inline-start:${e.w * 0.28}mm;top:${e.h * 0.52}mm;box-shadow:0 0 0 7mm #123D35,0 0 0 7.4mm #b89b5e88,0 0 0 15mm #123D35,0 0 0 15.3mm #b89b5e55}
.cover h1{color:#fff;font-size:${e.print ? 44 : 36}pt;margin:${e.h * 0.17}mm 0 0}.cover p{position:relative;margin:0}.cover .tag1{font-size:${e.print ? 17 : 15}pt}.cover .ed{margin-top:7mm;color:#E2CF9A;font-size:13pt}.cover .draft{margin-top:6mm;background:#FFF3D6;color:#5B3D05;padding:2.5mm 4mm;border-radius:2mm;font-size:11pt}.cover .sign{margin-top:auto;margin-bottom:11mm;color:#fff;font:600 13pt 'El Messiri'}
.cover.photo .draft{margin-top:auto}.cover.photo .sign{margin-top:5mm}.cover.photo{background-size:cover;background-position:50% 100%}.pic{display:block;width:${e.print ? 90 : 92}mm;max-width:100%;margin:2mm auto;border-radius:2mm;break-inside:avoid}
.toc{break-before:page}.toc ol{list-style:none;margin:0;padding:0}.toc a{display:flex;justify-content:space-between;gap:4mm;padding:${e.print ? 1.4 : .7}mm 0;border-bottom:.2mm solid #d5ddd6;text-decoration:none;line-height:1.5}.toc b{color:#735A24}
.ch{break-before:page}article{padding:2.5mm 0 3mm;border-bottom:.2mm solid #d5ddd6}blockquote,.right,.who,li{break-inside:avoid}cite,.src{break-before:avoid}article:last-child{border:0}.dua,.mistake{break-inside:avoid-page}.when,article>p:has(+blockquote){break-after:avoid}
.tag{font:500 ${b * 0.75}pt 'IBM Plex Sans Arabic';background:#DCE8DF;border-radius:4mm;padding:.3mm 2.5mm;vertical-align:middle;white-space:nowrap}.tag.pillar,.tag.obligation{background:#123D35;color:#fff}.tag.prohibited{background:#FBE6E3;color:#8A1F1F}
.when{color:#4F5B54}.right{background:#E7F4EC;border-radius:2mm;padding:1.5mm 3mm}.who{background:#EEF3EF;border-radius:2mm;padding:1.5mm 3mm}
blockquote{margin:1mm 0 2mm;padding-top:1.5mm;font:400 ${b * 1.5}pt/2 'Amiri';color:#123D35}blockquote.quran{font:400 ${b * 1.45}pt/2.2 'Amiri Quran'}cite{display:block;font:400 ${b * 0.78}pt 'IBM Plex Sans Arabic';color:#4F5B54}
.picw{position:relative;width:${e.print ? 90 : 92}mm;max-width:100%;margin:0 auto;break-inside:avoid}.picw .pic{width:100%;margin:2mm 0}.picw.low .pic{height:44mm;object-fit:cover;object-position:50% 70%}h3{break-after:avoid}.picw b{position:absolute;width:5mm;height:5mm;margin:-2.5mm 0 0 -2.5mm;border-radius:50%;background:#123D35;color:#fff;border:.4mm solid #fff;font-size:8pt;display:grid;place-items:center;line-height:1}.names{columns:2;font-size:${b * 0.9}pt;margin:1mm 0 2mm}.warnbox{background:#FFF4D6;border:.4mm solid #B98900;border-radius:2mm;padding:2mm 3mm;break-inside:avoid}.dif,.src{font-size:${b * 0.82}pt;color:#3f4a44}.src a{color:#123D35}.draw{margin:2mm auto;max-width:${e.print ? 78 : 80}mm;break-inside:avoid;background:#FAF7EF;border-radius:2mm;padding:2mm}.draw svg{display:block;width:100%;font-family:'IBM Plex Sans Arabic'}figcaption{text-align:center;font-size:${b * 0.8}pt}
.rev{margin:0;padding-inline-start:7mm}.rev li{margin:1.2mm 0}.rev li::marker{font-weight:600}${e.brief ? '.ch{break-before:auto;margin-top:6mm}.toc+.ch,.cover+.ch{break-before:page;margin-top:0}.draw{max-width:58mm}' : ''}
.last{break-before:page}.last table{width:100%;border-collapse:collapse;margin:3mm 0}.last :is(th,td){border:.2mm solid #b9c4bc;padding:1.8mm 2.5mm;text-align:start;font-weight:500}.last td{width:62%}.last .nums{margin:0 0 3mm}.last .nums :is(th,td){padding:.4mm 2.5mm}.qr{display:flex;align-items:center;gap:4mm;margin-top:4mm}.qr svg{width:24mm;height:24mm}.ver{font-size:${b * 0.75}pt;color:#4F5B54}`
}

function print(src: string, out: string) {
  execFileSync(process.env.CHROME ?? 'google-chrome', ['--headless', '--no-sandbox', '--disable-gpu', '--no-pdf-header-footer', '--generate-pdf-document-outline', '--virtual-time-budget=4000', `--print-to-pdf=${out}`, `file://${src}`], { stdio: 'ignore' })
}
/** Chrome's Arabic text layer breaks search and copying; see the script. */
const readable = (file: string) => execFileSync('python3', ['scripts/guide/pdf-text.py', file, file], { stdio: 'inherit' })
async function chapterPages(file: string) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), verbosity: 0 }).promise
  const out: Record<string, number> = {}
  for (const [k, d] of (await doc.getDestinations()) as unknown as Map<string, unknown[]>) if (d?.[0]) out[k] = (await doc.getPageIndex(d[0] as never)) + 1
  return { pages: out, count: doc.numPages }
}
export async function writeBooklets(folder: string, published: boolean) {
  const g = buildGuide({ preview: !published })
  if (!g.records.length) { console.error('لا يوجد محتوى معتمد بعد، فلم يُطبع شيء.'); process.exitCode = 1; return }
  const dir = resolve(folder); mkdirSync(dir, { recursive: true })
  const tmp = `${dir}/.page.html`
  if (!published) { writeFileSync(tmp, proof(g)); print(tmp, `${dir}/rafiq-proof.pdf`); readable(`${dir}/rafiq-proof.pdf`) }
  for (const e of EDITIONS) {
    const out = `${dir}/${e.file}.pdf`
    writeFileSync(tmp, html(e, g, {})); print(tmp, out)
    writeFileSync(tmp, html(e, g, (await chapterPages(out)).pages)); print(tmp, out); readable(out)
    const { count } = await chapterPages(out)
    console.log(`${e.file}.pdf: ${count} صفحة، ${Math.round(readFileSync(out).length / 1024)} ك.ب`)
  }
  rmSync(tmp)
}
