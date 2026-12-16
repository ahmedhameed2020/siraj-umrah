import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import source from '@/data/quran-guide.json'
import { LOCALES } from '@/i18n/config'
import { GUIDE_CONTENT } from '@/i18n/dict/guide-content'
import { CHECKLIST_IDS, DUA_KEYS, DUA_TEXT, DUA_TRANSLIT, guideFor, quranExcerpt, type GuideContent } from '@/lib/guide'
import { lostMessageAr } from '@/lib/guide-wa'

const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/

/** Every string in a content tree. */
const strings = (node: unknown): string[] =>
  typeof node === 'string' ? [node] : node && typeof node === 'object' ? Object.values(node).flatMap(strings) : []

describe('Quran excerpts in the pilgrim guide', () => {
  test('each excerpt is a run of whole words cut from the stored ayah, never retyped', () => {
    for (const e of source.excerpts) {
      const words = e.ayahText.split(' ')
      const q = quranExcerpt(e.key)
      expect(q.text).toBe(words.slice(e.from, e.to + 1).join(' '))
      expect(e.ayahText.includes(q.text)).toBe(true)
      expect(q.ref).toBe(`البقرة: ${e.ayah.toLocaleString('ar-EG')}`)
    }
  })

  test('the Quran text is the same Arabic in every language; only the reference is translated', () => {
    for (const e of source.excerpts) {
      for (const l of LOCALES) expect(quranExcerpt(e.key, l).text).toBe(quranExcerpt(e.key).text)
      expect(quranExcerpt(e.key, 'en').ref).toBe(`Al-Baqarah 2:${e.ayah}`)
      expect(quranExcerpt(e.key, 'ur').ref).toBe(`البقرہ: ${e.ayah}`)
    }
  })

  // Lengths, not retyped words: typing Quran in a test is the mistake this guards against.
  test('the excerpts are the expected lengths and carry no hizb or pause marks at their edges', () => {
    expect(quranExcerpt('rabbana').text.split(' ')).toHaveLength(11)
    expect(quranExcerpt('safa').text.split(' ')).toHaveLength(6)
    expect(quranExcerpt('maqam').text.split(' ')).toHaveLength(5)
    expect(quranExcerpt('rabbana').text.endsWith(source.excerpts[2].ayahText.split(' ').at(-1)!)).toBe(true)
    for (const e of source.excerpts) expect(quranExcerpt(e.key).text).not.toMatch(/^[ۖ-۞]|[ۖ-۞]$/)
  })

  test('an unknown key throws instead of showing nothing', () => {
    expect(() => quranExcerpt('nope')).toThrow()
  })
})

