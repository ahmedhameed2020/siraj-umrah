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

export const STORAGE_KEY = 'siraj-umrah-companion'

/** The four milestones on the guide home's gold thread. A milestone is done once the stage after it is reached. */
const MILESTONES: { label: string; doneAt: Stage }[] = [
  { label: 'الإحرام', doneAt: 'tawaf' },
  { label: 'الطواف', doneAt: 'rakatain' },
  { label: 'السعي', doneAt: 'halq' },
  { label: 'التحلل', doneAt: 'done' },
]

export function milestones(s: CompanionState) {
  let current = false
  return MILESTONES.map((m) => {
    if (s.stage >= STAGES.indexOf(m.doneAt)) return { label: m.label, state: 'done' as const }
    if (!current) { current = true; return { label: m.label, state: 'now' as const } }
    return { label: m.label, state: 'next' as const }
  })
}

export type Resume = { kind: 'start' } | { kind: 'done' } | { kind: 'resume'; stage: Stage; laps: number }

/** What the guide home's main card offers: start, pick up where you stopped, or done. */
export function resumeOf(s: CompanionState): Resume {
  const stage = STAGES[s.stage]
  if (stage === 'start') return { kind: 'start' }
  if (stage === 'done') return { kind: 'done' }
  return { kind: 'resume', stage, laps: stage === 'tawaf' ? s.tawaf : stage === 'sai' ? s.sai : 0 }
}

const DAY = 86_400_000
const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

/** Where a booking's trip stands on a Qatar date (YYYY-MM-DD): days left before it, during it, or after it. */
export function tripPhase(depart: string, ret: string, today: string): { phase: 'before' | 'during' | 'after'; days: number } {
  const t = dayOf(today)
  const d = dayOf(depart)
  const r = ret ? dayOf(ret) : d
  if (t < d) return { phase: 'before', days: Math.round((d - t) / DAY) }
  if (t <= r) return { phase: 'during', days: 0 }
  return { phase: 'after', days: 0 }
}
