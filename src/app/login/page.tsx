import { redirect } from 'next/navigation'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const metadata = { title: 'متابعة حجزي' }
export const dynamic = 'force-dynamic'
const ERRORS: Record<string, string> = {
  wrong: 'لم نجد حجزًا بهذين الرقمين. راجعهما وحاول مرة أخرى.',
  locked: 'محاولات كثيرة خاطئة. انتظر ربع ساعة ثم حاول، أو اتصل بنا.',
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  if (await getPilgrimBooking(db)) redirect('/portal')
  const [settings, params] = await Promise.all([getSettings(db), searchParams])
  const error = ERRORS[params.error ?? '']
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  return (
    <>
      <SiteHeader mini phone={settings.phone} />
      <main className="reg">
        <h1 className="h">متابعة حجزي</h1>
        <p className="reg-hint">ادخل برقم بطاقتك أو جوازك، ورقم جوالك الذي سجّلت به.</p>
        {error && <p className="reg-warn" role="alert" style={{ marginTop: 12 }}>{error}</p>}
        <form method="post" action="/portal/do/login" className="step" style={{ marginTop: 16 }}>
          <label className="f">رقم البطاقة القطرية أو رقم الجواز
            <input name="id" type="text" dir="ltr" autoComplete="off" autoCapitalize="characters" required />
          </label>
          <label className="f">رقم الجوال <small>مثل 5512 3456</small>
            <input name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" maxLength={20} required />
          </label>
          <button className="btn" type="submit" style={{ minHeight: 50 }}>دخول</button>
        </form>
        <p className="reg-hint" style={{ marginTop: 18 }}>تغيّر رقم جوالك أو لم تستطع الدخول؟</p>
        <a className="back wide" href={`https://wa.me/${digits}`}>راسلنا على واتساب</a>
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
