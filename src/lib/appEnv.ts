/**
 * Which copy of the platform this is. The staging build sets NEXT_PUBLIC_APP_ENV=staging at build time,
 * so the flag is the same on the server and in the browser.
 */
export const APP_ENV = process.env.NEXT_PUBLIC_APP_ENV === 'staging' ? 'staging' : 'production'
export const IS_STAGING = APP_ENV === 'staging'

/** Links that would reach a real person or service from staging: messages, calls, mail, and other sites. */
export function isOutbound(href: string, here: string): boolean {
  if (/^(tel|mailto|sms|whatsapp|intent):/i.test(href)) return true
  try {
    const u = new URL(href, here)
    return /^https?:$/.test(u.protocol) && u.host !== new URL(here).host
  } catch { return false }
}
