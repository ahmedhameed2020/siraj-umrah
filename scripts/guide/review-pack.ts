/**
 * The religious reviewer's package: one file that opens on a phone or computer without our site, holds everything a person must
 * judge, keeps the decisions as they are made, and hands them back as a file for `npm run guide import-review`.
 * Every card says what a program checked; none of that counts as an approval (ADR-014).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { CHAPTERS } from '../../src/content/guide/chapters'
import texts from '../../src/content/guide/data/texts.json'
import pictures from '../../src/content/guide/data/pictures.json'
import { ayah, fingerprint, hadith, openSources, stateOf, type Item } from '../../src/content/guide/engine'
import { PICTURES } from '../../src/content/guide/pictures'
import { RECORDS } from '../../src/content/guide/records'
import { SOURCES } from '../../src/content/guide/sources'
import type { GuideRecord, Ledger } from '../../src/content/guide/types'
import { DRAWING_VARS, FONT_CSS } from './print-css'
import { esc } from './report'

const RULING: Record<string, string> = { pillar: 'ركن', obligation: 'واجب', sunnah: 'سنة', prohibited: 'محظور', permissible: 'جائز', custom: 'عادة شائعة', difference: 'فيه خلاف' }
const chapter = (n: number) => CHAPTERS.find((c) => c.n === n)?.title ?? ''
interface Card { id: string; hash: string; title: string; meta?: string[]; body: string; ask?: string; opt?: boolean }

export function writeReviewPack(items: Item[], ledger: Ledger) {
  const item = (id: string) => items.find((i) => i.id === id && i.lang === 'ar')!
  const p = (s: string | undefined, label = '') => (s ? `<p>${label && `<b>${label}</b> `}${esc(s)}</p>` : '')
  const quran = (k: string) => `<blockquote class="q">﴿${esc(ayah(k).text)}﴾<cite>${esc(ayah(k).ref)}</cite></blockquote>`
  const narration = (k: string) => { const h = hadith(k); return `<blockquote>${esc(h.text)}<cite>${esc(h.ref)}${h.grades?.length ? `<br>الحكم المنقول: ${esc(h.grades.join('، '))}` : ''}${h.emended?.length ? `<br><strong>أصلح البرنامج حروفًا في النقل: ${esc(h.emended.join('، '))}</strong>` : ''}</cite></blockquote>` }
  const sourceList = (r: GuideRecord) => (r.sources.length ? `<div class="src"><b>المصادر</b><ul>${r.sources.map((s) => { const x = SOURCES[s.id]!; return `<li${x.check ? '' : ' class="open"'}>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}، ${esc(x.publisher)}${s.at ? ` (${esc(s.at)})` : ''}${x.check ? '' : '. لم نتحقق منه'}</li>` }).join('')}</ul></div>` : '')
  const missing = (r: GuideRecord) => {
    const i = item(r.id)
    if (!i.needsSource || (i.sources.length && !openSources(i).length)) return undefined
    return `نحتاج منكم مصدرًا أو توجيهًا: ${r.sources.filter((s) => !SOURCES[s.id]!.check).map((s) => s.at ?? SOURCES[s.id]!.title).join('، ') || 'تحديد المصدر'}`
  }
  const card = (r: GuideRecord): Card => ({
    id: r.id, hash: item(r.id).hash, title: r.replaces ? 'تصحيح مقترح' : r.title, ask: missing(r), opt: !item(r.id).roles.includes('sharia'),
    meta: [r.kind === 'correction' ? '' : `الفصل ${r.chapter}: ${chapter(r.chapter)}`, r.ruling ? `الحكم المكتوب: ${RULING[r.ruling]}` : '', r.dua ? { narrated: 'مأثور في موضعه', quran: 'من القرآن', general: 'دعاء صحيح غير مخصوص بالموضع' }[r.dua.type] : ''].filter(Boolean),
    body: [
      r.replaces && `<p class="was"><b>المنشور الآن:</b> ${esc(r.replaces.was)}</p><p><b>المقترح:</b> ${esc(r.title)}</p>`,
      r.dua && `<p><b>متى:</b> ${esc(r.dua.when)}${r.dua.repeat ? `. ${esc(r.dua.repeat)}` : ''}</p>`,
      r.body.length > 1 ? `<ul>${r.body.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : r.body.map((b) => p(b)).join(''),
      r.notice && `<p class="warnbox"><b>تنبيه:</b> ${esc(r.notice)}</p>`, p(r.correct, 'الصواب:'), p(r.why, 'السبب:'), p(r.men, 'للرجل:'), p(r.women, 'للمرأة:'),
      (r.quran ?? []).map(quran).join(''), (r.hadith ?? []).map(narration).join(''),
      r.difference && `<p class="dif"><b>الخلاف كما كتبناه:</b> ${esc(r.difference)}</p>`, sourceList(r),
    ].filter(Boolean).join(''),
  })
  const usedIn = (key: 'quran' | 'hadith', k: string) => RECORDS.filter((r) => r[key]?.includes(k)).map((r) => r.title)
  const rec = RECORDS.filter((r) => r.kind !== 'correction')
  const religious = (r: GuideRecord) => item(r.id).roles.includes('sharia')
  const svgs = items.filter((i) => i.id.startsWith('drawing.'))
  const groups: { id: string; name: string; lead: string; cards: Card[] }[] = [
    { id: 'texts', name: 'النصوص والأحكام', lead: 'نص كل خطوة كما سيقرؤه المعتمر، ومعه الحكم المكتوب بجانبه.', cards: rec.filter((r) => (r.kind === 'lesson' || r.kind === 'faq') && religious(r)).map(card) },
    { id: 'mistakes', name: 'الأخطاء الشائعة', lead: 'هل العبارة صحيحة؟ وهل وصفها بالخطأ في محله؟', cards: rec.filter((r) => r.kind === 'mistake').map(card) },
    { id: 'duas', name: 'الأدعية والأذكار', lead: 'اللفظ والضبط والموضع وعدد المرات.', cards: rec.filter((r) => r.kind === 'dua').map(card) },
    { id: 'hadith', name: 'الأحاديث', lead: 'اقتُطعت آليًا من نسخة رقمية بترقيم sunnah.com. نرجو مطابقة اللفظ والعزو والحكم على المطبوع.', cards: Object.keys(texts.hadith).map((k): Card => ({ id: `h:${k}`, hash: fingerprint(hadith(k).text), title: hadith(k).ref, meta: usedIn('hadith', k).length ? [`ورد في: ${usedIn('hadith', k).join('، ')}`] : ['مرجع لحكم، لا يظهر نصه'], body: `${narration(k)}<p class="src"><a href="${esc(hadith(k).url)}" target="_blank" rel="noopener">افتح النص الكامل</a></p>` })) },
    { id: 'quran', name: 'الآيات', lead: 'من مصحف تنزيل بالرسم العثماني، وطابقها البرنامج حرفًا بحرف. المطلوب: صحة موضع الاستشهاد والاقتطاع.', cards: Object.keys(texts.quran).map((k): Card => ({ id: `q:${k}`, hash: fingerprint(ayah(k).text), title: ayah(k).ref, meta: [`ورد في: ${usedIn('quran', k).join('، ') || 'مرجع'}`], body: quran(k) })) },
    { id: 'differences', name: 'مسائل الخلاف', lead: 'هل الخلاف منقول بدقة؟ وهل يصح ذكره لعامة المعتمرين؟', cards: rec.filter((r) => r.difference).map((r): Card => ({ id: `d:${r.id}`, hash: fingerprint(r.difference), title: r.title, meta: [`الفصل ${r.chapter}: ${chapter(r.chapter)}`], body: `<p><b>ما يقرؤه المعتمر أولًا:</b> ${esc(r.body.join(' '))}</p><p class="dif"><b>الخلاف كما كتبناه:</b> ${esc(r.difference!)}</p>${sourceList(r)}` })) },
    { id: 'sources', name: 'المصادر', lead: 'هل تقبلون هذا المرجع أساسًا للدليل؟', cards: Object.values(SOURCES).filter((s) => !s.id.includes(':') && s.id !== 'needed').map((s): Card => ({ id: `s:${s.id}`, hash: fingerprint(s.url), title: s.title, meta: [s.publisher], ask: s.check ? undefined : 'لم نتحقق من هذا المصدر بعد', body: `${s.url ? `<p><a href="${esc(s.url)}" target="_blank" rel="noopener">افتح المصدر</a></p>` : ''}${s.check ? `<p>${{ cut: 'اقتُطع آليًا', read: 'فُتحت الصفحة وقُرئت', owner: 'تحقق منه صاحب المشروع' }[s.check.method]} في <bdi dir="ltr">${s.check.on}</bdi>${s.check.note ? `. ${esc(s.check.note)}` : ''}</p>` : ''}<p class="used">يعتمد عليه ${RECORDS.filter((r) => r.sources.some((x) => x.id === s.id)).length} نصًا</p>` })) },
    { id: 'visuals', name: 'الرسوم والصور', lead: 'صحة المواضع والمسارات، وهيئة الإحرام، وخلو الصورة مما لا يليق.', cards: [
      ...svgs.map((i): Card => { const c = i.content as { title: string; alt: string; svg: string }; return { id: i.id, hash: i.hash, title: c.title, meta: ['رسم دقيق بالكود'], body: `<div class="draw">${c.svg}</div><p>${esc(c.alt)}</p>` } }),
      ...PICTURES.map((x): Card => ({ id: `picture.${x.id}`, hash: item(`picture.${x.id}`).hash, title: x.alt, meta: ['صورة مولّدة بالذكاء الاصطناعي'], opt: !x.roles.includes('sharia'), body: `<img src="data:image/webp;base64,${(pictures as Record<string, { data: string }>)[x.id]!.data}" alt="${esc(x.alt)}">${x.labels ? `<ol>${x.labels.map((l) => `<li>${esc(l.ar)}</li>`).join('')}</ol>` : ''}` })),
    ] },
    { id: 'fixes', name: 'تصحيح المنشور', lead: 'عبارات في الدليل المنشور الآن على الموقع نقترح تعديلها.', cards: RECORDS.filter((r) => r.kind === 'correction').map(card) },
    { id: 'practical', name: 'إرشادات عملية', lead: 'لا حكم فيها، ومراجعتها اختيارية.', cards: rec.filter((r) => !religious(r) && r.kind !== 'mistake').map((r) => ({ ...card(r), opt: true })) },
  ]
  const required = groups.flatMap((g) => g.cards).filter((c) => !c.opt).length
  const draw = (c: Card) => `<article id="x-${esc(c.id)}" data-id="${esc(c.id)}" data-hash="${c.hash}"${c.opt ? ' data-opt' : ''}${c.ask ? ' data-ask' : ''}>
<h3>${esc(c.title)}</h3><p class="meta">${[...(c.meta ?? []), c.opt ? 'اختياري' : ''].filter(Boolean).map((m) => `<span>${esc(m)}</span>`).join('')}</p>${c.ask ? `<p class="ask">${esc(c.ask)}</p>` : ''}${c.body}
<fieldset><legend class="sr">قراركم في: ${esc(c.title)}</legend>${[['approve', 'معتمد'], ['edit', 'يحتاج تصحيحًا'], ['reject', 'مرفوض']].map(([v, l]) => `<label class="${v}"><input type="radio" name="${esc(c.id)}" value="${v}"><span>${l}</span></label>`).join('')}</fieldset>
<label class="note"><span>النص المصحح أو سبب الرفض</span><textarea rows="2"></textarea></label></article>`
  const doc = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>حزمة المراجعة الشرعية لرفيق المعتمر</title><style>${FONT_CSS}${CSS}</style></head><body>
<header class="top"><h1>حزمة المراجعة الشرعية</h1><p class="sub">دليل «رفيق المعتمر»، حملة سراج الحرمين</p>
<p>فضيلة الشيخ، اختاروا لكل بطاقة: معتمد، أو يحتاج تصحيحًا، أو مرفوض. تُحفظ اختياراتكم على هذا الجهاز، ويمكنكم الإكمال لاحقًا. عند الانتهاء اضغطوا «تصدير القرارات» وأرسلوا الملف إلينا.</p>
<p class="warn">ما كُتب أنه «تحقق منه» فحصه برنامج أو فريق المحتوى. وليس اعتمادًا شرعيًا. الاعتماد قراركم وحده، ولا يُنشر شيء قبله.</p>
<div class="who"><label>الاسم<input id="name" autocomplete="name"></label><label>المؤهل أو الجهة<input id="cred"></label></div></header>
<nav id="tabs" aria-label="أقسام المراجعة">${groups.map((g) => `<button type="button" data-tab="${g.id}">${g.name}<small></small></button>`).join('')}</nav>
<div class="filter"><label><input type="checkbox" id="left"> ما لم أراجعه فقط</label><label><input type="checkbox" id="ask"> ما يحتاج رأيي أولًا</label></div>
<main>${groups.map((g) => `<section id="g-${g.id}"><h2>${g.name}</h2><p class="lead">${g.lead}</p>${g.cards.map(draw).join('')}<p class="none" hidden>لا بطاقات هنا بهذا الاختيار.</p></section>`).join('')}</main>
<footer><div><progress max="${required}" value="0"></progress><span id="count"></span></div><button type="button" id="save">تصدير القرارات</button><button type="button" id="copy">نسخ</button><button type="button" id="print">طباعة</button><p id="said" role="status"></p></footer>
<p class="paper">اسم المراجع: .............................. التوقيع: .................... التاريخ: ..............</p>
<script>${JS.replace('__VERSION__', fingerprint(items.map((i) => i.hash)))}</script></body></html>`
  writeFileSync('docs/guide/review/religious-review.html', doc)
  console.log(`docs/guide/review/religious-review.html (${Math.round(doc.length / 1024)} KB): ${groups.map((g) => `${g.name} ${g.cards.length}`).join('، ')}. المطلوب ${required}. المعتمد في السجل ${items.filter((i) => stateOf(i, ledger) === 'approved').length}`)
}

export interface Decisions { version: string; reviewer: { name: string; credentials: string }; at: string; decisions: { id: string; hash: string; decision: 'approve' | 'edit' | 'reject'; note: string }[] }
/** Puts a reviewer's file into the ledger. Only what was decided on the exact current wording counts; the rest is listed. */
export function importReview(file: string, items: Item[], ledger: Ledger, by: string) {
  const d = JSON.parse(readFileSync(file, 'utf8')) as Decisions
  if (!d.reviewer?.name?.trim() || !d.reviewer.credentials?.trim()) throw new Error('الملف بلا اسم المراجع أو مؤهله')
  let who = ledger.reviewers.find((r) => r.name === d.reviewer.name.trim())
  if (!who) { who = { id: `r${ledger.reviewers.length + 1}`, name: d.reviewer.name.trim(), roles: ['sharia'], credentials: d.reviewer.credentials.trim(), addedOn: d.at.slice(0, 10), addedBy: by }; ledger.reviewers.push(who) }
  const log = { approve: 0, reject: 0, changed: [] as string[], noSource: [] as string[], notes: [] as typeof d.decisions }
  for (const x of d.decisions) {
    const i = items.find((y) => y.id === x.id && y.lang === 'ar')
    // Quotes, sources and differences are judged on their own cards, but are published only inside a text: anything but «معتمد» goes back to the team.
    if (!i || !i.roles.includes('sharia')) { if (x.decision !== 'approve' || x.note) log.notes.push(x); continue }
    if (i.hash !== x.hash) { log.changed.push(x.id); continue }
    if (x.decision === 'approve' && i.needsSource && stateOf(i, ledger) === 'draft') { log.noSource.push(x.id); log.notes.push(x); continue }
    const type = x.decision === 'approve' ? 'approve' as const : 'reject' as const
    ledger.events.push({ type, item: i.id, lang: 'ar', hash: i.hash, at: d.at, reviewer: who.id, role: 'sharia', ...(x.note ? { note: `${x.decision === 'edit' ? 'تصحيح: ' : ''}${x.note}` } : {}) })
    log[type]++
  }
  return log
}

