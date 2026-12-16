import type { Lang } from './types'
/** The words of a record in another language. Arabic quotes are never translated here: `quoteMeaning` carries their meaning. */
export interface Translation { title: string; body: string[]; correct?: string; why?: string; difference?: string; men?: string; women?: string; review?: string; quoteMeaning?: Record<string, string> }
/** By language, then record id. Each translation is approved on its own, and only counts while its Arabic is the approved one. */
export const TRANSLATIONS: Record<Exclude<Lang, 'ar'>, Record<string, Translation>> = { en: {}, ur: {} }
