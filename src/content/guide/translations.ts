import json from './data/translations.json'
import type { Lang } from './types'
/** The words of a record in another language. Arabic quotes are never translated here: `quoteMeaning` carries their meaning. */
export interface Translation { title: string; body: string[]; correct?: string; why?: string; difference?: string; men?: string; women?: string; notice?: string; review?: string; quoteMeaning?: Record<string, string> }
type Other = Exclude<Lang, 'ar'>
interface File { chapters: Record<string, string>; terms: Record<string, string>; meanings: Record<string, string>; records: Record<string, Translation> }
const FILES = json as unknown as Record<Other, File>
/**
 * DRAFTS, machine-written, for a human translator to review: scripts/guide/translations/*.txt → import-translations.py.
 * By language, then record id. Each is approved on its own, and only counts while its Arabic is the approved one.
 */
export const TRANSLATIONS: Record<Other, Record<string, Translation>> = { en: FILES.en.records, ur: FILES.ur.records }
/** The meaning of a quote, chapter names, and the fixed words of a dua (when, how often, category). */
export const meaningOf = (lang: Other, key: string) => FILES[lang].meanings[key]
export const chapterTitle = (lang: Lang, n: number, ar: string) => (lang === 'ar' ? ar : FILES[lang].chapters[n] ?? ar)
export const termOf = (lang: Lang, ar: string) => (lang === 'ar' ? ar : FILES[lang].terms[ar] ?? ar)
