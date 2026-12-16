/**
 * The guide's approval desk (ADR-014). Nothing here approves by itself: `approve` needs a registered person.
 *   npm run guide sync                                            new fingerprints → history, machine source checks → ledger
 *   npm run guide status
 *   npm run guide reviewer <id> "<الاسم>" <roles,…> "<المؤهل>" "<أضافه>"
 *   npm run guide approve|reject <item|chapter:N> <reviewer> <role> ["ملاحظة"] [--lang=en]
 *   npm run guide withdraw <item> "<من>" "<السبب>" [--lang=ar]
 *   npm run guide diff <item>
 *   npm run guide report                                          docs/guide/review/*.html for the reviewer
 *                                                                 and religious-review.html, the form they fill in
 *   npm run guide import-review <file.json> "<من أدخله>"           the reviewer's decisions → ledger
 *   npm run guide pdf [folder] [--published]                      the proof page and the three booklets
 *   npm run guide audio                                           docs/guide/AUDIO-SCRIPTS.md, what a narrator reads
 *   npm run guide visuals                                         docs/guide/VISUAL-*.md and visual-assets.json
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { allItems, openSources, stateOf, type Item } from '../../src/content/guide/engine'
import type { HistoryEntry, Lang, Ledger, Role, State } from '../../src/content/guide/types'
import { plain, wordDiff } from './diff'
import { writeAudioScripts } from './audio-scripts'
import { writeBooklets } from './booklets'
import { writeReports } from './report'
import { importReview, writeReviewPack } from './review-pack'
import { writeVisuals } from './visuals'

const DATA = 'src/content/guide/data/'
const load = <T>(f: string): T => JSON.parse(readFileSync(DATA + f, 'utf8'))
const save = (f: string, v: unknown) => writeFileSync(DATA + f, JSON.stringify(v, null, 1) + '\n')
const argv = process.argv.slice(2).filter((a) => a !== '--')
const lang = (argv.find((a) => a.startsWith('--lang='))?.slice(7) ?? 'ar') as Lang
const [cmd, ...args] = argv.filter((a) => !a.startsWith('--'))
const ledger = load<Ledger>('ledger.json'), history = load<HistoryEntry[]>('history.json')
const items = allItems(), now = new Date().toISOString()
const fail = (m: string): never => { console.error(m); process.exit(1) }
const pick = (key: string): Item[] => {
  const found = key.startsWith('chapter:') ? items.filter((i) => i.lang === lang && (i.content as { chapter?: number }).chapter === Number(key.slice(8))) : items.filter((i) => i.id === key && i.lang === lang)
  return found.length ? found : fail(`لا يوجد «${key}» (${lang})`)
}

function sync() {
  let added = 0, checked = 0
  for (const i of items) {
    const last = history.filter((h) => h.item === i.id && h.lang === i.lang).at(-1)
    if (last?.hash !== i.hash) { history.push({ item: i.id, lang: i.lang, hash: i.hash, on: now.slice(0, 10), by: process.env.GUIDE_EDITOR || 'فريق المحتوى', content: i.content }); added++ }
    const has = ledger.events.some((e) => e.type === 'source-check' && e.item === i.id && e.lang === i.lang && e.hash === i.hash)
    if (i.needsSource && i.sources.length && !openSources(i).length && !has) { ledger.events.push({ type: 'source-check', item: i.id, lang: i.lang, hash: i.hash, at: now, by: 'فحص آلي: كل المصادر مفتوحة أو مقتطعة من النص الأصلي' }); checked++ }
  }
  save('history.json', history); save('ledger.json', ledger)
  console.log(`السجل التاريخي: +${added}، التحقق من المصدر: +${checked}`)
}
function status() {
  const count: Partial<Record<State, number>> = {}
  for (const i of items) { const s = stateOf(i, ledger); count[s] = (count[s] ?? 0) + 1 }
  console.table(count)
  const open = items.filter((i) => i.needsSource && (!i.sources.length || openSources(i).length))
  console.log(`بلا مصدر متحقق منه (${open.length}):\n` + open.map((i) => `  ${i.id}: ${openSources(i).join('، ') || 'لا مصدر'}`).join('\n'))
}
switch (cmd) {
  case 'sync': sync(); break
  case 'status': status(); break
  case 'reviewer': {
    const [id, name, roles, credentials, by] = args
    if (!id || !name || !roles || !credentials || !by) fail('المطلوب: المعرّف، الاسم، الأدوار، المؤهل، ومن أضافه')
    if (ledger.reviewers.some((r) => r.id === id)) fail('المعرّف مستخدم')
    ledger.reviewers.push({ id: id!, name: name!, roles: roles!.split(',') as Role[], credentials: credentials!, addedOn: now.slice(0, 10), addedBy: by! }); save('ledger.json', ledger); break
  }
  case 'approve': case 'reject': {
    const [key, reviewer, role, note] = args
    const who = ledger.reviewers.find((r) => r.id === reviewer) ?? fail(`المراجع «${reviewer}» غير مسجل`)
    if (!who.roles.includes(role as Role)) fail(`${who.name} ليس له دور ${role}`)
    for (const i of pick(key!)) {
      if (!i.roles.includes(role as Role)) { console.log(`تخطّي ${i.id}: لا يحتاج دور ${role}`); continue }
      if (cmd === 'approve' && i.needsSource && stateOf(i, ledger) === 'draft') { console.log(`تخطّي ${i.id}: لم يُتحقق من مصدره`); continue }
      ledger.events.push({ type: cmd, item: i.id, lang: i.lang, hash: i.hash, at: now, reviewer: who.id, role: role as Role, ...(note ? { note } : {}) }); console.log(`${cmd} ${i.id} ← ${who.name}`)
    }
    save('ledger.json', ledger); break
  }
  case 'withdraw': {
    const [key, by, reason] = args
    if (!by || !reason) fail('المطلوب: العنصر، ومن سحبه، والسبب')
    for (const i of pick(key!)) ledger.events.push({ type: 'withdraw', item: i.id, lang: i.lang, at: now, by: by!, reason: reason! })
    save('ledger.json', ledger); break
  }
  case 'diff': {
    const h = history.filter((x) => x.item === args[0] && x.lang === lang)
    if (h.length < 2) { console.log('لم يتغير النص بعد أول تسجيل'); break }
    console.log(wordDiff(plain(h.at(-2)!.content), plain(h.at(-1)!.content)).map((p) => (p.op === 'same' ? p.text : p.op === 'del' ? `[-${p.text}-]` : `{+${p.text}+}`)).join('')); break
  }
  case 'report': mkdirSync('docs/guide/review', { recursive: true }); writeReports(items, ledger, history); writeReviewPack(items, ledger); break
  case 'import-review': {
    if (!args[0] || !args[1]) fail('المطلوب: ملف القرارات، ومن أدخله')
    const log = importReview(args[0]!, items, ledger, args[1]!); save('ledger.json', ledger)
    console.log(`اعتُمد ${log.approve}، رُفض أو يحتاج تصحيحًا ${log.reject}`)
    if (log.changed.length) console.log(`تغيّر نصها بعد المراجعة، فلم تُحسب: ${log.changed.join('، ')}`)
    if (log.noSource.length) console.log(`وافق عليها المراجع وينقصها مصدر موثق: ${log.noSource.join('، ')}`)
    for (const n of log.notes) console.log(`  ${n.id} [${n.decision}] ${n.note}`)
    break
  }
  case 'pdf': await writeBooklets(args[0] ?? 'dist/guide', argv.includes('--published')); break
  case 'audio': writeAudioScripts(); break
  case 'visuals': writeVisuals(); break
  default: fail('الأوامر: sync، status، reviewer، approve، reject، withdraw، diff، report، import-review، pdf، audio، visuals')
}
