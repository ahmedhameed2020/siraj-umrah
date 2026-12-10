/**
 * The translation function (ADR-011). Pure and tiny, so the same code runs on the server and in client components.
 *
 *   t('shell.tabs.wallet')                       → «حافظتي» / «Wallet» / «والٹ»
 *   t('portal.home.greeting', { name: 'أحمد' })   → «{name}» replaced; a missing value leaves «{name}» visible
 *   t('common.people', { count: 3 })             → plural form chosen by Intl.PluralRules for the locale
 *
 * Keys are dotted paths into the dictionary (`src/i18n/dict/ar` is the source of truth); a key that does not exist
 * fails tsc. Leaves are strings or plural objects `{ zero?, one?, two?, few?, many?, other }`.
 * Plural keys REQUIRE `count` (a number); `{count}` inside the string is formatted with the locale's digits/grouping.
 */
import { intlTag, type Locale } from './config'
import type { Dict } from './dict/types'

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other'
/** A plural leaf: `other` is required; add the categories the language uses (ar: all six; en/ur: one + other). */
export type Plural = { other: string } & Partial<Record<Exclude<PluralCategory, 'other'>, string>>

type IsPlural<T> = T extends { other: string } ? ([Exclude<keyof T, PluralCategory>] extends [never] ? true : false) : false

/** The shape every language must have: same keys as Arabic, strings stay strings, plural objects become `Plural`. */
export type DeepShape<T> = {
  [K in keyof T]: T[K] extends string ? string : IsPlural<T[K]> extends true ? Plural : DeepShape<T[K]>
}

/** Every dotted key of a dictionary that ends in a string or a plural. */
export type Key<T = Dict> = {
  [K in keyof T & string]: T[K] extends string ? K : IsPlural<T[K]> extends true ? K : `${K}.${Key<T[K]>}`
}[keyof T & string]
/** Keys whose leaf is a plural object (these need `count`). */
export type PluralKey<T = Dict> = {
  [K in keyof T & string]: T[K] extends string ? never : IsPlural<T[K]> extends true ? K : `${K}.${PluralKey<T[K]>}`
}[keyof T & string]
export type TextKey = Exclude<Key, PluralKey>

export type Namespace = keyof Dict & string
/** A serialisable part of a dictionary: some namespaces, whole. What a server page hands to `I18nProvider`. */
export type Messages = Partial<{ [N in Namespace]: Dict[N] }>
export type Vars = Record<string, string | number>

export interface TFunction {
  <K extends PluralKey>(key: K, vars: Vars & { count: number }): string
  <K extends TextKey>(key: K, vars?: Vars): string
  /** Whether the key resolves in the loaded messages (e.g. before using an optional string). */
  has(key: string): boolean
}

const VAR = /\{(\w+)\}/g

/** Replaces `{name}` with vars.name; numbers are formatted for the locale. Unknown names stay as written. */
export function interpolate(text: string, vars: Vars | undefined, locale: Locale): string {
  if (!vars) return text
  return text.replace(VAR, (whole, name: string) => {
    const v = vars[name]
    if (v === undefined) return whole
    return typeof v === 'number' ? new Intl.NumberFormat(intlTag(locale)).format(v) : v
  })
}

const rulesCache = new Map<Locale, Intl.PluralRules>()
/** The plural category of n in this locale (ar: zero/one/two/few/many/other; en, ur: one/other). */
export function pluralCategory(locale: Locale, n: number): PluralCategory {
  let rules = rulesCache.get(locale)
  if (!rules) { rules = new Intl.PluralRules(intlTag(locale)); rulesCache.set(locale, rules) }
  return rules.select(n) as PluralCategory
}

/** Picks the form for n; a category the dictionary leaves out falls back to `other`. */
export function choosePlural(locale: Locale, forms: Plural, n: number): string {
  // Arabic uses «zero» for 0; other languages may still give a zero form, which reads better than «0 items».
  if (n === 0 && forms.zero !== undefined) return forms.zero
  return forms[pluralCategory(locale, n)] ?? forms.other
}

function lookup(messages: unknown, key: string): unknown {
  let node: unknown = messages
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return node
}

const isPluralObject = (v: unknown): v is Plural => !!v && typeof v === 'object' && typeof (v as Plural).other === 'string'

/**
 * Builds `t` over a dictionary (whole or a slice). `fallback` (Arabic) answers keys the first one lacks; a key
 * found nowhere comes back as the key itself, so a gap is visible rather than blank.
 */
export function makeT(locale: Locale, messages: Messages | Dict, fallback?: Messages | Dict): TFunction {
  const resolve = (key: string) => {
    const hit = lookup(messages, key)
    return hit !== undefined ? hit : fallback ? lookup(fallback, key) : undefined
  }
  const t = ((key: string, vars?: Vars) => {
    const leaf = resolve(key)
    if (typeof leaf === 'string') return interpolate(leaf, vars, locale)
    if (isPluralObject(leaf)) {
      const n = typeof vars?.count === 'number' ? vars.count : NaN
      return interpolate(Number.isFinite(n) ? choosePlural(locale, leaf, n) : leaf.other, vars, locale)
    }
    if (process.env.NODE_ENV !== 'production') console.warn(`[i18n] missing key «${key}» (${locale})`)
    return key
  }) as TFunction
  t.has = (key: string) => { const leaf = resolve(key); return typeof leaf === 'string' || isPluralObject(leaf) }
  return t
}
