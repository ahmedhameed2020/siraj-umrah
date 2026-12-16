import { createHash } from 'node:crypto'
import ledgerJson from './data/ledger.json'
import texts from './data/texts.json'
import { AUDIO } from './audio'
import { CHAPTERS } from './chapters'
import { ILLUSTRATIONS } from './illustrations'
import { PICTURES, type Picture } from './pictures'
import { RECORDS } from './records'
import { SOURCES } from './sources'
import { TRANSLATIONS, chapterTitle, meaningOf, termOf, type Translation } from './translations'
import type { AudioTrack, GuideRecord, Illustration, Lang, Ledger, Role, State } from './types'

/**
 * Which content may be shown (ADR-014). Approval belongs to a fingerprint, not to a name: change one letter of a
 * record, its quotes or its sources, and the fingerprint no longer matches any approval, so it is a draft again.
 * Server only: drafts must never reach a browser on the live site.
 */
export const OFFICIAL_DAYS = 90

type Quote = { text: string; ref: string; url: string; grades?: string[]; emended?: string[] }
const HADITH = texts.hadith as Record<string, { text: string; bookName: string; number: string; url: string; grades: string[]; emended?: string[] }>
const QURAN = texts.quran as Record<string, { text: string; surahName: string; ayah: number; url: string }>
export function hadith(key: string): Quote {
  const h = HADITH[key]; if (!h) throw new Error(`No narration "${key}"`)
  return { text: h.text, ref: `${h.bookName} ${h.number}`, url: h.url, grades: h.grades, emended: h.emended }
}
export function ayah(key: string): Quote {
  const q = QURAN[key]; if (!q) throw new Error(`No ayah "${key}"`)
  return { text: q.text, ref: `${q.surahName}: ${q.ayah}`, url: q.url }
}

