/** The publication gate of «رفيق المعتمر» (ADR-014): nothing unapproved reaches a pilgrim, and an edit undoes an approval. */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { AUDIO } from '@/content/guide/audio'
import { CHAPTERS } from '@/content/guide/chapters'
import texts from '@/content/guide/data/texts.json'
import { LEDGER, allItems, applyCorrections, buildGuide, correctionsFor, hashOf, stateOf, type Item } from '@/content/guide/engine'
import { RECORDS } from '@/content/guide/records'
import { SOURCES } from '@/content/guide/sources'
import type { AudioTrack, GuideRecord, Ledger, Role } from '@/content/guide/types'
import { GUIDE_CONTENT } from '@/i18n/dict/guide-content'
import { GUIDE_FONTS, guideManifest } from '@/lib/guide-offline'
import { mediaFor, themeOf } from '@/lib/theme-choice'
import { loadLearn, matches, viewOf } from '@/lib/guide-learn'

const TODAY = new Date('2026-12-16T09:00:00Z'), AT = '2026-12-16T08:00:00Z'
const items = allItems()
const item = (id: string) => items.find((i) => i.id === id && i.lang === 'ar')!
const reviewer = { id: 'r1', name: 'مراجع تجريبي', roles: ['sharia', 'geography', 'editor', 'translation'] as Role[], credentials: 'اختبار', addedOn: '2026-12-16', addedBy: 'اختبار' }
const approve = (list: Item[], type: 'approve' | 'reject' = 'approve'): Ledger => ({
  reviewers: [reviewer],
  events: list.flatMap((i) => [
    { type: 'source-check' as const, item: i.id, lang: i.lang, hash: i.hash, at: AT, by: 'اختبار' },
    ...i.roles.map((role) => ({ type, item: i.id, lang: i.lang, hash: i.hash, at: AT, reviewer: 'r1', role })),
  ]),
})
const rec = (id: string) => RECORDS.find((r) => r.id === id)!

describe('the gate', () => {
  test('as the repository stands, nobody has approved anything, so the live guide publishes nothing new', () => {
    expect(LEDGER.reviewers).toEqual([])
    expect(LEDGER.events.filter((e) => e.type === 'approve')).toEqual([])
    expect(buildGuide({ preview: false }).records).toEqual([])
    expect(correctionsFor()).toEqual([])
    expect(guideManifest(buildGuide(), 'ar', GUIDE_FONTS).pages).not.toContain('/guide/learn')
  })
  test('preview shows drafts and says they are drafts', () => {
    const g = buildGuide({ preview: true })
    expect(g.preview).toBe(true); expect(g.records.length).toBeGreaterThan(100)
    expect(g.records.every((r) => r.state !== 'approved')).toBe(true)
  })
  test('an approved record is published; a changed word makes it a draft again', () => {
    const ledger = approve([item('tawaf.start')])
    expect(buildGuide({ ledger, today: TODAY }).records.map((r) => r.id)).toEqual(['tawaf.start'])
    const edited = RECORDS.map((r): GuideRecord => (r.id === 'tawaf.start' ? { ...r, body: [...r.body.slice(0, -1), `${r.body.at(-1)} `] } : r))
    expect(buildGuide({ ledger, records: edited, today: TODAY }).records).toEqual([])
  })
  test('an approval by someone unknown, or in the wrong role, does not count', () => {
    const ok = approve([item('tawaf.start')])
    expect(stateOf(item('tawaf.start'), { ...ok, reviewers: [] }, TODAY)).not.toBe('approved')
    expect(stateOf(item('tawaf.start'), { ...ok, reviewers: [{ ...reviewer, roles: ['editor'] }] }, TODAY)).not.toBe('approved')
  })
  test('a text whose source nobody has checked cannot be published even if approved', () => {
    const r: GuideRecord = { ...rec('madinah.salam'), sources: [{ id: 'needed', at: 'اختبار' }] }, i = allItems([r], [], [], []).find((x) => x.id === r.id)!
    expect(stateOf(i, approve([i]), TODAY)).not.toBe('approved')
  })
  test('rejected and withdrawn texts leave the guide, and its version changes', () => {
    const a = approve([item('tawaf.start'), item('say.start')])
    const before = buildGuide({ ledger: a, today: TODAY })
    expect(stateOf(item('say.start'), approve([item('say.start')], 'reject'), TODAY)).toBe('rejected')
    const after = buildGuide({ ledger: { ...a, events: [...a.events, { type: 'withdraw', item: 'say.start', lang: 'ar', at: AT, by: 'اختبار', reason: 'اختبار' }] }, today: TODAY })
    expect(after.records.map((r) => r.id)).toEqual(['tawaf.start']); expect(after.withdrawn).toEqual(['say.start'])
    expect(after.version).not.toBe(before.version)
  })
  test('an official requirement expires 90 days after it was last seen', () => {
    const r: GuideRecord = { ...rec('safe.emergency'), sources: [{ id: 'mewa' }], officialSeen: '2026-12-01' }
    const i = allItems([r], [], [], []).find((x) => x.id === r.id)!
    const ledger = approve([i])
    expect(stateOf(i, ledger, TODAY)).toBe('approved')
    expect(stateOf(i, ledger, new Date('2027-03-15'))).toBe('expired')
  })
  test('a drawing waits for its own approval, apart from its text', () => {
    expect(buildGuide({ ledger: approve([item('tawaf.start')]), today: TODAY }).records[0]!.drawing).toBeUndefined()
    expect(buildGuide({ ledger: approve([item('tawaf.start'), item('drawing.tawaf')]), today: TODAY }).records[0]!.drawing).toBeDefined()
  })
  test('a translation needs its own approval, and falls with its Arabic', () => {
    const ar = item('tawaf.start'), en = items.find((i) => i.id === 'tawaf.start' && i.lang === 'en')!
    expect(buildGuide({ lang: 'en', ledger: approve([ar]), today: TODAY }).records).toEqual([])
    expect(buildGuide({ lang: 'en', ledger: approve([en]), today: TODAY }).records).toEqual([])
    const both = approve([ar, en]), shown = buildGuide({ lang: 'en', ledger: both, today: TODAY }).records
    expect(shown.map((r) => r.title)).toEqual(['Begin at the Black Stone']); expect(shown[0]!.quotes[0]!.meaning).toContain('camel')
    const edited = RECORDS.map((r): GuideRecord => (r.id === 'tawaf.start' ? { ...r, title: `${r.title}!` } : r))
    expect(buildGuide({ lang: 'en', ledger: both, records: edited, today: TODAY }).records).toEqual([])
  })
  test('a picture waits for its own approval, and is named offline only when shown', () => {
    const text = item('elder.chair'), pic = item('picture.rq-005')
    expect(buildGuide({ ledger: approve([text]), today: TODAY }).records[0]!.picture).toBeUndefined()
    const g = buildGuide({ ledger: approve([text, pic]), today: TODAY })
    expect(g.records[0]!.picture!.src).toContain('rq-005-'); expect(guideManifest(g, 'ar', GUIDE_FONTS).files.some((f) => f.includes('rq-005'))).toBe(true)
    expect(guideManifest(buildGuide(), 'ar', GUIDE_FONTS).files.some((f) => f.includes('/picture/'))).toBe(false)
  })
})

