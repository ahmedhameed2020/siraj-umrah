/**
 * A companion's relation to the lead pilgrim. The booking keeps the Arabic word (staff read it, papers print it);
 * the form shows `site.register.relations.<key>` in the pilgrim's language (ADR-011).
 */
export type RelationKey = 'wife' | 'husband' | 'son' | 'daughter' | 'father' | 'mother' | 'brother' | 'sister' | 'relative' | 'friend'

export const RELATIONS: { key: RelationKey; ar: string; gender: 'male' | 'female' }[] = [
  { key: 'wife', ar: 'زوجة', gender: 'female' }, { key: 'husband', ar: 'زوج', gender: 'male' },
  { key: 'son', ar: 'ابن', gender: 'male' }, { key: 'daughter', ar: 'ابنة', gender: 'female' },
  { key: 'father', ar: 'أب', gender: 'male' }, { key: 'mother', ar: 'أم', gender: 'female' },
  { key: 'brother', ar: 'أخ', gender: 'male' }, { key: 'sister', ar: 'أخت', gender: 'female' },
  { key: 'relative', ar: 'قريب', gender: 'male' }, { key: 'friend', ar: 'صديق', gender: 'male' },
]

/** The key of a stored Arabic relation, or null for free text. */
export function relationKey(stored: string | null | undefined): RelationKey | null {
  return RELATIONS.find((r) => r.ar === stored)?.key ?? null
}
