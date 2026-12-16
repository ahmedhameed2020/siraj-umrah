/** The reviewer's report: every text, drawing and correction, its sources, its state, and what changed since the last approval. */
import { writeFileSync } from 'node:fs'
import { CHAPTERS } from '../../src/content/guide/chapters'
import { ayah, hadith, openSources, stateOf, type Item } from '../../src/content/guide/engine'
import { RECORDS } from '../../src/content/guide/records'
import { SOURCES } from '../../src/content/guide/sources'
import type { GuideRecord, HistoryEntry, Ledger, State } from '../../src/content/guide/types'
import { plain, wordDiff } from './diff'
import { DRAWING_VARS, FONT_CSS } from './print-css'

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const STATE: Record<State, string> = { draft: 'مسودة: ينقصها مصدر', 'source-checked': 'تحقق المصدر: بانتظار اعتمادك', approved: 'معتمد', rejected: 'مرفوض', withdrawn: 'مسحوب', expired: 'انتهت صلاحية التحقق الرسمي' }
const RULING: Record<string, string> = { pillar: 'ركن', obligation: 'واجب', sunnah: 'سنة', prohibited: 'محظور', permissible: 'جائز', custom: 'عادة شائعة', difference: 'فيه خلاف' }
const NATURE = { religious: 'شرعي', official: 'اشتراط رسمي', practical: 'إرشاد عملي' }

