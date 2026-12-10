import Link from 'next/link'
import { redirect } from 'next/navigation'
import { LangSwitcher } from '@/components/LangSwitcher'
import { SiteFooter } from '@/components/SiteFooter'
import { getDb } from '@/lib/env'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const metadata = { title: 'متابعة حجزي' }
export const dynamic = 'force-dynamic'
const ERRORS: Record<string, string> = {
  wrong: 'لم نجد حجزًا بهذين الرقمين. راجعهما وحاول مرة أخرى.',
  locked: 'محاولات كثيرة خاطئة. انتظر ربع ساعة ثم حاول، أو اتصل بنا.',
}

/** The page's words in one place (Phase 2 adds English and Urdu). */
const WORDS = {
  lead: 'ادخل برقم بطاقتك أنت أو جوازك، ورقم الجوال الذي سجّلت به.',
  idHint: 'رقمك أنت، لنعرف من يحمل هذا الجوال',
}

const INSIDE: { d: string; b: string; s: string }[] = [
  { d: 'M9 12l2 2 4-4M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', b: 'حالة حجزك ودفعاتك', s: 'والإيصالات وكشف الحساب' },
  { d: 'M7 3h7l4 4v14H7zM10 12h5M10 16h5', b: 'المستندات والتأشيرة', s: 'ارفع الصور وتابع التأشيرة' },
  { d: 'M4 5.5c3-1.5 5.5-1 8 1 2.5-2 5-2.5 8-1V19c-3-1.5-5.5-1-8 1-2.5-2-5-2.5-8-1zM12 6.5V20', b: 'رفيق العمرة والتنبيهات', s: 'يذكّرك ليلة السفر وقبل الميقات' },
]

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const db = await getDb()
  if (await getPilgrimBooking(db)) redirect('/portal')
  const [settings, params] = await Promise.all([getSettings(db), searchParams])
  const error = ERRORS[params.error ?? '']
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  return (
    <div className="home acc">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/register">سجّل الآن</Link>
      </header>
      <LangSwitcher back="/login" className="lang-top" />

      <div className="acc-head">
        <h1>متابعة حجزي</h1>
        <p>{WORDS.lead}</p>
      </div>

      <main className="acc-body">
        <form method="post" action="/portal/do/login" className="acc-card">
          {error && <p className="acc-error" role="alert">{error}</p>}
          <label className="acc-field">
            <span>رقم البطاقة القطرية أو رقم الجواز <small>{WORDS.idHint}</small></span>
            <input name="id" type="text" dir="ltr" autoComplete="off" autoCapitalize="characters" required />
          </label>
          <label className="acc-field">
            <span>رقم الجوال <small>مثل 5512 3456</small></span>
            <input name="phone" type="tel" dir="ltr" inputMode="tel" autoComplete="tel" maxLength={20} required />
          </label>
          <button className="acc-go" type="submit">ادخل إلى حجزي</button>
        </form>

        <section className="acc-inside" aria-labelledby="inside-h">
          <h2 id="inside-h">ما تجده في حجزك</h2>
          <ul>
            {INSIDE.map((i) => (
              <li key={i.b}>
                <i><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={i.d} /></svg></i>
                <span><b>{i.b}</b><small>{i.s}</small></span>
              </li>
            ))}
          </ul>
        </section>

        <div className="acc-help">
          <p>تغيّر رقم جوالك، أو لم تستطع الدخول؟</p>
          <a href={`https://wa.me/${digits}?text=${encodeURIComponent('السلام عليكم، لا أستطيع الدخول إلى حجزي')}`}>راسلنا على واتساب</a>
        </div>
      </main>

      <SiteFooter settings={settings} />
    </div>
  )
}