describe('corrections to the guide already published', () => {
  const at = (path: string) => path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], GUIDE_CONTENT.ar)
  test('each names the exact published wording', () => {
    for (const c of RECORDS.filter((r) => r.kind === 'correction')) expect(at(c.replaces!.path), c.id).toBe(c.replaces!.was)
  })
  test('each applies only once approved, and never changes the original object', () => {
    const list = correctionsFor({ ledger: approve([item('fix.safa-repeat')]), today: TODAY })
    expect(list.map((c) => c.id)).toEqual(['fix.safa-repeat'])
    const was = GUIDE_CONTENT.ar.duas.safa.source
    expect(applyCorrections(GUIDE_CONTENT.ar, list).duas.safa.source).toContain('ثلاث مرات')
    expect(GUIDE_CONTENT.ar.duas.safa.source).toBe(was)
  })
})

describe('the drafts in English and Urdu', () => {
  test('cover every record, quote, chapter and dua label, with no Arabic left in English', () => {
    for (const lang of ['en', 'ur'] as const) {
      const g = buildGuide({ lang, preview: true })
      expect(g.records.length, lang).toBe(buildGuide({ preview: true }).records.length)
      expect(g.chapters.length, lang).toBe(CHAPTERS.length)
      for (const r of g.records) for (const q of r.quotes) expect(q.meaning, `${lang} ${r.id}`).toBeTruthy()
      if (lang === 'en') for (const r of g.records) expect([r.title, ...r.body, r.men, r.women, r.correct, r.why, r.difference, r.review, r.dua?.when, r.dua?.category, r.dua?.repeat, ...r.quotes.map((q) => q.meaning)].join(' '), r.id).not.toMatch(/[ء-ي]/)
      else for (const r of g.records) expect([r.title, ...r.body, r.correct, r.why, r.difference, r.dua?.when, r.dua?.category].join(' '), r.id).not.toMatch(/[يكى]/)
    }
  })
  test('carry the same numbers as the Arabic', () => {
    const nums = (b: string[]) => (b.join(' ').match(/\d{3}/g) ?? []).sort()
    for (const lang of ['en', 'ur'] as const) for (const r of buildGuide({ lang, preview: true }).records) expect(nums(r.body), `${lang} ${r.id}`).toEqual(nums(rec(r.id).body))
  })
})

