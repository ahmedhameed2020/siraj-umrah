import { describe, expect, test } from 'vitest'
import source from '@/data/quran-guide.json'
import { APPS, CHECKLIST, DUAS, quranExcerpt, STEPS } from '@/lib/guide'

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
  test('every dua names its source', () => {
    expect(DUAS.length).toBeGreaterThanOrEqual(6)
    for (const d of DUAS) expect(d.source.trim()).not.toBe('')
  })

  test('the steps run from ihram to cutting the hair', () => {
    expect(STEPS[0].title).toContain('الإحرام')
    expect(STEPS.at(-1)!.title).toContain('الحلق')
  })

  test('checklist ids are unique, since ticks are saved by id', () => {
    const ids = CHECKLIST.flatMap((g) => g.items.map((i) => i.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('app links are https', () => {
    for (const a of APPS) for (const l of a.links) expect(l.href.startsWith('https://')).toBe(true)
  })
})
