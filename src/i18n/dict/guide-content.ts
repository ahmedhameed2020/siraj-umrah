/**
 * The pilgrim guide's words per language (`GuideContent`, see src/lib/guide.ts). Not a `t()` namespace: it holds
 * lists, and the server resolves one language with `guideFor(locale)` before handing it to a page.
 * Server-side only by convention: a client component that imported this would ship every language.
 */
import type { Locale } from '../config'
import type { GuideContent } from '@/lib/guide'
import { guideContent as ar } from './ar/guide-content'
import { guideContent as en } from './en/guide-content'
import { guideContent as ur } from './ur/guide-content'

export const GUIDE_CONTENT: Record<Locale, GuideContent> = { ar, en, ur }