describe('the content', () => {
  test('ids are unique, chapters exist, and every quote and source resolves', () => {
    expect(new Set(RECORDS.map((r) => r.id)).size).toBe(RECORDS.length)
    for (const r of RECORDS) {
      if (r.kind !== 'correction') expect(CHAPTERS.some((c) => c.n === r.chapter), r.id).toBe(true)
      for (const s of r.sources) expect(SOURCES[s.id], `${r.id} → ${s.id}`).toBeDefined()
      expect(() => hashOf(r)).not.toThrow()
      for (const k of r.quran ?? []) expect(r.sources.map((s) => s.id), r.id).toContain(`q:${k}`)
    }
    for (const c of CHAPTERS) expect(RECORDS.some((r) => r.chapter === c.n), `chapter ${c.n}`).toBe(true)
  })
  test('each ayah is a piece of its Tanzil verse, letter for letter', () => {
    for (const [k, q] of Object.entries(texts.quran)) expect(q.ayahText.includes(q.text), k).toBe(true)
  })
  test('25 common mistakes or more, each with the right action and the reason', () => {
    const m = RECORDS.filter((r) => r.kind === 'mistake')
    expect(m.length).toBeGreaterThanOrEqual(25)
    for (const r of m) { expect(r.correct, r.id).toBeTruthy(); expect(r.why, r.id).toBeTruthy() }
  })
  test('no recording is listed without a licence and the text it reads', () => {
    for (const a of AUDIO) { expect(a.licence).toBeTruthy(); expect(hashOf(rec(a.record))).toBe(a.textHash) }
  })
  test('drafts cannot leak into browser code: client files import only types from the content', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [] })
    for (const f of walk('src').filter((p) => /^['"]use client['"]/.test(readFileSync(p, 'utf8')))) {
      for (const line of readFileSync(f, 'utf8').split('\n').filter((l) => /from ['"](@\/content\/|@\/lib\/guide['"])/.test(l))) expect(line, f).toMatch(/^import type /)
    }
  })
})

describe('appearance', () => {
  test('a choice turns the right blocks on and off, and «like phone» restores them', () => {
    const dark = '(prefers-color-scheme: dark)', light = '(prefers-color-scheme: light)'
    expect([mediaFor(dark, 'dark'), mediaFor(light, 'dark'), mediaFor(dark, 'light'), mediaFor(dark, 'auto')]).toEqual(['all', 'not all', 'not all', dark])
    expect(mediaFor('(max-width: 700px)', 'dark')).toBe('(max-width: 700px)'); expect(themeOf('x')).toBe('auto')
  })
})

describe('recordings', () => {
  const r = rec('tawaf.start'), track = (p: Partial<AudioTrack> = {}): AudioTrack => ({ id: 'tawaf.start', record: 'tawaf.start', lang: 'ar', title: 'ابدأ من الحجر الأسود', voice: 'human', src: '/audio/test.mp3', bytes: 1000, seconds: 40, short: false, licence: 'اختبار', textHash: hashOf(r), ...p })
  const shown = (a: AudioTrack) => { const all = allItems(undefined, undefined, [a]); return buildGuide({ ledger: approve([item('tawaf.start'), all.find((i) => i.id === 'audio.tawaf.start')!]), audio: [a], today: TODAY }) }
  test('play only when approved, licensed, and reading the current words', () => {
    expect(shown(track()).records[0]!.audio?.src).toBe('/audio/test.mp3')
    expect(guideManifest(shown(track()), 'ar', GUIDE_FONTS).files).toContain('/audio/test.mp3')
    expect(shown(track({ licence: ' ' })).records[0]!.audio).toBeUndefined(); expect(shown(track({ textHash: 'old' })).records[0]!.audio).toBeUndefined()
    expect(buildGuide({ ledger: approve([item('tawaf.start')]), audio: [track()], today: TODAY }).records[0]!.audio).toBeUndefined()
  })
})

describe('on the phone', () => {
  test('font list matches the files', () => {
    for (const [f, bytes] of GUIDE_FONTS) { expect(existsSync(`public${f}`), f).toBe(true); expect(statSync(`public${f}`).size, f).toBe(bytes) }
  })
  test('search forgives diacritics, hamza and ta marbuta', () => {
    expect(matches('الاحرام', ['الإِحْرَام من الميقات'])).toBe(true)
    expect(matches('المروه الصفا', ['بين الصفا والمروة'])).toBe(true)
    expect(matches('طواف', ['السعي'])).toBe(false); expect(matches('  ', ['x'])).toBe(false)
  })
  test('damaged storage is repaired', () => {
    expect(loadLearn('{bad').mode).toBe('learn')
    expect(loadLearn(JSON.stringify({ mode: 'x', read: ['a', 'a', 3], notes: { a: ' ', b: 'n' }, size: 9 }))).toEqual({ mode: 'learn', read: ['a'], fav: [], notes: { b: 'n' }, size: 0, simple: false })
  })
  test('every address opens the right tab, and an unknown one opens home', () => {
    const all = CHAPTERS.map((c) => c.n)
    expect(viewOf('#c6', all)).toEqual({ tab: 'rites', chapter: 6, page: null })
    expect(viewOf('#c2', all).tab).toBe('trip'); expect(viewOf('#c12', all).tab).toBe('more')
    expect(viewOf('#c10', all)).toEqual({ tab: 'duas', chapter: null, page: null })
    expect(viewOf('#offline', all).page).toBe('offline')
    expect(viewOf('#c6', [4])).toEqual({ tab: 'home', chapter: null, page: null })
    expect(viewOf('#nonsense', all).tab).toBe('home')
  })
})