const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}` : JSON.stringify(v)
export const fingerprint = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex').slice(0, 16)

/** Everything a reader sees or relies on: this is what is fingerprinted, kept in the history and compared. */
export function contentOf(r: GuideRecord) {
  const { editions: _e, officialSeen: _o, ...rest } = r
  return { ...rest, quranText: r.quran?.map((k) => ayah(k).text), hadithText: r.hadith?.map((k) => hadith(k).text) }
}
export const hashOf = (r: GuideRecord) => fingerprint(contentOf(r))
export const illustrationHash = (i: Illustration) => fingerprint({ title: i.title, alt: i.alt, svg: i.svg })
const meaningsOf = (r: GuideRecord, lang: Exclude<Lang, 'ar'>) => Object.fromEntries([...(r.quran ?? []), ...(r.hadith ?? [])].map((k) => [k, meaningOf(lang, k)]))
const duaIn = (r: GuideRecord, lang: Lang) => r.dua && { ...r.dua, category: termOf(lang, r.dua.category), when: termOf(lang, r.dua.when), repeat: r.dua.repeat && termOf(lang, r.dua.repeat) }
/** Everything a translator approves: the words, the meaning of each quote, and the dua's own labels. */
export const translationHash = (r: GuideRecord, lang: Exclude<Lang, 'ar'>, t: Translation) => fingerprint({ lang, arabic: hashOf(r), t, meanings: meaningsOf(r, lang), dua: duaIn(r, lang) })
export const pictureHash = (p: Picture) => fingerprint({ sha: p.sha, alt: p.alt, record: p.record, labels: p.labels })
export const audioHash = (a: AudioTrack) => fingerprint(a)

export interface Item { id: string; lang: Lang; hash: string; roles: Role[]; sources: string[]; needsSource: boolean; officialSeen?: string; official?: boolean; content: unknown; title: string }
const rolesOf = (r: GuideRecord): Role[] => (r.nature === 'religious' ? ['sharia'] : r.quran || r.hadith ? ['editor', 'sharia'] : ['editor'])

/** Every thing that needs approving, each with its own fingerprint: texts, translations, drawings, recordings. */
export function allItems(records: GuideRecord[] = RECORDS, illustrations = ILLUSTRATIONS, audio = AUDIO, pictures = PICTURES): Item[] {
  return [
    ...records.map((r): Item => ({ id: r.id, lang: 'ar', hash: hashOf(r), roles: rolesOf(r), sources: r.sources.map((s) => s.id), needsSource: r.nature !== 'practical', official: r.nature === 'official', officialSeen: r.officialSeen, content: contentOf(r), title: r.title })),
    ...(['en', 'ur'] as const).flatMap((lang) => Object.entries(TRANSLATIONS[lang]).flatMap(([id, t]) => {
      const r = records.find((x) => x.id === id)
      return r ? [{ id, lang, hash: translationHash(r, lang, t), roles: ['translation'] as Role[], sources: [], needsSource: false, content: { ...t, quoteMeaning: meaningsOf(r, lang), dua: duaIn(r, lang) }, title: t.title }] : []
    })),
    ...illustrations.map((i): Item => ({ id: `drawing.${i.id}`, lang: 'ar', hash: illustrationHash(i), roles: i.roles, sources: [], needsSource: false, content: { title: i.title, alt: i.alt, svg: i.svg }, title: i.title })),
    ...pictures.map((p): Item => ({ id: `picture.${p.id}`, lang: 'ar', hash: pictureHash(p), roles: p.roles, sources: [], needsSource: false, content: { alt: p.alt, sha: p.sha, record: p.record }, title: p.alt })),
    ...audio.map((a): Item => ({ id: `audio.${a.id}`, lang: a.lang, hash: audioHash(a), roles: ['sharia'], sources: [], needsSource: false, content: a, title: a.title })),
  ]
}

export const LEDGER = ledgerJson as unknown as Ledger
const DAY = 86_400_000

/** Sources of an item that nobody has opened yet. */
export const openSources = (i: Pick<Item, 'sources'>) => i.sources.filter((s) => !SOURCES[s]?.check)

export function stateOf(i: Item, ledger: Ledger = LEDGER, today: Date = new Date()): State {
  const mine = ledger.events.filter((e) => e.item === i.id && e.lang === i.lang)
  const cut = mine.map((e) => e.type).lastIndexOf('withdraw')
  const since = mine.slice(cut + 1)
  const decided = since.filter((e) => (e.type === 'approve' || e.type === 'reject') && e.hash === i.hash)
  const ok = i.roles.every((role) => {
    const last = decided.filter((e) => 'role' in e && e.role === role).at(-1)
    return last?.type === 'approve' && ledger.reviewers.some((r) => r.id === last.reviewer && r.roles.includes(role) && r.name.trim() !== '')
  })
  const checked = !i.needsSource || (i.sources.length > 0 && openSources(i).length === 0 && since.some((e) => e.type === 'source-check' && e.hash === i.hash))
  if (ok && checked) {
    if (i.official && (!i.officialSeen || today.getTime() - Date.parse(i.officialSeen) > OFFICIAL_DAYS * DAY)) return 'expired'
    return 'approved'
  }
  if (cut >= 0 && !decided.some((e) => e.type === 'approve')) return 'withdrawn'
  if (decided.some((e) => e.type === 'reject')) return 'rejected'
  return checked && i.needsSource ? 'source-checked' : 'draft'
}

// ─────────────────────────── What a page may show ───────────────────────────

export interface View {
  id: string; chapter: number; kind: GuideRecord['kind']; ruling?: GuideRecord['ruling']; title: string; body: string[]; men?: string; women?: string
  correct?: string; why?: string; difference?: string; notice?: string; review?: string; route?: GuideRecord['route']; dua?: GuideRecord['dua']
  quotes: { kind: 'quran' | 'hadith'; text: string; ref: string; meaning?: string }[]
  sources: { title: string; at?: string; url: string }[]
  drawing?: { title: string; alt: string; svg: string }; audio?: AudioTrack; picture?: { src: string; alt: string; width: number; height: number; bytes: number; labels?: { x: number; y: number; text: string }[] }
  /** Only in preview: what still stands between this record and publishing. */
  state: State
}
export interface PublishedGuide { version: string; preview: boolean; records: View[]; chapters: { n: number; title: string; count: number }[]; withdrawn: string[] }
export interface Options { lang?: Lang; preview?: boolean; ledger?: Ledger; records?: GuideRecord[]; illustrations?: Illustration[]; audio?: AudioTrack[]; pictures?: Picture[]; today?: Date }

export function buildGuide(o: Options = {}): PublishedGuide {
  const { lang = 'ar', preview = false, ledger = LEDGER, records = RECORDS, illustrations = ILLUSTRATIONS, audio = AUDIO, pictures = PICTURES, today = new Date() } = o
  const items = allItems(records, illustrations, audio, pictures)
  const item = (id: string, l: Lang = 'ar') => items.find((i) => i.id === id && i.lang === l)
  const state = (id: string, l: Lang = 'ar'): State => { const i = item(id, l); return i ? stateOf(i, ledger, today) : 'draft' }
  const ok = (id: string, l: Lang = 'ar') => state(id, l) === 'approved'
  const used: string[] = []
  const views = records.filter((r) => r.kind !== 'correction').flatMap((r): View[] => {
    if (!preview && !ok(r.id)) return []
    const t = lang === 'ar' ? undefined : TRANSLATIONS[lang][r.id]
    if (lang !== 'ar' && (!t || (!preview && !ok(r.id, lang)))) return []
    const d = illustrations.find((i) => i.id === r.illustration)
    const drawing = d && lang === 'ar' && (preview || ok(`drawing.${d.id}`)) ? d : undefined
    const track = audio.find((a) => a.record === r.id && a.lang === lang && a.licence.trim() !== '' && a.textHash === hashOf(r) && ok(`audio.${a.id}`, lang))
    const p = pictures.find((x) => x.record === r.id), picture = p && (preview || ok(`picture.${p.id}`)) ? p : undefined
    used.push(`${r.id}:${item(r.id, lang)?.hash}`, ...(drawing ? [`drawing.${drawing.id}:${illustrationHash(drawing)}`] : []), ...(track ? [`audio.${track.id}:${audioHash(track)}`] : []), ...(picture ? [`picture.${picture.id}:${pictureHash(picture)}`] : []))
    const w = t ?? r
    return [{
      id: r.id, chapter: r.chapter, kind: r.kind, ruling: r.ruling, title: w.title, body: w.body, men: w.men, women: w.women, correct: w.correct, why: w.why, difference: w.difference, notice: w.notice, review: w.review,
      route: r.route, dua: duaIn(r, lang),
      quotes: [...(r.quran ?? []).map((k) => ({ kind: 'quran' as const, text: ayah(k).text, ref: ayah(k).ref, meaning: lang === 'ar' ? undefined : meaningOf(lang, k) })), ...(r.hadith ?? []).map((k) => ({ kind: 'hadith' as const, text: hadith(k).text, ref: hadith(k).ref, meaning: lang === 'ar' ? undefined : meaningOf(lang, k) }))],
      // Two extracts of one narration are two ids but one reference to a reader.
      sources: r.sources.map((s) => ({ title: SOURCES[s.id]!.title, at: s.at, url: SOURCES[s.id]!.url })).filter((s, i, all) => all.findIndex((x) => x.title === s.title && x.at === s.at) === i),
      drawing: drawing && { title: drawing.title, alt: drawing.alt, svg: drawing.svg }, audio: track, picture: picture && { src: `/api/guide/picture/${picture.id}-${picture.sha}`, alt: lang === 'ar' ? picture.alt : lang === 'en' ? picture.altEn : picture.altUr, width: picture.width, height: picture.height, bytes: picture.bytes, labels: picture.labels?.map((l) => ({ x: l.x, y: l.y, text: l[lang] })) }, state: state(r.id, lang),
    }]
  })
  const fixes = correctionsFor(o).map((c) => `${c.id}:${hashOf(c)}`)
  return {
    version: fingerprint([lang, preview, ...used, ...fixes]), preview, records: views,
    chapters: CHAPTERS.map((c) => ({ n: c.n, title: chapterTitle(lang, c.n, c.title), count: views.filter((v) => v.chapter === c.n).length })).filter((c) => c.count > 0),
    withdrawn: items.filter((i) => i.lang === lang && stateOf(i, ledger, today) === 'withdrawn').map((i) => i.id),
  }
}

/** Approved corrections to the guide already published. In preview the published wording stays, so both can be compared. */
export function correctionsFor(o: Options = {}): GuideRecord[] {
  const { ledger = LEDGER, records = RECORDS, today = new Date() } = o
  if (o.lang && o.lang !== 'ar') return []
  const items = allItems(records, [], [], [])
  return records.filter((r) => r.kind === 'correction' && stateOf(items.find((i) => i.id === r.id && i.lang === 'ar')!, ledger, today) === 'approved')
}
/** A copy of the published Arabic content with the approved corrections in place. */
export function applyCorrections<T extends object>(content: T, corrections: GuideRecord[]): T {
  if (!corrections.length) return content
  const copy = structuredClone(content) as Record<string, unknown>
  for (const c of corrections) {
    const path = c.replaces!.path.split('.'), last = path.pop()!
    const at = path.reduce<Record<string, unknown>>((o, k) => o[k] as Record<string, unknown>, copy)
    if (at[last] === c.replaces!.was) at[last] = c.title
  }
  return copy as T
}
