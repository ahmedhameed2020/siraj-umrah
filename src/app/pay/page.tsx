import type { Metadata } from 'next'
import { CopyButton } from '@/components/CopyButton'
import { SiteFooter } from '@/components/SiteFooter'
import Link from 'next/link'
import { getDb } from '@/lib/env'
import { groupIban } from '@/lib/format'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'طريقة سداد الرسوم' }

export default async function PayPage() {
  const s = await getSettings(await getDb())
  const wa = `https://wa.me/${(s.phone ?? '').replace(/\D/g, '')}`
  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>
      <div className="acc-head">
        <h1>طريقة سداد الرسوم</h1>
        <p>حوّل المبلغ بإحدى الطريقتين، ثم أرسل لنا صورة التحويل على واتساب.</p>
      </div>
      <main className="page-narrow bare">

        <section className="pay-card">
          <h2 className="h">١ · خدمة «فورًا» برقم السجل التجاري</h2>
          <ol>
            <li>افتح «فورًا» في تطبيق بنكك.</li>
            <li>اختر خانة <strong>الأعمال أو الشركات</strong>، وليس الأفراد.</li>
            <li>اكتب رقم السجل التجاري:</li>
          </ol>
          <div className="pay-value"><span dir="ltr">{s.fawran_cr}</span><CopyButton value={s.fawran_cr ?? ''} /></div>
          <p className="pay-check">قبل التأكيد، تأكد أن الاسم الظاهر هو:<br /><strong dir="ltr">{s.company_name_en}</strong></p>
        </section>

        <section className="pay-card">
          <h2 className="h">٢ · التحويل على الآيبان</h2>
          <p>عن طريق «فورًا» بالآيبان، أو تحويل بنكي عادي.</p>
          <div className="pay-value iban"><span dir="ltr">{groupIban(s.iban ?? '')}</span><CopyButton value={s.iban ?? ''} /></div>
          <dl className="pay-facts">
            <div><dt>اسم الشركة</dt><dd>{s.company_name_ar}</dd></div>
            <div><dt>البنك</dt><dd>{s.bank_name}</dd></div>
          </dl>
        </section>

        <section className="pay-card after">
          <h2 className="h">بعد التحويل</h2>
          <p>أرسل لقطة شاشة التحويل أو صورة الإيصال على واتساب، ونؤكد لك الحجز. نرد على مدار الساعة.</p>
          <a className="btn" href={wa}>أرسل الإيصال على واتساب</a>
        </section>

        <p className="note">اسم الحساب «{s.company_name_ar}» هو الشركة المالكة لحملة سراج الحرمين للعمرة.</p>
      </main>
      <SiteFooter settings={s} />
    </div>
  )
}
