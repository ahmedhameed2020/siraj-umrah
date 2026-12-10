import { setLocaleCookie } from '@/i18n/locale'
import { getDb } from '@/lib/env'
import { handleLang, handleLangGet } from '@/lib/lang'
import { getPilgrimBooking } from '@/lib/session'

const deps = { db: getDb, booking: getPilgrimBooking, setCookie: setLocaleCookie }

/** GET /lang?to=…&back=… — the switcher's links (src/components/LangSwitcher.tsx). See handleLangGet. */
export async function GET(request: Request) {
  return handleLangGet(request, deps)
}

/** POST /lang — the older form version of the switcher. See handleLang. */
export async function POST(request: Request) {
  return handleLang(request, deps)
}