describe('guide content', () => {
  test('every dua names its source, in every language', () => {
    for (const l of LOCALES) {
      const duas = guideFor(l).duas
      expect(duas.length).toBeGreaterThanOrEqual(6)
      for (const d of duas) expect(d.source.trim(), `${l} ${d.key}`).not.toBe('')
    }
  })

  test('the Arabic words of every dua are the same in every language, and never sit in a translation file', () => {
    for (const l of LOCALES) for (const d of guideFor(l).duas) expect(d.text).toBe(DUA_TEXT[d.key])
    // A dua's Arabic pasted into a translation would drift from the narrated words: they live only in DUA_TEXT.
    for (const l of ['en', 'ur'] as const) expect(strings(GUIDE_CONTENT[l]).filter((s) => ARABIC.test(s) && DUA_KEYS.some((k) => s.includes(DUA_TEXT[k])))).toEqual([])
  })

  test('English and Urdu give every dua a transliteration and a meaning; Arabic gives neither', () => {
    for (const d of guideFor('ar').duas) { expect(d.translit).toBeUndefined(); expect(d.meaning).toBeUndefined() }
    for (const l of ['en', 'ur'] as const) {
      for (const d of guideFor(l).duas) {
        expect(d.translit, `${l} ${d.key}`).toBe(DUA_TRANSLIT[d.key])
        expect(d.meaning?.trim(), `${l} ${d.key}`).toBeTruthy()
      }
    }
    for (const k of DUA_KEYS) expect(DUA_TRANSLIT[k]).toMatch(/^[A-Za-z' ,.-]+$/)
  })

  test('translations keep the Arabic lists whole: same items, same order and length', () => {
    const shape = (c: GuideContent) => ({
      steps: Object.entries(c.steps).map(([id, s]) => [id, s.body.length]),
      forbidden: c.forbidden.length,
      mistakes: c.mistakes.length,
      companion: Object.entries(c.companion).map(([k, v]) => [k, Object.keys(v).sort(), 'notes' in v ? v.notes.length : 0]),
    })
    for (const l of ['en', 'ur'] as const) expect(shape(GUIDE_CONTENT[l]), l).toEqual(shape(GUIDE_CONTENT.ar))
  })

  test('English content has no Arabic letters; Urdu uses Urdu letters (ی ک ہ, not ي ك ه)', () => {
    expect(strings(GUIDE_CONTENT.en).filter((s) => ARABIC.test(s))).toEqual([])
    expect(strings(GUIDE_CONTENT.ur).filter((s) => /[يكه]/.test(s))).toEqual([])
    for (const l of LOCALES) for (const s of strings(GUIDE_CONTENT[l])) expect(s.trim(), l).not.toBe('')
  })

  test('the English and Urdu files carry the DRAFT header until reviewed', () => {
    for (const f of ['en/guide-content.ts', 'ur/guide-content.ts', 'en/guide.ts', 'ur/guide.ts']) {
      expect(readFileSync(`src/i18n/dict/${f}`, 'utf8').split('\n')[0], f).toMatch(/^\/\/ DRAFT — /)
    }
  })

  test('the steps run from ihram to cutting the hair', () => {
    const steps = guideFor('ar').steps
    expect(steps[0].title).toContain('الإحرام')
    expect(steps.at(-1)!.title).toContain('الحلق')
    expect(guideFor('en').steps[0].title).toContain('Ihram')
  })

  test('checklist ids are unique and unchanged, since ticks are saved on the phone by id', () => {
    const ids = guideFor('en').checklist.flatMap((g) => g.items.map((i) => i.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(['passport', 'qid', 'visa', 'nusuk', 'contact', 'ihram', 'sandals', 'belt', 'clothes', 'meds', 'umbrella', 'unscented', 'charger', 'bag'])
    expect(Object.values(CHECKLIST_IDS).flat()).toEqual(ids)
  })

  test('app links are https', () => {
    for (const a of guideFor('ar').apps) for (const l of a.links) expect(l.href.startsWith('https://')).toBe(true)
  })
})

describe('«أنا تهت» on WhatsApp', () => {
  test('the text for the supervisor is Arabic, with what is known about the pilgrim', () => {
    expect(lostMessageAr({ name: 'Ali', number: 'S-12', bus: 3, where: 'located', mapUrl: 'https://maps.google.com/?q=1,2' })).toBe(
      'السلام عليكم، أنا تائه وأحتاج مساعدة.\nالاسم: Ali · حجز S-12\nالحافلة 3\nموقعي: https://maps.google.com/?q=1,2',
    )
    expect(lostMessageAr({ where: 'denied' })).toBe('السلام عليكم، أنا تائه وأحتاج مساعدة.\nلم أستطع تحديد موقعي، اتصلوا بي.')
  })
})

describe('what is not confirmed for this season is said out loud', () => {
  test('shows the notice and its check date in every language', async () => {
    const { buildGuide } = await import('@/content/guide/engine')
    for (const lang of ['ar', 'en', 'ur'] as const) {
      const r = buildGuide({ lang, preview: true }).records.find((x) => x.id === 'prepare.must')!
      expect(r.notice).toMatch(/1448/); expect(r.notice).toMatch(/2026/); expect(r.body.join(' ')).toMatch(/1447/)
    }
  })
})
