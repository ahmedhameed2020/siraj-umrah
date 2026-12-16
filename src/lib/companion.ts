/** State of the Umrah companion (/guide/umrah): which stage the pilgrim is on, and the laps counted. */

export const STAGES = ['start', 'ihram', 'talbiyah', 'tawaf', 'rakatain', 'zamzam', 'sai', 'halq', 'done'] as const
export type Stage = (typeof STAGES)[number]
export const COUNTED: Stage[] = ['tawaf', 'sai']
export const LAPS = 7

export type CompanionState = { stage: number; tawaf: number; sai: number }
export type Action = { type: 'next' | 'back' | 'lap' | 'undo' | 'reset' } | { type: 'load'; state?: CompanionState }

export const INITIAL: CompanionState = { stage: 0, tawaf: 0, sai: 0 }

/**
 * One press of the thumb can reach the page twice, a tenth or two of a second apart. Only that is ignored. Anyone catching up
 * on laps already walked presses more slowly than this, and every one of those presses counts.
 */
export const BOUNCE_MS = 300
/** `last` is when the previous counted press happened (null: none since opening, or it was undone). */
export const isBounce = (now: number, last: number | null) => last !== null && now - last >= 0 && now - last < BOUNCE_MS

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

export type Hill = 'safa' | 'marwa'
/** Lap n of the sa'i (1-based): odd laps go from Safa to Marwa, even laps come back. Names are dict keys (`guide.companion.safa`). */
export function saiLeg(n: number): { from: Hill; to: Hill } {
  return n % 2 === 1 ? { from: 'safa', to: 'marwa' } : { from: 'marwa', to: 'safa' }
}

/**
 * Which dua (key in DUA_TEXT) and ayah (key in quran-guide.json) the companion shows at each stage —
 * the same in every language. Kept here, not in lib/guide, so the client component does not import every language's words.
 */
export const COMPANION_REFS = {
  talbiyah: { say: 'talbiyah', say2: 'enter' },
  tawaf: { betweenCorners: 'rabbana' },
  rakatain: { quran: 'maqam' },
  sai: { quran: 'safa', first: 'safa-start', say: 'safa' },
  done: { say: 'exit' },
} as const

export const STORAGE_KEY = 'siraj-umrah-companion'

/** The four milestones on the guide home's gold thread (keys of dict `guide.milestone`). A milestone is done once the stage after it is reached. */
export type Milestone = 'ihram' | 'tawaf' | 'sai' | 'tahallul'
const MILESTONES: { key: Milestone; doneAt: Stage }[] = [
  { key: 'ihram', doneAt: 'tawaf' },
  { key: 'tawaf', doneAt: 'rakatain' },
  { key: 'sai', doneAt: 'halq' },
  { key: 'tahallul', doneAt: 'done' },
]

export function milestones(s: CompanionState) {
  let current = false
  return MILESTONES.map((m) => {
    if (s.stage >= STAGES.indexOf(m.doneAt)) return { key: m.key, state: 'done' as const }
    if (!current) { current = true; return { key: m.key, state: 'now' as const } }
    return { key: m.key, state: 'next' as const }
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
