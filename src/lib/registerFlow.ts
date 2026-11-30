/**
 * The registration form as a row of short screens: the service and party size, then for each traveller their
 * passport and their details (and contact for whoever books), then a review. Each validation error belongs
 * to exactly one screen, so the form can open the screen that needs fixing.
 */
export type Screen =
  | { id: 'service'; kind: 'service' }
  | { id: 'review'; kind: 'review' }
  | { id: string; kind: 'passport' | 'identity' | 'contact'; person: number }

const PASSPORT = new Set(['name_en', 'passport_no', 'passport_expiry'])
const CONTACT = new Set(['phone', 'has_whatsapp', 'emergency_name', 'emergency_phone'])
const SERVICE = new Set(['service', 'roomType', 'companions'])

export function screensFor(companions: number): Screen[] {
  const people: Screen[] = []
  for (let i = 0; i <= companions; i++) {
    people.push({ id: `passport.${i}`, kind: 'passport', person: i }, { id: `identity.${i}`, kind: 'identity', person: i })
    if (i === 0) people.push({ id: 'contact.0', kind: 'contact', person: 0 })
  }
  return [{ id: 'service', kind: 'service' }, ...people, { id: 'review', kind: 'review' }]
}

/** Which screen an error key is shown on. */
function home(key: string): string {
  if (SERVICE.has(key)) return 'service'
  const m = /^companions\.(\d+)\.(.+)$/.exec(key)
  const person = m ? Number(m[1]) + 1 : 0
  const field = m ? m[2] : key
  if (!m && !/^[a-z_]+$/.test(key)) return 'review'
  if (PASSPORT.has(field)) return `passport.${person}`
  if (CONTACT.has(field) && person === 0) return 'contact.0'
  if (!m && ['payMethod', 'acceptedTerms'].includes(field)) return 'review'
  return `identity.${person}`
}

export function errorsFor(screen: Screen, errors: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([k]) => home(k) === screen.id))
}

export function firstScreenWith(screens: Screen[], errors: Record<string, string>): number {
  const homes = new Set(Object.keys(errors).map(home))
  return screens.findIndex((s) => homes.has(s.id))
}