export function writeReports(items: Item[], ledger: Ledger, history: HistoryEntry[]) {
  const item = (id: string) => items.find((i) => i.id === id && i.lang === 'ar')!
  const changed = (i: Item) => {
    const approved = ledger.events.filter((e) => e.type === 'approve' && e.item === i.id && e.lang === i.lang).at(-1)
    const base = approved && 'hash' in approved ? history.find((h) => h.item === i.id && h.lang === i.lang && h.hash === approved.hash) : history.filter((h) => h.item === i.id && h.lang === i.lang).at(-2)
    if (!base || base.hash === i.hash) return ''
    return `<div class="diff"><b>${approved ? 'ما تغيّر منذ آخر اعتماد' : 'ما تغيّر عن النسخة السابقة'}</b><p>${wordDiff(plain(base.content), plain(i.content)).map((p) => (p.op === 'same' ? esc(p.text) : `<${p.op === 'del' ? 'del' : 'ins'}>${esc(p.text)}</${p.op === 'del' ? 'del' : 'ins'}>`)).join('').replace(/\n/g, '<br>')}</p></div>`
  }
  const decide = `<div class="decide"><span>☐ معتمد</span><span>☐ يحتاج تعديلًا</span><span>☐ مرفوض</span><p>ملاحظة:</p></div>`
  const src = (r: GuideRecord) => `<ul class="src">${r.sources.map((s) => { const x = SOURCES[s.id]!; return `<li class="${x.check ? '' : 'open'}">${x.url ? `<a href="${esc(x.url)}">${esc(x.title)}</a>` : esc(x.title)}${s.at ? `، ${esc(s.at)}` : ''}<small>${x.check ? (x.check.method === 'cut' ? 'اقتُطع النص آليًا من المصدر' : 'فُتح المصدر وقُرئ') + (x.check.note ? `. ${esc(x.check.note)}` : '') : 'لم يُتحقق منه بعد'}</small></li>` }).join('')}</ul>`
  const card = (r: GuideRecord) => {
    const i = item(r.id), st = stateOf(i, ledger)
    return `<article id="${r.id}"><header><h3>${esc(r.title)}</h3><p class="meta"><code dir="ltr">${r.id}</code><span>${NATURE[r.nature]}</span>${r.ruling ? `<span>${RULING[r.ruling]}</span>` : ''}${r.dua ? `<span>${r.dua.type === 'general' ? 'دعاء عام' : r.dua.type === 'quran' ? 'دعاء من القرآن' : 'ذكر وارد'}</span>` : ''}<span class="st ${st}">${st === 'draft' && !i.needsSource ? 'بانتظار الاعتماد' : STATE[st]}</span></p></header>
${r.replaces ? `<p class="was"><b>المنشور الآن:</b> ${esc(r.replaces.was)}</p>` : ''}${r.dua ? `<p><b>متى:</b> ${esc(r.dua.when)}${r.dua.repeat ? `، ${esc(r.dua.repeat)}` : ''}</p>` : ''}
${r.body.map((b) => `<p>${esc(b)}</p>`).join('')}${r.notice ? `<p class="warnbox"><b>تنبيه:</b> ${esc(r.notice)}</p>` : ''}${r.correct ? `<p><b>التصرف الصحيح:</b> ${esc(r.correct)}</p>` : ''}${r.why ? `<p><b>لماذا؟</b> ${esc(r.why)}</p>` : ''}${r.men ? `<p><b>للرجل:</b> ${esc(r.men)}</p>` : ''}${r.women ? `<p><b>للمرأة:</b> ${esc(r.women)}</p>` : ''}
${(r.quran ?? []).map((k) => `<blockquote class="q">﴿${ayah(k).text}﴾ <small>${ayah(k).ref}</small></blockquote>`).join('')}${(r.hadith ?? []).map((k) => { const h = hadith(k); return `<blockquote class="h">${h.text} <small>${h.ref}</small>${h.emended?.length ? `<em>صُحح خطأ طباعي في النسخة المصدر: ${esc(h.emended.join('، '))}</em>` : ''}</blockquote>` }).join('')}
${r.difference ? `<p class="dif"><b>الخلاف:</b> ${esc(r.difference)}</p>` : ''}${r.review ? `<p><b>في المراجعة السريعة:</b> ${esc(r.review)}</p>` : ''}${r.sources.length ? src(r) : r.nature === 'practical' ? '' : '<p class="open">بلا مصدر: يُطلب من المراجع تحديده.</p>'}${changed(i)}${decide}</article>`
  }
  const drawings = items.filter((i) => i.id.startsWith('drawing.'))
  const drawCard = (i: Item) => { const c = i.content as { title: string; alt: string; svg: string }; return `<article><header><h3>${esc(c.title)}</h3><p class="meta"><code dir="ltr">${i.id}</code><span>يلزمه: ${i.roles.map((r) => (r === 'sharia' ? 'مراجعة شرعية' : 'مراجعة جغرافية')).join(' و')}</span><span class="st ${stateOf(i, ledger)}">${stateOf(i, ledger) === 'approved' ? 'معتمد' : 'بانتظار الاعتماد'}</span></p></header><div class="draw">${c.svg}</div><p>${esc(c.alt)}</p>${decide}</article>` }
  const rec = RECORDS.filter((r) => r.kind !== 'correction'), fix = RECORDS.filter((r) => r.kind === 'correction')
  const n = (f: (i: Item) => boolean) => items.filter(f).length
  const doc = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>رفيق المعتمر: تقرير المراجع الشرعي</title><style>${FONT_CSS}${CSS}</style></head><body>
<section class="cover"><h1>رفيق المعتمر</h1><p class="lead">تقرير المراجع الشرعي</p><p>${new Date().toLocaleDateString('ar-EG-u-nu-latn', { dateStyle: 'long' })}</p>
<p>فضيلة الشيخ، هذا محتوى دليل العمرة لحملة سراج الحرمين. لن يظهر منه شيء للمعتمرين قبل اعتمادكم. بجوار كل فقرة مصدرها وخانة لقراركم.</p>
<table><tr><th>عناصر تنتظر الاعتماد</th><td>${items.length - n((i) => stateOf(i, ledger) === 'approved')}</td></tr><tr><th>نصوص تحقق مصدرها</th><td>${n((i) => stateOf(i, ledger) === 'source-checked')}</td></tr><tr><th>تحتاج منكم مصدرًا أو توجيهًا</th><td>${n((i) => i.needsSource && (!i.sources.length || openSources(i).length > 0))}</td></tr><tr><th>رسومات</th><td>${drawings.length}</td></tr></table>
<p>نصوص القرآن من مصحف تنزيل بالرسم العثماني. ونصوص الأحاديث اقتُطعت آليًا من نسخة رقمية، فنرجو مطابقتها على المطبوع. الأرقام بترقيم موقع sunnah.com.</p>
<p class="sign">اسم المراجع: ........................................ التوقيع: ........................ التاريخ: ................</p></section>
<section><h2>أولًا: ما نحتاج رأيكم فيه</h2><ol class="ask">${rec.filter((r) => { const i = item(r.id); return i.needsSource && (!i.sources.length || openSources(i).length) }).map((r) => `<li><a href="#${r.id}">${esc(r.title)}</a>: ${r.sources.filter((s) => !SOURCES[s.id]!.check).map((s) => esc(s.at ?? SOURCES[s.id]!.title)).join('، ') || 'تحديد المصدر'}</li>`).join('')}</ol></section>
<section><h2>ثانيًا: تصحيحات على الدليل المنشور الآن</h2>${fix.map(card).join('')}</section>
${CHAPTERS.map((c) => { const rs = rec.filter((r) => r.chapter === c.n); return rs.length ? `<section><h2>الفصل ${c.n}: ${c.title}</h2>${rs.map(card).join('')}</section>` : '' }).join('')}
<section><h2>الرسومات</h2>${drawings.map(drawCard).join('')}</section></body></html>`
  writeFileSync('docs/guide/review/reviewer-report.html', doc)
  console.log(`docs/guide/review/reviewer-report.html (${Math.round(doc.length / 1024)} KB)`)
}
const CSS = `${DRAWING_VARS}
@page{size:A4;margin:16mm 15mm 16mm}*{box-sizing:border-box}body{font-family:'IBM Plex Sans Arabic',sans-serif;font-size:11.5pt;line-height:1.75;color:#202923;margin:0 auto;max-width:190mm}
h1,h2,h3{font-family:'El Messiri',serif;color:#123D35;line-height:1.4}h1{font-size:34pt;margin:30mm 0 0}h2{font-size:19pt;break-before:page;margin:0 0 5mm}h3{font-size:14pt;margin:0}p{margin:1.2mm 0}
.lead{font-size:18pt;color:#735A24}.cover table{border-collapse:collapse;margin:6mm 0}.cover th,.cover td{border:1px solid #cfd8d1;padding:2mm 4mm;text-align:right}.sign{margin-top:14mm}
article{border:1px solid #cfd8d1;border-radius:3mm;padding:4mm 5mm;margin:0 0 4mm;break-inside:avoid}.meta{display:flex;flex-wrap:wrap;gap:2mm;font-size:9.5pt;align-items:center}.meta span{background:#DCE8DF;border-radius:9mm;padding:0 2.5mm}.meta .st{background:#FFF3D6;color:#5b3d05}.meta .approved{background:#d5efdf;color:#123D35}
blockquote{margin:2mm 0;padding:2mm 4mm;background:#FAF7EF;border-radius:2mm;font-family:Amiri,serif;font-size:16pt;line-height:2}blockquote.q{font-family:'Amiri Quran',Amiri,serif;line-height:2.3}blockquote small,blockquote em{font-family:'IBM Plex Sans Arabic';font-size:9.5pt;font-style:normal;color:#735A24}blockquote em{display:block;color:#8A1F1F}
.src{margin:2mm 0 0;padding:0 5mm 0 0;font-size:10pt}.src small{display:block;color:#4F5B54}.src a{color:#123D35}.warnbox{background:#FFF4D6;padding:2mm 3mm;border-radius:2mm}.open,.src .open{color:#8A1F1F}.dif{background:#EEF3EF;padding:2mm 3mm;border-radius:2mm}.was{color:#8A1F1F}
.decide{display:flex;flex-wrap:wrap;gap:6mm;border-top:1px dashed #b9c4bc;margin-top:3mm;padding-top:2mm;font-size:10.5pt}.decide p{flex:1;border-bottom:1px dotted #999;margin:0}.draw{max-width:80mm;margin:3mm auto}.draw svg{width:100%}
.diff del{background:#FDECEC;color:#8A1F1F}.diff ins{background:#E7F4EC;text-decoration:none;color:#1B6B43}.ask li{margin-bottom:1mm}`
