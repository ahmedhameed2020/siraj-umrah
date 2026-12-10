/**
 * Arabic words for the few shared client components that also sit in the staff panel, where no I18nProvider
 * loads any dictionary (CopyButton, PrintButton). Only `common` is bundled, so the client stays small.
 */
import { common } from './dict/ar/common'
import { makeT, type TextKey } from './t'

const t = makeT('ar', { common })

/** The Arabic text of a `common.*` key. */
export const arText = (key: Extract<TextKey, `common.${string}`>): string => t(key)
