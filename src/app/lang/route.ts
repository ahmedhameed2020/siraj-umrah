import { setLocaleCookie } from '@/i18n/locale'
import { getDb } from '@/lib/env'
import { handleLang } from '@/lib/lang'
import { getPilgrimBooking } from '@/lib/session'

/** POST /lang — the language switcher's forms (src/components/LangSwitcher.tsx). See handleLang. */
export async function POST(request: Request) {
  return handleLang(request, { db: getDb, booking: getPilgrimBooking, setCookie: setLocaleCookie })
}
