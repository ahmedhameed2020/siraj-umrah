import { describe, expect, test } from 'vitest'
import { COUNTED, INITIAL, LAPS, STAGES, milestones, reduce, resumeOf, saiLeg, tripPhase, type CompanionState } from '@/lib/companion'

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