const JS = `
const KEY='rafiq-review',V='__VERSION__',$=(s,e=document)=>e.querySelector(s),$$=(s,e=document)=>[...e.querySelectorAll(s)];
let d={who:{},x:{}};try{const o=JSON.parse(localStorage.getItem(KEY));if(o&&o.x)d=o}catch{}
const keep=()=>{try{localStorage.setItem(KEY,JSON.stringify(d))}catch{}};
const cards=$$('article'),say=t=>{$('#said').textContent=t};let tab='texts';
const of=c=>{const v=d.x[c.dataset.id];return v&&v.hash===c.dataset.hash?v:null};
function paint(c){const v=of(c);c.dataset.state=v?v.decision:'';$$('input',c).forEach(i=>i.checked=!!v&&v.decision===i.value);const t=$('textarea',c);if(document.activeElement!==t)t.value=v?v.note:''}
function count(){const req=cards.filter(c=>!('opt' in c.dataset)),n=req.filter(of).length;$('progress').value=n;$('#count').textContent='راجعتم '+n+' من '+req.length;
$$('#tabs button').forEach(b=>{const l=$$('article',$('#g-'+b.dataset.tab));$('small',b).textContent=l.filter(of).length+'/'+l.length;b.setAttribute('aria-pressed',b.dataset.tab===tab)})}
function show(){const left=$('#left').checked,ask=$('#ask').checked;$$('section').forEach(s=>{s.classList.toggle('on',s.id==='g-'+tab);let n=0;$$('article',s).forEach(c=>{c.hidden=(left&&!!of(c)&&!c.contains(document.activeElement))||(ask&&!('ask' in c.dataset));if(!c.hidden)n++});$('.none',s).hidden=n>0});count()}
cards.forEach(c=>{paint(c);c.addEventListener('change',e=>{if(e.target.type==='radio'){d.x[c.dataset.id]={hash:c.dataset.hash,decision:e.target.value,note:$('textarea',c).value.trim()};keep();paint(c);count();say('');if(e.target.value!=='approve')$('textarea',c).focus()}});
$('textarea',c).addEventListener('input',e=>{const v=of(c);if(v){v.note=e.target.value.trim();keep()}})});
for(const k of ['name','cred']){const i=$('#'+k);i.value=d.who[k]||'';i.addEventListener('input',()=>{d.who[k]=i.value;keep()})}
$$('#tabs button').forEach(b=>b.addEventListener('click',()=>{tab=b.dataset.tab;show();b.scrollIntoView({inline:'center',block:'nearest'});scrollTo(0,$('#tabs').offsetTop)}));$('#left').onchange=$('#ask').onchange=show;
function out(){if(!d.who.name||!d.who.cred){say('اكتبوا الاسم والمؤهل أولًا، في أعلى الصفحة.');$('#name').focus();return null}
const l=cards.map(c=>{const v=of(c);return v&&{id:c.dataset.id,hash:v.hash,decision:v.decision,note:v.note}}).filter(Boolean);if(!l.length){say('لم تختاروا أي قرار بعد.');return null}
const bare=l.filter(x=>x.decision!=='approve'&&!x.note);if(bare.length){const c=cards.find(c=>c.dataset.id===bare[0].id);$('#left').checked=$('#ask').checked=false;tab=c.closest('section').id.slice(2);show();$('textarea',c).focus();say('اكتبوا التصحيح أو السبب لهذه البطاقة. بقي '+bare.length+'.');return null}
return JSON.stringify({version:V,reviewer:{name:d.who.name.trim(),credentials:d.who.cred.trim()},at:new Date().toISOString(),decisions:l},null,1)}
$('#save').onclick=()=>{const t=out();if(!t)return;const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'application/json'}));a.download='rafiq-review.json';a.click();say('حُفظ الملف باسم rafiq-review.json. إن لم تجدوه فاستعملوا «نسخ» وألصقوا النص في رسالة.')};
$('#copy').onclick=async()=>{const t=out();if(!t)return;try{await navigator.clipboard.writeText(t);say('نُسخت القرارات. ألصقوها في رسالة إلينا.')}catch{const a=document.createElement('textarea');a.value=t;document.body.append(a);a.select();say(document.execCommand('copy')?'نُسخت القرارات. ألصقوها في رسالة إلينا.':'تعذر النسخ. استعملوا «تصدير القرارات».');a.remove()}};
$('#print').onclick=()=>window.print();show()`

