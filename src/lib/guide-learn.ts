/** Pure parts of the companion's screen: what the phone remembers, and the search. No content is imported here. */
export const LEARN_KEY = 'siraj-guide-learn'
export type Mode = 'learn' | 'now' | 'review'
export interface LearnState { mode: Mode; read: string[]; fav: string[]; notes: Record<string, string>; size: 0 | 1 | 2; simple: boolean }
export const LEARN_INITIAL: LearnState = { mode: 'learn', read: [], fav: [], notes: {}, size: 0, simple: false }

const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : [])
/** Storage is repaired rather than trusted. */
export function loadLearn(raw: string | null): LearnState {
  let v: Partial<LearnState> = {}
  try { const p = JSON.parse(raw ?? 'null'); if (p && typeof p === 'object') v = p } catch { /* damaged: start again */ }
  return {
    mode: v.mode === 'now' || v.mode === 'review' ? v.mode : 'learn', read: strings(v.read), fav: strings(v.fav),
    notes: v.notes && typeof v.notes === 'object' && !Array.isArray(v.notes) ? Object.fromEntries(Object.entries(v.notes).filter(([, x]) => typeof x === 'string' && x.trim())) : {},
    size: v.size === 1 || v.size === 2 ? v.size : 0, simple: v.simple === true,
  }
}
export const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

/** Arabic as people type it: no diacritics, one alef, ه for ة, ي for ى. */
export const normalise = (s: string) => s.normalize('NFKD').replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ​-‏]/g, '')
  .replace(/[آأإٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/\s+/g, ' ').trim()
export function matches(query: string, texts: (string | undefined)[]) {
  const words = normalise(query).split(' ').filter(Boolean)
  const all = normalise(texts.filter(Boolean).join(' '))
  return words.length > 0 && words.every((w) => all.includes(w))
}
export type Tab = 'home' | 'trip' | 'rites' | 'duas' | 'more'
/** What an address shows: a tab (#duas), a chapter (#c6) over the tab it belongs to, or a page of «المزيد». */
export function viewOf(hash: string, chapters: number[]): { tab: Tab; chapter: number | null; page: 'saved' | 'offline' | null } {
  const h = hash.replace(/^#/, ''), n = Number(/^c(\d+)$/.exec(h)?.[1])
  if (n === 10) return { tab: 'duas', chapter: null, page: null }
  if (chapters.includes(n)) return { tab: n <= 3 ? 'trip' : n <= 9 || n === 13 || n === 17 ? 'rites' : 'more', chapter: n, page: null }
  if (h === 'saved' || h === 'offline') return { tab: 'more', chapter: null, page: h }
  return { tab: h === 'trip' || h === 'rites' || h === 'duas' || h === 'more' ? h : 'home', chapter: null, page: null }
}
