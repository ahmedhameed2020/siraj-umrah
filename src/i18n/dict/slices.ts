/**
 * Small parts of a namespace for client components that need only some of it (server-side, like dict/index.ts).
 * `t` looks keys up by path, so a slice with the same nesting works with `useT()`.
 */
import type { Locale } from '../config'
import type { Messages } from '../t'
import { DICTS } from './index'

/** What the registration form (RegisterForm, DateField, PassportScan) reads: site.register + site.validation. */
export function registerMessages(locale: Locale): Messages {
  const { register, validation } = DICTS[locale].site
  return { site: { register, validation } } as unknown as Messages
}
