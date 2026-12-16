import { describe, expect, test } from 'vitest'
import { BOUNCE_MS, isBounce, COUNTED, INITIAL, LAPS, STAGES, milestones, reduce, resumeOf, saiLeg, tripPhase, type CompanionState } from '@/lib/companion'

const at = (stage: (typeof STAGES)[number], extra: Partial<CompanionState> = {}): CompanionState => ({ ...INITIAL, stage: STAGES.indexOf(stage), ...extra })

describe('Umrah companion', () => {
  test('starts at the beginning with no laps', () => {
    expect(INITIAL).toEqual({ stage: 0, tawaf: 0, sai: 0 })
    expect(STAGES[0]).toBe('start')
    expect(STAGES.at(-1)).toBe('done')
  })

  test('next moves one stage on, and stops at the end', () => {
    expect(reduce(INITIAL, { type: 'next' }).stage).toBe(1)
    const end = at('done')
    expect(reduce(end, { type: 'next' })).toEqual(end)
  })

  test('tawaf cannot be left before the seventh lap', () => {
    const s = at('tawaf', { tawaf: 6 })
    expect(reduce(s, { type: 'next' })).toEqual(s)
    expect(reduce(at('tawaf', { tawaf: 7 }), { type: 'next' }).stage).toBe(STAGES.indexOf('tawaf') + 1)
  })

  test('a lap counts only on a counted stage, and never past seven', () => {
    expect(COUNTED).toEqual(['tawaf', 'sai'])
    expect(reduce(at('tawaf', { tawaf: 2 }), { type: 'lap' }).tawaf).toBe(3)
    expect(reduce(at('tawaf', { tawaf: LAPS }), { type: 'lap' }).tawaf).toBe(LAPS)
    expect(reduce(at('sai', { sai: 0 }), { type: 'lap' }).sai).toBe(1)
    expect(reduce(at('ihram'), { type: 'lap' })).toEqual(at('ihram'))
  })

  test('undo takes back one lap, not below zero', () => {
    expect(reduce(at('sai', { sai: 3 }), { type: 'undo' }).sai).toBe(2)
    expect(reduce(at('sai', { sai: 0 }), { type: 'undo' }).sai).toBe(0)
  })

  test('back returns to the previous stage and keeps the counts', () => {
    const s = reduce(at('rakatain', { tawaf: 7 }), { type: 'back' })
    expect(STAGES[s.stage]).toBe('tawaf')
    expect(s.tawaf).toBe(7)
    expect(reduce(INITIAL, { type: 'back' })).toEqual(INITIAL)
  })

  test('reset starts over', () => {
    expect(reduce(at('sai', { tawaf: 7, sai: 4 }), { type: 'reset' })).toEqual(INITIAL)
  })

  test('a bad saved state is repaired, not trusted', () => {
    expect(reduce({ stage: 99, tawaf: -3, sai: 40 } as CompanionState, { type: 'load' })).toEqual({ stage: STAGES.length - 1, tawaf: 0, sai: LAPS })
  })

  test('sai legs alternate, starting at Safa and ending at Marwa', () => {
    expect(saiLeg(1)).toEqual({ from: 'safa', to: 'marwa' })
    expect(saiLeg(2)).toEqual({ from: 'marwa', to: 'safa' })
    expect(saiLeg(7)).toEqual({ from: 'safa', to: 'marwa' })
  })
})

test('load takes a saved state from storage and repairs it', () => {
  expect(reduce(INITIAL, { type: 'load', state: { stage: 3, tawaf: 4.6, sai: NaN } as CompanionState })).toEqual({ stage: 3, tawaf: 4, sai: 0 })
})

