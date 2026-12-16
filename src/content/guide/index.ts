import { cache } from 'react'
import { IS_STAGING } from '@/lib/appEnv'
import { buildGuide } from './engine'
import type { Lang } from './types'

/** Drafts are shown, marked, on staging only. The live build has no switch that would show them. */
export const GUIDE_PREVIEW = IS_STAGING
export const getGuide = cache((lang: Lang) => buildGuide({ lang, preview: GUIDE_PREVIEW }))