const CSS = `${DRAWING_VARS}
*{box-sizing:border-box}:root{color-scheme:light}body{margin:0;background:#EEF2EC;color:#202923;font:17px/1.8 'IBM Plex Sans Arabic',sans-serif;padding-bottom:170px}h1,h2,h3{font-family:'El Messiri',serif;color:#123D35;line-height:1.45;margin:0}a{color:#14614A}button,input,textarea{font:inherit;color:inherit}:focus-visible{outline:3px solid #A8842C;outline-offset:2px}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}[hidden]{display:none!important}
.top{background:#123D35;color:#E6EEE8;padding:28px max(18px,calc(50% - 360px)) 24px}.top h1{color:#fff;font-size:32px}.top .sub{color:#E2CF9A;margin:0 0 12px}.top p{margin:8px 0;max-width:64ch}.top .warn{border-inline-start:4px solid #E2CF9A;padding-inline-start:12px;color:#fff}.who{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px}.who input{display:block;width:100%;min-height:50px;border:0;border-radius:10px;padding:0 14px;background:#fff;color:#202923}
#tabs{position:sticky;top:0;z-index:2;display:flex;gap:4px;overflow-x:auto;background:#fff;padding:8px max(12px,calc(50% - 360px));border-bottom:1px solid #cfd8d1;scrollbar-width:none}#tabs button{flex:none;min-height:52px;padding:4px 14px;border:0;border-radius:10px;background:none;line-height:1.4;cursor:pointer}#tabs button[aria-pressed=true]{background:#123D35;color:#fff}#tabs small{display:block;direction:ltr;font-size:13px;opacity:.8}
.filter{display:flex;flex-wrap:wrap;gap:4px 24px;max-width:720px;margin:12px auto 0;padding:0 18px}.filter label{display:flex;align-items:center;gap:8px;min-height:44px}.filter input,fieldset input{flex:none;width:20px;height:20px;accent-color:#14614A}main{max-width:756px;margin:0 auto;padding:8px 18px}section{display:none}section.on{display:block}h2{font-size:25px;margin-top:12px}.lead{margin:2px 0 14px;color:#4F5B54}
.warnbox{background:#FFF4D6;border:1px solid #B98900;border-radius:10px;padding:10px 14px;color:#3d2c00}article{background:#fff;border-radius:14px;padding:16px 18px;margin:0 0 14px;border-inline-start:6px solid #cfd8d1;scroll-margin-top:90px}article[data-state=approve]{border-color:#2F8A5F}article[data-state=edit]{border-color:#C28A1C}article[data-state=reject]{border-color:#A33A2C}h3{font-size:20px}article p{margin:6px 0}article ul{margin:6px 0;padding-inline-start:22px}.meta{display:flex;flex-wrap:wrap;gap:2px 16px;font-size:15px;color:#735A24}.ask{background:#FFF3D6;color:#5B3D05;padding:8px 12px;border-radius:8px}.dif{background:#EEF3EF;padding:8px 12px;border-radius:8px}.was{color:#8A1F1F}
blockquote{margin:10px 0;font-family:Amiri,serif;font-size:25px;line-height:2;color:#123D35}blockquote.q{font-family:'Amiri Quran',Amiri,serif;line-height:2.3}cite{display:block;font:15px/1.7 'IBM Plex Sans Arabic';color:#5b665f}cite strong{color:#8A1F1F;font-weight:500}.src{font-size:15px;color:#4F5B54;overflow-wrap:anywhere}.src ul{margin:0}.src .open{color:#8A1F1F}.draw{max-width:440px;margin:10px auto}.draw svg,article img{display:block;width:100%;height:auto}article img{max-width:380px;margin:10px auto;border-radius:10px}
fieldset{display:grid;grid-template-columns:1fr 1.35fr 1fr;gap:8px;border:0;border-top:1px solid #dfe6e0;margin:14px 0 0;padding:14px 0 0}fieldset label{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:4px 8px;border:1.5px solid #b9c4bc;border-radius:10px;font-weight:600;font-size:16px;line-height:1.4;cursor:pointer}fieldset label:has(:checked).approve{background:#DDF1E5;border-color:#2F8A5F}fieldset label:has(:checked).edit{background:#FFF0CC;border-color:#C28A1C}fieldset label:has(:checked).reject{background:#FBE3DF;border-color:#A33A2C}.note{display:none;margin-top:10px;font-size:15px}[data-state=edit] .note,[data-state=reject] .note{display:block}.note textarea{display:block;width:100%;padding:10px 12px;border:1.5px solid #b9c4bc;border-radius:10px;font-size:17px}
footer{position:fixed;inset:auto 0 0;z-index:3;display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center;background:#fff;border-top:1px solid #cfd8d1;padding:10px max(14px,calc(50% - 360px)) calc(10px + env(safe-area-inset-bottom))}footer div{grid-column:1/-1;display:flex;align-items:center;gap:12px;font-size:15px}progress{flex:1;height:10px;accent-color:#14614A}footer button{min-height:50px;border:0;border-radius:10px;padding:0 16px;background:#E4ECE5;font-weight:600;cursor:pointer}footer #save{background:#123D35;color:#fff}#said{grid-column:1/-1;margin:0;font-size:15px}#said:empty{display:none}.paper{display:none}
@media print{@page{size:A4;margin:14mm}body{background:#fff;padding:0;font-size:11pt}section{display:block!important;break-before:page}article{break-inside:avoid;border:1px solid #b9c4bc;padding:3mm 4mm;margin-bottom:3mm}[hidden]:not(.none){display:block!important}blockquote{font-size:16pt}h3{font-size:13pt}h2{font-size:18pt}#tabs,.filter,footer,.who{display:none}.top{background:none;color:#202923;padding:0}.top :is(h1,.sub,.warn){color:#123D35}.note{display:block!important}.note textarea{border:0;border-bottom:1px dotted #777;border-radius:0;height:8mm}fieldset label{min-height:0;border:0;justify-content:flex-start}article img{max-width:60mm}.draw{max-width:75mm}.paper{display:block;margin-top:10mm}}`