describe('progress shown on the guide home', () => {
  test('nothing started: the first milestone is current, and the card invites to start', () => {
    expect(milestones(INITIAL).map((m) => m.state)).toEqual(['now', 'next', 'next', 'next'])
    expect(milestones(INITIAL).map((m) => m.key)).toEqual(['ihram', 'tawaf', 'sai', 'tahallul'])
    expect(resumeOf(INITIAL)).toEqual({ kind: 'start' })
  })

  test('mid-tawaf: ihram done, tawaf current, and the card says how many laps are done', () => {
    const s = at('tawaf', { tawaf: 2 })
    expect(milestones(s).map((m) => m.state)).toEqual(['done', 'now', 'next', 'next'])
    expect(resumeOf(s)).toEqual({ kind: 'resume', stage: 'tawaf', laps: 2 })
  })

  test('after sa\'i the last milestone is current; when done, all are done', () => {
    expect(milestones(at('halq', { tawaf: 7, sai: 7 })).map((m) => m.state)).toEqual(['done', 'done', 'done', 'now'])
    expect(milestones(at('done', { tawaf: 7, sai: 7 })).every((m) => m.state === 'done')).toBe(true)
    expect(resumeOf(at('done'))).toEqual({ kind: 'done' })
  })
})

describe('trip phase for the portal card', () => {
  test('before, during and after the trip, by Qatar date', () => {
    expect(tripPhase('2026-12-18', '2026-12-25', '2026-12-14')).toEqual({ phase: 'before', days: 4 })
    expect(tripPhase('2026-12-18', '2026-12-25', '2026-12-17')).toEqual({ phase: 'before', days: 1 })
    expect(tripPhase('2026-12-18', '2026-12-25', '2026-12-18')).toEqual({ phase: 'during', days: 0 })
    expect(tripPhase('2026-12-18', '2026-12-25', '2026-12-25')).toEqual({ phase: 'during', days: 0 })
    expect(tripPhase('2026-12-18', '2026-12-25', '2026-12-26')).toEqual({ phase: 'after', days: 0 })
  })

  test('a missing return date counts the trip as one day', () => {
    expect(tripPhase('2026-12-18', '', '2026-12-19')).toEqual({ phase: 'after', days: 0 })
  })
})

describe('counting presses', () => {
  /** Presses at these times (ms), as the button handles them; 'u' undoes. */
  const press = (from: CompanionState, ...events: (number | 'u')[]) => {
    let s = from, last: number | null = null
    for (const e of events) {
      if (e === 'u') { s = reduce(s, { type: 'undo' }); last = null }
      else if (!isBounce(e, last)) { last = e; s = reduce(s, { type: 'lap' }) }
    }
    return s
  }
  test('one press that reaches the page twice counts once', () => {
    expect(press(at('tawaf'), 1000, 1080).tawaf).toBe(1); expect(press(at('tawaf'), 0, 299).tawaf).toBe(1)
  })
  test('presses meant one after another all count, even quickly', () => {
    expect(press(at('tawaf'), 0, 350, 700, 1050).tawaf).toBe(4); expect(press(at('sai'), 0, BOUNCE_MS, 2 * BOUNCE_MS).sai).toBe(3)
  })
  test('a bounce does not push the window forward and swallow the next real press', () => {
    expect(press(at('tawaf'), 0, 200, 320).tawaf).toBe(2)
  })
  test('undo takes one back, never below zero, and the next press counts at once', () => {
    expect(press(at('tawaf'), 0, 400, 'u', 450).tawaf).toBe(2); expect(press(at('tawaf'), 'u', 'u').tawaf).toBe(0)
  })
  test('never past seven, and tawaf and sa\'i are counted apart', () => {
    expect(press(at('tawaf', { sai: 2 }), ...Array.from({ length: 12 }, (_, i) => i * 400))).toMatchObject({ tawaf: 7, sai: 2 })
  })
  test('what was saved comes back the same after the app is closed', () => {
    const s = press(at('sai', { tawaf: 7 }), 0, 400, 800)
    expect(reduce(INITIAL, { type: 'load', state: JSON.parse(JSON.stringify(s)) })).toEqual(s)
  })
})
