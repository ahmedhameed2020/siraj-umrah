/** State of the Umrah companion (/guide/umrah): which stage the pilgrim is on, and the laps counted. */

export const STAGES = ['start', 'ihram', 'talbiyah', 'tawaf', 'rakatain', 'zamzam', 'sai', 'halq', 'done'] as const
export type Stage = (typeof STAGES)[number]
export const COUNTED: Stage[] = ['tawaf', 'sai']
export const LAPS = 7

export type CompanionState = { stage: number; tawaf: number; sai: number }
export type Action = { type: 'next' | 'back' | 'lap' | 'undo' | 'reset' } | { type: 'load'; state?: CompanionState }

export const INITIAL: CompanionState = { stage: 0, tawaf: 0, sai: 0 }

const clamp = (n: unknown, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.trunc(n as number))) : 0)

export function reduce(s: CompanionState, a: Action): CompanionState {
  const stage = STAGES[s.stage]
  const counter = stage === 'tawaf' ? 'tawaf' : stage === 'sai' ? 'sai' : null
  switch (a.type) {
    case 'load': {
      // A saved state comes from the phone's storage: repair it rather than trust it.
      const v = (a.state ?? s) as Partial<CompanionState>
      return { stage: clamp(v.stage, STAGES.length - 1), tawaf: clamp(v.tawaf, LAPS), sai: clamp(v.sai, LAPS) }
    }
    case 'next':
      if (s.stage >= STAGES.length - 1) return s
      if (counter && s[counter] < LAPS) return s
      return { ...s, stage: s.stage + 1 }
    case 'back':
      return s.stage > 0 ? { ...s, stage: s.stage - 1 } : s
    case 'lap':
      return counter && s[counter] < LAPS ? { ...s, [counter]: s[counter] + 1 } : s
    case 'undo':
      return counter && s[counter] > 0 ? { ...s, [counter]: s[counter] - 1 } : s
    case 'reset':
      return INITIAL
  }
}

/** Lap n of the sa'i (1-based): odd laps go from Safa to Marwa, even laps come back. */
export function saiLeg(n: number) {
  return n % 2 === 1 ? { from: 'الصفا', to: 'المروة' } : { from: 'المروة', to: 'الصفا' }
}
